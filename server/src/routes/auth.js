import { Router } from 'express';
import Empreiteira from '../models/Empreiteira.js';
import Usuario from '../models/Usuario.js';
import { EMPREITEIRA_BLOQUEADA, requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../utils/requisicao.js';
import { abrirSessao, fecharSessao } from '../utils/sessao.js';
import { iniciarTentativa } from '../utils/tentativasLogin.js';

// Login/logout/sessão. Login assina um JWT com os dados do usuário e guarda
// num cookie httpOnly (não dá pra ler via JavaScript no navegador — protege
// contra roubo de token por XSS). /me é chamado pelo AuthContext ao carregar
// a página, pra restaurar a sessão sem precisar logar de novo.

const router = Router();

const MAX_IDENTIFICADOR = 254; // tamanho máximo de um e-mail

// A mesma resposta para conta inexistente, senha errada e excesso de tentativas
// somando e-mail e chave (ver utils/tentativasLogin.js). O aviso sobre esperar
// vai sempre, para orientar o dono da conta sem revelar qual foi o caso.
const LOGIN_RECUSADO = {
  erro: 'E-mail/chave ou senha inválidos. Após várias tentativas erradas, é preciso aguardar até 15 minutos.',
};

// Atrás de um proxy não declarado em TRUST_PROXY, todos parecem vir do mesmo
// IP e dividem o mesmo limite de tentativas. Avisa uma vez no console.
let avisouProxy = false;
function avisarProxyNaoDeclarado(req) {
  if (avisouProxy || !req.headers['x-forwarded-for'] || req.app.get('trust proxy')) return;
  avisouProxy = true;
  console.warn('Aviso: login recebido com X-Forwarded-For, mas TRUST_PROXY está em 0. Se há um proxy na frente da API, ajuste o valor em server/.env.');
}

// Molda o usuário pra resposta HTTP — nunca inclui senhaHash, mesmo que
// venha preenchido no documento do banco.
function paraCliente(usuario) {
  return {
    id: usuario._id,
    nome: usuario.nome,
    email: usuario.email || null,
    chaveAcesso: usuario.chaveAcesso || null,
    tipo: usuario.tipo,
    empreiteira: usuario.empreiteira || null,
  };
}

// LOGIN: acha o usuário, confere a senha (Usuario.senhaConfere, que faz o
// bcrypt.compare), assina um JWT com os dados do usuário e guarda no cookie
// httpOnly — a partir daqui o navegador manda esse cookie sozinho em toda
// requisição, sem o front precisar guardar token em lugar nenhum.
router.post('/login', asyncHandler(async (req, res) => {
  const { identificador, senha } = req.body;
  if (typeof identificador !== 'string' || typeof senha !== 'string' || !identificador.trim() || !senha) {
    return res.status(400).json({ erro: 'Informe o e-mail (ou chave de acesso) e a senha.' });
  }
  if (identificador.length > MAX_IDENTIFICADOR) {
    return res.status(401).json(LOGIN_RECUSADO);
  }

  avisarProxyNaoDeclarado(req);
  const tentativa = iniciarTentativa(req.ip, identificador);
  if (tentativa.esperarSegundos > 0) {
    const minutos = Math.ceil(tentativa.esperarSegundos / 60);
    res.set('Retry-After', String(tentativa.esperarSegundos));
    return res.status(429).json({
      erro: `Muitas tentativas de login. Tente novamente em ${minutos} minuto${minutos > 1 ? 's' : ''}.`,
      codigo: 'MUITAS_TENTATIVAS',
    });
  }

  let usuario;
  let aceito = false;
  let bloqueado = false;
  try {
    usuario = await Usuario.acharPorIdentificador(identificador);
    const dentroDoLimite = !usuario || tentativa.somarUsuario(usuario.id);
    // Compara a senha mesmo fora do limite, para a resposta demorar igual.
    aceito = (await Usuario.senhaConfere(usuario, senha)) && dentroDoLimite;
    // Só depois de a senha conferir, para não revelar nada a quem não é o dono.
    if (aceito && usuario.tipo === 'EMPREITEIRA') {
      bloqueado = !(await Empreiteira.acharAtiva(usuario.empreiteira));
    }
  } catch (err) {
    tentativa.cancelar();
    throw err;
  }

  if (!aceito) return res.status(401).json(LOGIN_RECUSADO);
  tentativa.sucesso();
  if (bloqueado) return res.status(403).json(EMPREITEIRA_BLOQUEADA);

  abrirSessao(res, usuario);
  res.json({ usuario: paraCliente(usuario) });
}));

// LOGOUT: apaga o cookie de sessão deste navegador.
router.post('/logout', (req, res) => {
  fecharSessao(res);
  res.status(204).end();
});

// Restaurar sessão: requireAuth já validou o cookie antes de chegar aqui —
// essa rota só busca o usuário atualizado no banco (garante dado fresco,
// não o que tava congelado no token no momento do login) e devolve.
router.get('/me', requireAuth, asyncHandler(async (req, res) => {
  const usuario = await Usuario.findById(req.usuario.id);
  if (!usuario) return res.status(401).json({ erro: 'Não autenticado.' });
  res.json({ usuario: paraCliente(usuario) });
}));

export default router;
