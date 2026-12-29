import jwt from 'jsonwebtoken';
import Empreiteira from '../models/Empreiteira.js';
import Usuario from '../models/Usuario.js';
import { asyncHandler } from '../utils/requisicao.js';

// Middlewares de autenticação/autorização, usados em toda rota protegida.
// requireAuth lê o cookie JWT e popula req.usuario; requireCopel bloqueia
// com 403 quem não for do tipo COPEL (usado nas rotas exclusivas dela).

export const EMPREITEIRA_BLOQUEADA = {
  erro: 'Acesso bloqueado: a empreiteira vinculada a este usuário está inativa ou não está cadastrada. Fale com a COPEL.',
  codigo: 'EMPREITEIRA_INATIVA',
};

// Verifica o cookie JWT (sca_token): sem cookie ou assinatura inválida/
// expirada, bloqueia com 401. Se o token for válido, ainda confere no banco
// se o usuário continua existindo e usa os dados ATUAIS dele (tipo e
// empreiteira) em vez dos que ficaram congelados no token — assim, um usuário
// excluído ou que mudou de empreiteira perde/ajusta o acesso na hora, sem
// esperar o token vencer (até 7 dias). Pelo mesmo motivo, confere a versão da
// sessão (sobe quando a senha muda) e se a empreiteira continua ativa.
// Falha do banco não é tratada como 401: vai para o middleware de erro.
export const requireAuth = asyncHandler(async (req, res, next) => {
  const token = req.cookies?.sca_token;
  if (!token) {
    return res.status(401).json({ erro: 'Não autenticado.' });
  }

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ erro: 'Não autenticado.' });
  }

  const usuario = await Usuario.findById(payload.id).lean();
  // `|| 0` nos dois lados: tokens e usuários antigos não têm versão.
  if (!usuario || (payload.versao || 0) !== (usuario.versaoSessao || 0)) {
    return res.status(401).json({ erro: 'Não autenticado.' });
  }

  let empreiteira = null;
  if (usuario.tipo === 'EMPREITEIRA') {
    empreiteira = await Empreiteira.acharAtiva(usuario.empreiteira);
    if (!empreiteira) return res.status(401).json(EMPREITEIRA_BLOQUEADA);
  }

  req.usuario = {
    id: String(usuario._id),
    nome: usuario.nome,
    email: usuario.email,
    tipo: usuario.tipo,
    empreiteira: empreiteira?.nome || null,
    // Todos os nomes pelos quais os registros dela podem estar gravados. Tem
    // mais de um só enquanto uma renomeação não termina.
    nomesEmpreiteira: empreiteira ? [empreiteira.nome, ...(empreiteira.nomesPendentes || [])] : [],
  };
  next();
});

// Usuários do tipo EMPREITEIRA têm acesso só de leitura, restrito à própria
// empreiteira — ações de escrita e telas administrativas exigem tipo COPEL.
export function requireCopel(req, res, next) {
  if (req.usuario?.tipo !== 'COPEL') {
    return res.status(403).json({ erro: 'Acesso restrito a usuários COPEL.' });
  }
  next();
}
