import mongoose from 'mongoose';

// Trilha de auditoria: um evento por criação/edição/exclusão de alvará.
// Fica em coleção própria (não um array dentro do Alvara) pra sobreviver
// mesmo se o alvará for excluído. numeroProjeto/usuarioNome são guardados
// duplicados de propósito (denormalizados), pra não depender de nenhuma
// referência ainda existir pra mostrar o histórico depois.

const historicoAlvaraSchema = new mongoose.Schema(
  {
    alvaraId: { type: mongoose.Schema.Types.ObjectId, ref: 'Alvara', required: true },
    numeroProjeto: { type: String, required: true },
    acao: { type: String, enum: ['criado', 'editado', 'excluido'], required: true },
    usuarioId: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario', required: true },
    usuarioNome: { type: String, required: true },
    alteracoes: { type: mongoose.Schema.Types.Mixed },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export default mongoose.model('HistoricoAlvara', historicoAlvaraSchema);
