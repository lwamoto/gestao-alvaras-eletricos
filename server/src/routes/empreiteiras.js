import { Router } from 'express';
import Alvara from '../models/Alvara.js';
import Empreiteira from '../models/Empreiteira.js';
import Usuario from '../models/Usuario.js';
import { requireCopel } from '../middleware/auth.js';
import { ErroRequisicao, asyncHandler, exigirTextos, validarId } from '../utils/requisicao.js';
import { concluirRenomeacao } from '../utils/renomearEmpreiteira.js';

const router = Router();
router.param('id', validarId);

// Lê o nome do corpo já no formato gravado (sem espaços nas pontas e em
// MAIÚSCULAS), recusando vazio.
function lerNome(corpo) {
  exigirTextos(corpo, ['nome']);
  const nome = (corpo.nome || '').trim().toUpperCase();
  if (!nome) throw new ErroRequisicao(400, 'Nome da empreiteira é obrigatório.');
  return nome;
}

// Um nome que ainda está sendo trocado por outro não pode ser reaproveitado:
// os registros antigos seriam misturados com os da empresa nova.
async function recusarNomePendente(nome, idProprio) {
  const emUso = await Empreiteira.findOne({ nomesPendentes: nome });
  if (emUso && String(emUso._id) !== String(idProprio)) {
    throw new ErroRequisicao(409, 'Esse nome pertencia a uma empreiteira cuja renomeação ainda não terminou. Tente de novo mais tarde.');
  }
}

// CRUD de empresas empreiteiras (tela "Empreiteiras").
// LISTAR empreiteiras, ordenadas por nome. ?ativas=1 filtra só as ativas
// (usado nos combos de seleção — desativada não pode ser escolhida em
// alvará/usuário novo, mas continua existindo pros registros já vinculados).
// COPEL recebe todas; usuário EMPREITEIRA recebe só a própria.
router.get('/', asyncHandler(async (req, res) => {
  const filtro = req.query.ativas === '1' ? { ativo: { $ne: false } } : {};
  if (req.usuario.tipo !== 'COPEL') filtro.nome = { $in: req.usuario.nomesEmpreiteira };
  const empreiteiras = await Empreiteira.find(filtro).select('-nomesPendentes').sort({ nome: 1 });
  res.json(empreiteiras);
}));

// CRIAR empreiteira: só precisa do nome — erro 409 se já existir uma com
// esse nome.
router.post('/', requireCopel, asyncHandler(async (req, res) => {
  const nome = lerNome(req.body);
  await recusarNomePendente(nome);
  try {
    const empreiteira = await Empreiteira.create({ nome });
    res.status(201).json(empreiteira);
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ erro: 'Já existe uma empreiteira com esse nome.' });
    }
    throw err;
  }
}));

// ATUALIZAR empreiteira: renomear e/ou ativar/desativar. Desativada some dos
// menus de seleção e os usuários dela perdem o acesso; os alvarás já
// vinculados continuam como estão. Renomear leva o nome novo aos usuários,
// alvarás e notificações.
router.patch('/:id', requireCopel, asyncHandler(async (req, res) => {
  const { ativo } = req.body;
  if (ativo !== undefined && typeof ativo !== 'boolean') {
    throw new ErroRequisicao(400, 'Valor inválido no campo "ativo".');
  }

  const antes = await Empreiteira.findById(req.params.id);
  if (!antes) return res.status(404).json({ erro: 'Empreiteira não encontrada.' });

  const alteracoes = { $set: {} };
  if (ativo !== undefined) alteracoes.$set.ativo = ativo;
  if (req.body.nome !== undefined) {
    const nome = lerNome(req.body);
    if (nome !== antes.nome) {
      await recusarNomePendente(nome, antes._id);
      alteracoes.$set.nome = nome;
      // Mesma gravação do nome novo: nunca existe nome trocado sem a anotação
      // de que falta atualizar os vínculos.
      alteracoes.$addToSet = { nomesPendentes: antes.nome };
    }
  }

  let empreiteira;
  try {
    // O nome no filtro impede que duas renomeações simultâneas se atropelem.
    empreiteira = await Empreiteira.findOneAndUpdate({ _id: antes._id, nome: antes.nome }, alteracoes, {
      returnDocument: 'after',
      runValidators: true,
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ erro: 'Já existe uma empreiteira com esse nome.' });
    }
    throw err;
  }
  if (!empreiteira) {
    return res.status(409).json({ erro: 'A empreiteira foi alterada por outra pessoa. Recarregue a página.' });
  }

  try {
    empreiteira = await concluirRenomeacao(empreiteira);
  } catch (err) {
    console.error('Falha ao propagar o novo nome da empreiteira:', err);
    return res.status(500).json({
      erro: 'O nome foi alterado, mas nem todos os registros vinculados foram atualizados. Salve de novo para concluir.',
      codigo: 'RENOMEACAO_INCOMPLETA',
    });
  }
  res.json(empreiteira);
}));

// Conta quem aponta para a empreiteira e recusa a exclusão se houver alguém.
async function exigirSemVinculos(empreiteira) {
  const vinculo = { empreiteira: { $in: [empreiteira.nome, ...(empreiteira.nomesPendentes || [])] } };
  const [usuarios, alvaras] = await Promise.all([
    // Só os do tipo EMPREITEIRA: cadastros antigos que viraram COPEL podem ter
    // ficado com o nome da empresa gravado sem estar vinculados a ela.
    Usuario.countDocuments({ ...vinculo, tipo: 'EMPREITEIRA' }),
    Alvara.countDocuments(vinculo),
  ]);
  if (usuarios > 0 || alvaras > 0) {
    throw new ErroRequisicao(
      409,
      `Não é possível excluir: há ${usuarios} usuário(s) e ${alvaras} alvará(s) vinculados a esta empreiteira. Para impedir o acesso e novos cadastros, desative-a.`,
      'EMPREITEIRA_COM_VINCULOS'
    );
  }
}

// EXCLUIR empreiteira: remove de vez do banco (diferente de desativar). Com
// usuários ou alvarás vinculados, recusa — eles ficariam apontando para uma
// empresa que não existe.
// Conta duas vezes: a primeira evita desativar, mesmo por um instante, uma
// empresa em uso. A segunda, já com ela inativa (o que barra cadastros novos),
// pega o que foi cadastrado durante o pedido.
router.delete('/:id', requireCopel, asyncHandler(async (req, res) => {
  const empreiteira = await Empreiteira.findById(req.params.id);
  if (!empreiteira) return res.status(404).json({ erro: 'Empreiteira não encontrada.' });
  await exigirSemVinculos(empreiteira);

  // O nome no filtro evita excluir se ela foi renomeada depois da contagem.
  const mesma = { _id: empreiteira._id, nome: empreiteira.nome };
  let excluida = null;
  try {
    await Empreiteira.updateOne(mesma, { $set: { ativo: false } });
    await exigirSemVinculos(empreiteira);
    excluida = await Empreiteira.findOneAndDelete(mesma);
  } finally {
    // Não excluiu: reativa pelo _id, porque ela pode ter sido renomeada.
    if (!excluida && empreiteira.ativo) {
      await Empreiteira.updateOne({ _id: empreiteira._id }, { $set: { ativo: true } });
    }
  }
  if (!excluida) {
    return res.status(409).json({ erro: 'A empreiteira foi alterada por outra pessoa. Recarregue a página.' });
  }
  res.status(204).end();
}));

export default router;
