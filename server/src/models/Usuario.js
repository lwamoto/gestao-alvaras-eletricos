import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';

// Quem loga no sistema. Aceita e-mail OU chave de acesso (pelo menos um dos
// dois) e senha em hash (nunca texto puro). tipo COPEL vê tudo; tipo
// EMPREITEIRA precisa informar a empreiteira e fica restrito a ela.

const usuarioSchema = new mongoose.Schema(
  {
    nome: { type: String, required: true, trim: true },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      unique: true,
      sparse: true, // permite múltiplos docs sem email, mas único quando presente
    },
    chaveAcesso: {
      type: String,
      trim: true,
      uppercase: true,
      unique: true,
      sparse: true,
    },
    senhaHash: { type: String, required: true, select: false },
    tipo: {
      type: String,
      enum: ['COPEL', 'EMPREITEIRA'],
      // Sem valor padrão: esquecer o tipo não pode dar acesso total.
      required: true,
    },
    // Sobe quando a senha muda; o token guarda a versão com que foi criado e
    // deixa de valer quando elas diferem (ver requireAuth).
    versaoSessao: { type: Number, default: 0 },
    // Só preenchido quando tipo === 'EMPREITEIRA' — restringe o que o usuário
    // enxerga no sistema à empreiteira dele (ver requireAuth/escopoAlvaras).
    empreiteira: {
      type: String,
      trim: true,
      uppercase: true,
    },
  },
  { timestamps: true }
);

// Validação extra que o mongoose.Schema sozinho não consegue expressar
// (envolve 2 campos ao mesmo tempo): roda antes de qualquer save/create,
// bloqueando se faltar email E chave de acesso, ou se for tipo EMPREITEIRA
// sem dizer qual empreiteira.
usuarioSchema.pre('validate', function () {
  if (!this.email && !this.chaveAcesso) {
    this.invalidate('email', 'Informe pelo menos um e-mail ou uma chave de acesso.');
  }
  if (this.tipo === 'EMPREITEIRA' && !this.empreiteira) {
    this.invalidate('empreiteira', 'Informe a empreiteira para usuários do tipo EMPREITEIRA.');
  }
});

// Hash de uma senha que ninguém conhece. Quando o usuário não existe, a senha
// digitada é comparada com ele só para o login demorar o mesmo tempo — uma
// resposta mais rápida revelaria quais contas existem.
const HASH_FICTICIO = bcrypt.hashSync(randomUUID(), 10);

// Os dois passos do login (routes/auth.js). Primeiro acha o usuário por email
// OU chave de acesso (null se não existir).
usuarioSchema.statics.acharPorIdentificador = async function (identificador) {
  const valor = identificador.trim().toLowerCase();
  return this.findOne({
    $or: [{ email: valor }, { chaveAcesso: valor.toUpperCase() }],
  }).select('+senhaHash');
};

// Depois compara a senha digitada com o hash salvo (bcrypt.compare — nunca
// descriptografa, só recalcula e compara). Chamar mesmo com `usuario` null.
usuarioSchema.statics.senhaConfere = async function (usuario, senha) {
  const confere = await bcrypt.compare(senha, usuario ? usuario.senhaHash : HASH_FICTICIO);
  return Boolean(usuario) && confere;
};

export default mongoose.model('Usuario', usuarioSchema);
