import { Router } from 'express';
import bcrypt from 'bcryptjs';
import Usuario from '../models/Usuario.js';
import Empreiteira from '../models/Empreiteira.js';
import { requireCopel } from '../middleware/auth.js';
import { ErroRequisicao, asyncHandler, exigirTextos, validarId } from '../utils/requisicao.js';
import { abrirSessao } from '../utils/sessao.js';
import { confirmarVinculo } from '../utils/vinculoEmpreiteira.js';

const router = Router();

// CRUD de usuários do sistema (tela "Usuários"). Cria o senhaHash com
// bcrypt antes de salvar e nunca devolve o hash pro cliente (ver
// paraCliente abaixo).
// Toda a administração de usuários é restrita a COPEL — usuários EMPREITEIRA
// nunca acessam essas rotas (nem a tela correspondente no front).
router.use(requireCopel);
router.param('id', validarId);

const CAMPOS = ['nome', 'email', 'chaveAcesso', 'senha', 'tipo', 'empreiteira'];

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
    createdAt: usuario.createdAt,
  };
}

function validarTipo(tipo) {
  if (tipo !== 'COPEL' && tipo !== 'EMPREITEIRA') {
    throw new ErroRequisicao(400, 'Informe o tipo do usuário: COPEL ou EMPREITEIRA.');
  }
}

async function gerarHash(senha) {
  if (senha.length < 6) {
    throw new ErroRequisicao(400, 'A senha precisa ter pelo menos 6 caracteres.');
  }
  return bcrypt.hash(senha, 10);
}

// Devolve a empreiteira gravada, exigindo que ela exista e esteja ativa.
async function exigirEmpreiteiraAtiva(nome) {
  const empreiteira = await Empreiteira.acharAtiva(nome);
  if (!empreiteira) throw new ErroRequisicao(400, 'Empreiteira inválida ou inativa.');
  return empreiteira;
}

// LISTAR todos os usuários, ordenados por nome.
router.get('/', asyncHandler(async (req, res) => {
  const usuarios = await Usuario.find().sort({ nome: 1 });
  res.json(usuarios.map(paraCliente));
}));

// CRIAR usuário: valida nome/senha/e-mail-ou-chave, confere a empreiteira
// se for tipo EMPREITEIRA, transforma a senha em hash (bcrypt) e só então
// salva — a senha em texto puro nunca chega a ser gravada. O tipo é
// obrigatório: esquecê-lo não pode criar um usuário com acesso total.
router.post('/', asyncHandler(async (req, res) => {
  exigirTextos(req.body, CAMPOS);
  const { nome, senha, tipo, empreiteira } = req.body;
  const email = req.body.email?.trim();
  const chaveAcesso = req.body.chaveAcesso?.trim();

  if (!nome || !senha) {
    return res.status(400).json({ erro: 'Nome e senha são obrigatórios.' });
  }
  if (!email && !chaveAcesso) {
    return res.status(400).json({ erro: 'Informe pelo menos um e-mail ou uma chave de acesso.' });
  }
  validarTipo(tipo);

  const vinculada = tipo === 'EMPREITEIRA' ? await exigirEmpreiteiraAtiva(empreiteira) : undefined;
  const senhaHash = await gerarHash(senha);

  try {
    const usuario = await Usuario.create({
      nome,
      email: email || undefined,
      chaveAcesso: chaveAcesso || undefined,
      senhaHash,
      tipo,
      empreiteira: vinculada?.nome,
    });
    if (vinculada) await confirmarVinculo(usuario, vinculada);
    res.status(201).json(paraCliente(usuario));
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ erro: 'Já existe um usuário com esse e-mail ou chave de acesso.' });
    }
    throw err;
  }
}));

// ATUALIZAR usuário: campo que não vier no corpo fica como está. E-mail e
// chave podem ser apagados com '' ou null, desde que sobre um dos dois (o
// model confere). Senha em branco mantém a atual; senha nova encerra as
// sessões abertas do usuário.
router.patch('/:id', asyncHandler(async (req, res) => {
  exigirTextos(req.body, CAMPOS);
  const { nome, email, chaveAcesso, senha, empreiteira } = req.body;
  const proprioUsuario = req.params.id === req.usuario.id;

  const usuario = await Usuario.findById(req.params.id);
  if (!usuario) return res.status(404).json({ erro: 'Usuário não encontrado.' });

  const tipo = req.body.tipo ?? usuario.tipo;
  validarTipo(tipo);
  if (proprioUsuario && tipo !== 'COPEL') {
    return res.status(400).json({ erro: 'Você não pode tirar o próprio acesso COPEL.' });
  }

  if (tipo === 'EMPREITEIRA') {
    // Manter a empreiteira que o usuário já tem é sempre permitido, mesmo
    // inativa — senão não daria para corrigir o nome ou a senha dele. Só a
    // troca exige uma empreiteira ativa.
    const atual = usuario.tipo === 'EMPREITEIRA' ? usuario.empreiteira : undefined;
    const manter = atual && (empreiteira === undefined || empreiteira?.trim().toUpperCase() === atual);
    if (!manter) usuario.empreiteira = (await exigirEmpreiteiraAtiva(empreiteira)).nome;
  } else {
    usuario.empreiteira = undefined;
  }

  usuario.tipo = tipo;
  if (nome !== undefined) usuario.nome = nome;
  if (email !== undefined) usuario.email = email?.trim() || undefined;
  if (chaveAcesso !== undefined) usuario.chaveAcesso = chaveAcesso?.trim() || undefined;
  if (senha) {
    usuario.senhaHash = await gerarHash(senha);
    usuario.$inc('versaoSessao', 1);
  }

  try {
    await usuario.save();
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ erro: 'Já existe um usuário com esse e-mail ou chave de acesso.' });
    }
    throw err;
  }

  // Quem troca a própria senha continua conectado neste navegador; os outros
  // aparelhos precisam entrar de novo.
  if (senha && proprioUsuario) abrirSessao(res, usuario);
  res.json(paraCliente(usuario));
}));

// EXCLUIR usuário: bloqueia excluir a própria conta (senão você conseguiria
// se deslogar de vez sem ninguém pra reverter).
router.delete('/:id', asyncHandler(async (req, res) => {
  if (req.params.id === req.usuario.id) {
    return res.status(400).json({ erro: 'Você não pode excluir o próprio usuário.' });
  }
  const usuario = await Usuario.findByIdAndDelete(req.params.id);
  if (!usuario) return res.status(404).json({ erro: 'Usuário não encontrado.' });
  res.status(204).end();
}));

export default router;
