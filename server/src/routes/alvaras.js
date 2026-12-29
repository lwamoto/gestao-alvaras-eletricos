import { Router } from 'express';
import Alvara from '../models/Alvara.js';
import HistoricoAlvara from '../models/HistoricoAlvara.js';
import Empreiteira from '../models/Empreiteira.js';
import Notificacao from '../models/Notificacao.js';
import { requireCopel } from '../middleware/auth.js';
import { calcularMudancas, validarEdicao } from '../utils/camposAlvara.js';
import { confirmarVinculo } from '../utils/vinculoEmpreiteira.js';
import { ErroRequisicao, asyncHandler, escaparRegex, exigirTextos, validarId } from '../utils/requisicao.js';

// CRUD de alvará + estatísticas do Dashboard + histórico de auditoria.
// Rota mais importante do sistema: toda leitura passa por aplicarEscopo()
// pra garantir que EMPREITEIRA só veja os próprios alvarás PARTICULAR, e
// toda escrita (POST/PATCH/DELETE) exige requireCopel.

const router = Router();
router.param('id', validarId);

// Usuário EMPREITEIRA só enxerga os próprios alvarás PARTICULAR — aplicado
// direto no filtro da query, nunca confiando em tipo/empreiteira vindos do
// client (query params são ignorados/sobrescritos nesse caso). Só COPEL fica
// sem restrição; nomesEmpreiteira vem de requireAuth.
function aplicarEscopo(filtro, usuario) {
  if (usuario.tipo !== 'COPEL') {
    return { ...filtro, tipo: 'PARTICULAR', empreiteira: { $in: usuario.nomesEmpreiteira } };
  }
  return filtro;
}

// ESTATÍSTICAS pro Dashboard: 4 consultas em paralelo (Promise.all) — total
// por situação, top 8 responsáveis, top 8 empreiteiras e o total geral.
// Tudo já respeitando aplicarEscopo, então usuário EMPREITEIRA só vê os
// números da própria empreiteira.
router.get('/estatisticas', asyncHandler(async (req, res) => {
  const filtro = aplicarEscopo({}, req.usuario);
  // $and (não spread) — spread sobrescreveria `empreiteira`/`responsavel` do
  // escopo se a chave colidisse, vazando dado de fora do escopo do usuário.
  const matchResponsavel = { $and: [filtro, { responsavel: { $nin: ['', null] } }] };
  const matchEmpreiteira = { $and: [filtro, { empreiteira: { $nin: ['', null] } }] };

  const [porSituacaoAgg, porResponsavelAgg, porEmpreiteiraAgg, total] = await Promise.all([
    Alvara.aggregate([
      { $match: filtro },
      { $group: { _id: '$situacao', total: { $sum: 1 } } },
    ]),
    Alvara.aggregate([
      { $match: matchResponsavel },
      { $group: { _id: '$responsavel', total: { $sum: 1 } } },
      { $sort: { total: -1 } },
      { $limit: 8 },
    ]),
    Alvara.aggregate([
      { $match: matchEmpreiteira },
      { $group: { _id: '$empreiteira', total: { $sum: 1 } } },
      { $sort: { total: -1 } },
      { $limit: 8 },
    ]),
    Alvara.countDocuments(filtro),
  ]);

  const porSituacao = { A_FAZER: 0, ENVIADO: 0, RECEBIDO: 0, NAO_NECESSARIO: 0 };
  for (const item of porSituacaoAgg) {
    if (item._id in porSituacao) porSituacao[item._id] = item.total;
  }

  res.json({
    total,
    porSituacao,
    porResponsavel: porResponsavelAgg.map((r) => ({ nome: r._id, total: r.total })),
    porEmpreiteira: porEmpreiteiraAgg.map((r) => ({ nome: r._id, total: r.total })),
  });
}));

// LISTAR alvará (tela Pesquisar): monta o filtro a partir dos query params
// (tipo, situação, busca por número, empreiteira), aplica o escopo do
// usuário por cima, e devolve paginado (skip/limit do Mongo).
router.get('/', asyncHandler(async (req, res) => {
  // ?tipo[$ne]=x chegaria aqui como objeto e viraria operador do Mongo.
  exigirTextos(req.query, ['tipo', 'situacao', 'busca', 'empreiteira']);

  let filtro = {};
  if (req.query.tipo) filtro.tipo = req.query.tipo;
  if (req.query.situacao) {
    filtro.situacao = req.query.situacao;
  } else {
    // Alvará "não necessário" só aparece quando alguém filtra por ele —
    // fora isso, some da pesquisa normal (ver ponto 5 do roadmap).
    filtro.situacao = { $ne: 'NAO_NECESSARIO' };
  }
  if (req.query.busca) filtro.numeroProjeto = { $regex: escaparRegex(req.query.busca), $options: 'i' };
  if (req.query.empreiteira) filtro.empreiteira = req.query.empreiteira;
  filtro = aplicarEscopo(filtro, req.usuario);

  const pagina = Math.min(1000000, Math.max(1, parseInt(req.query.pagina, 10) || 1));
  const limite = Math.min(200, Math.max(1, parseInt(req.query.limite, 10) || 50));

  const [total, dados] = await Promise.all([
    Alvara.countDocuments(filtro),
    Alvara.find(filtro)
      .sort({ createdAt: -1 })
      .skip((pagina - 1) * limite)
      .limit(limite),
  ]);

  res.json({
    dados,
    paginacao: { pagina, limite, total, totalPaginas: Math.max(1, Math.ceil(total / limite)) },
  });
}));

// Buscar 1 alvará pelo NÚMERO DO PROJETO (não pelo _id) — usado pela tela de
// impressão, que só conhece o número.
router.get('/projeto/:numeroProjeto', asyncHandler(async (req, res) => {
  const filtro = aplicarEscopo({ numeroProjeto: req.params.numeroProjeto }, req.usuario);
  const alvara = await Alvara.findOne(filtro);
  if (!alvara) return res.status(404).json({ erro: 'Alvará não encontrado.' });
  res.json(alvara);
}));

// Listar a trilha de auditoria de UM alvará — só COPEL, ainda sem tela que
// consuma isso hoje, mas já fica pronta pra um follow-up.
router.get('/:id/historico', requireCopel, asyncHandler(async (req, res) => {
  const eventos = await HistoricoAlvara.find({ alvaraId: req.params.id }).sort({ createdAt: -1 });
  res.json(eventos);
}));

function responderNumeroDuplicado(res) {
  return res.status(409).json({
    erro: 'Já existe um alvará com esse número de projeto.',
    codigo: 'NUMERO_DUPLICADO',
  });
}

function responderVersaoDesatualizada(res) {
  return res.status(409).json({
    erro: 'Este alvará foi alterado por outra pessoa depois que você o abriu. Recarregue para ver a versão atual antes de salvar.',
    codigo: 'VERSAO_DESATUALIZADA',
  });
}

// CRIAR alvará: valida a empreiteira (se for PARTICULAR), grava o alvará
// com incluidoPor vindo do usuário logado (não do body) e registra o
// evento "criado" no histórico.
router.post('/', requireCopel, asyncHandler(async (req, res) => {
  exigirTextos(req.body, ['numeroProjeto', 'tipo', 'empreiteira', 'situacao', 'responsavel', 'protocolo']);
  const { numeroProjeto, tipo, empreiteira, situacao, responsavel, protocolo } = req.body;

  // Confere se a empreiteira informada existe E está ativa no banco — não
  // confia no que veio do front, sempre reconsulta.
  let vinculada;
  if (tipo === 'PARTICULAR') {
    if (!empreiteira) {
      return res.status(400).json({ erro: 'Empreiteira é obrigatória para alvará PARTICULAR.' });
    }
    vinculada = await Empreiteira.acharAtiva(empreiteira);
    if (!vinculada) return res.status(400).json({ erro: 'Empreiteira inválida ou inativa.' });
  }

  let alvara;
  try {
    alvara = await Alvara.create({
      incluidoPor: req.usuario.nome,
      numeroProjeto,
      tipo,
      empreiteira: vinculada?.nome,
      situacao: situacao || undefined,
      responsavel: (responsavel || '').toUpperCase(),
      protocolo: tipo === 'PARTICULAR' ? protocolo : undefined,
    });
  } catch (err) {
    if (err.code === 11000) return responderNumeroDuplicado(res);
    throw err;
  }
  if (vinculada) await confirmarVinculo(alvara, vinculada);

  try {
    await HistoricoAlvara.create({
      alvaraId: alvara._id,
      numeroProjeto: alvara.numeroProjeto,
      acao: 'criado',
      usuarioId: req.usuario.id,
      usuarioNome: req.usuario.nome,
    });
  } catch (histErr) {
    console.error('Falha ao gravar histórico (criado):', histErr.message);
  }

  res.status(201).json(alvara);
}));

// ATUALIZAR alvará: só aceita os campos editáveis (ver utils/camposAlvara.js),
// grava e registra no histórico só o que realmente mudou, e só notifica a
// empreiteira se o body pedir (`notificar: true`) e a mudança for pra RECEBIDO.
// `versao` no body é opcional: quando vem, a edição só vale se o alvará ainda
// estiver naquela versão. A lista não envia, pois só muda a data marcada.
router.patch('/:id', requireCopel, asyncHandler(async (req, res) => {
  validarEdicao(req.body);
  const versao = req.body.versao ?? null;
  if (versao !== null && !(Number.isInteger(versao) && versao >= 0)) {
    throw new ErroRequisicao(400, 'Valor inválido no campo "versao".');
  }

  const antes = await Alvara.findById(req.params.id);
  if (!antes) return res.status(404).json({ erro: 'Alvará não encontrado.' });
  if (versao !== null && versao !== (antes.versao || 0)) return responderVersaoDesatualizada(res);

  const { alteracoes, diff } = calcularMudancas(antes, req.body);
  // Salvou sem mudar nada: não vira "última alteração" nem histórico.
  if (Object.keys(diff).length === 0) return res.json(antes);

  const operacao = {
    $set: { ...alteracoes, editadoPor: req.usuario.nome, editadoEm: new Date() },
  };
  // A data marcada é editada direto na lista e não faz parte do formulário do
  // painel: se ela subisse a versão, quem está com o painel aberto receberia
  // um conflito falso.
  if (Object.keys(diff).some((campo) => campo !== 'dataMarcada')) operacao.$inc = { versao: 1 };

  // A versão entra no filtro da própria gravação: conferir só na leitura acima
  // deixaria passar duas edições simultâneas. Em alvarás antigos o campo não
  // existe no banco, e o null do filtro cobre esse caso.
  const filtro = { _id: antes._id };
  if (versao !== null) filtro.versao = versao === 0 ? { $in: [0, null] } : versao;

  let alvara;
  try {
    alvara = await Alvara.findOneAndUpdate(filtro, operacao, { returnDocument: 'after', runValidators: true });
  } catch (err) {
    if (err.code === 11000) return responderNumeroDuplicado(res);
    throw err;
  }
  if (!alvara) {
    // Nada foi gravado: ou excluíram o alvará, ou a versão mudou neste instante.
    if (await Alvara.exists({ _id: antes._id })) return responderVersaoDesatualizada(res);
    return res.status(404).json({ erro: 'Alvará não encontrado.' });
  }

  try {
    await HistoricoAlvara.create({
      alvaraId: alvara._id,
      numeroProjeto: alvara.numeroProjeto,
      acao: 'editado',
      usuarioId: req.usuario.id,
      usuarioNome: req.usuario.nome,
      alteracoes: diff,
    });
  } catch (histErr) {
    console.error('Falha ao gravar histórico (editado):', histErr.message);
  }

  // Notificação é opt-in por edição — o front pergunta "deseja notificar?"
  // ao mudar pra RECEBIDO e manda `notificar` junto só se a resposta foi sim.
  if (req.body.notificar && diff.situacao?.para === 'RECEBIDO' && alvara.empreiteira) {
    try {
      await Notificacao.create({
        empreiteira: alvara.empreiteira,
        alvaraId: alvara._id,
        numeroProjeto: alvara.numeroProjeto,
        mensagem: `Projeto ${alvara.numeroProjeto} foi RECEBIDO`,
        criadoPor: req.usuario.nome,
      });
    } catch (notifErr) {
      console.error('Falha ao criar notificação:', notifErr.message);
    }
  }

  res.json(alvara);
}));

// EXCLUIR alvará: findByIdAndDelete já devolve o documento como ele era
// antes de apagar, então dá pra usar esses dados pra montar o snapshot
// gravado no histórico (o registro em si já sumiu do banco).
router.delete('/:id', requireCopel, asyncHandler(async (req, res) => {
  const alvara = await Alvara.findByIdAndDelete(req.params.id);
  if (!alvara) return res.status(404).json({ erro: 'Alvará não encontrado.' });

  try {
    await HistoricoAlvara.create({
      alvaraId: alvara._id,
      numeroProjeto: alvara.numeroProjeto,
      acao: 'excluido',
      usuarioId: req.usuario.id,
      usuarioNome: req.usuario.nome,
      alteracoes: {
        snapshot: {
          tipo: alvara.tipo,
          situacao: alvara.situacao,
          empreiteira: alvara.empreiteira,
          responsavel: alvara.responsavel,
        },
      },
    });
  } catch (histErr) {
    console.error('Falha ao gravar histórico (excluido):', histErr.message);
  }

  res.status(204).end();
}));

export default router;
