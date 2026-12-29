import mongoose from 'mongoose';

// Lista de empresas empreiteiras. Alimenta os menus de seleção do cadastro
// de alvará e de usuário — só as marcadas como `ativo` aparecem pra escolher.

const empreiteiraSchema = new mongoose.Schema(
  {
    nome: { type: String, required: true, trim: true, uppercase: true, unique: true },
    ativo: { type: Boolean, default: true },
    // Nomes antigos que ainda podem existir em usuários/alvarás/notificações
    // porque uma renomeação não terminou (ver utils/renomearEmpreiteira.js).
    // Normalmente nem existe no documento.
    nomesPendentes: { type: [String], default: undefined },
  },
  { timestamps: true }
);

// Acha a empreiteira ativa pelo nome (atual ou pendente), ou null. É a regra
// única usada no cadastro de alvará, no de usuário e no controle de acesso.
// `$ne: false` trata documento sem o campo `ativo` como ativo.
empreiteiraSchema.statics.acharAtiva = async function (nome) {
  const valor = typeof nome === 'string' ? nome.trim().toUpperCase() : '';
  if (!valor) return null;
  return this.findOne({ ativo: { $ne: false }, $or: [{ nome: valor }, { nomesPendentes: valor }] });
};

export default mongoose.model('Empreiteira', empreiteiraSchema);
