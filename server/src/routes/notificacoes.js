import { Router } from 'express';
import Notificacao from '../models/Notificacao.js';
import { asyncHandler, validarId } from '../utils/requisicao.js';

const router = Router();
router.param('id', validarId);

// Listar, contar não-lidas e marcar como lida(s) — alimenta o sino
// (NotificacoesSino.jsx) da empreiteira.
// Notificação hoje só existe no sentido COPEL → empreiteira. Um usuário
// COPEL (nomesEmpreiteira vazio) nunca tem nada endereçado a ele aqui — a
// query simplesmente não bate com nada, então a rota já "funciona vazia" pra
// ele sem precisar de um bloqueio explícito.
function daEmpreiteira(usuario) {
  return { empreiteira: { $in: usuario.nomesEmpreiteira } };
}

// Não lida POR ESTE usuário. `lida: true` só existe em registros antigos.
function naoLidas(usuario) {
  return { ...daEmpreiteira(usuario), lida: { $ne: true }, lidaPor: { $ne: usuario.id } };
}

// O front continua recebendo um simples `lida`, já calculado para quem pediu;
// a lista de quem leu não sai do servidor.
function paraCliente(notificacao, usuario) {
  const { lidaPor, ...dados } = notificacao.toObject();
  const lida = dados.lida === true || (lidaPor || []).some((id) => String(id) === usuario.id);
  return { ...dados, lida };
}

// LISTAR: últimas 50 notificações da empreiteira do usuário logado, mais
// recente primeiro.
router.get('/', asyncHandler(async (req, res) => {
  const notificacoes = await Notificacao.find(daEmpreiteira(req.usuario))
    .sort({ createdAt: -1 })
    .limit(50);
  res.json(notificacoes.map((n) => paraCliente(n, req.usuario)));
}));

// CONTAR não-lidas: número que aparece na bolinha vermelha do sino.
router.get('/nao-lidas', asyncHandler(async (req, res) => {
  const total = await Notificacao.countDocuments(naoLidas(req.usuario));
  res.json({ total });
}));

// MARCAR UMA como lida: o filtro já inclui a empreiteira do usuário logado,
// então ninguém consegue marcar como lida uma notificação de outra empreiteira
// mesmo sabendo o id dela.
router.patch('/:id/marcar-lida', asyncHandler(async (req, res) => {
  const notificacao = await Notificacao.findOneAndUpdate(
    { _id: req.params.id, ...daEmpreiteira(req.usuario) },
    { $addToSet: { lidaPor: req.usuario.id } },
    { returnDocument: 'after' }
  );
  if (!notificacao) return res.status(404).json({ erro: 'Notificação não encontrada.' });
  res.json(paraCliente(notificacao, req.usuario));
}));

// MARCAR TODAS como lidas de uma vez, só as da própria empreiteira e só para
// o usuário logado.
router.patch('/marcar-todas-lidas', asyncHandler(async (req, res) => {
  await Notificacao.updateMany(naoLidas(req.usuario), { $addToSet: { lidaPor: req.usuario.id } });
  res.status(204).end();
}));

export default router;
