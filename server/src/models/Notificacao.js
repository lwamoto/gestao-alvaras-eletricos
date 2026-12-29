import mongoose from 'mongoose';

// Criada quando um alvará PARTICULAR muda de ENVIADO pra RECEBIDO e o
// usuário COPEL confirma "notificar" — é isso que faz o sino da empreiteira
// (NotificacoesSino.jsx) acender no front.
// A notificação é dirigida à empreiteira inteira, mas a leitura é individual:
// `lidaPor` guarda quem já leu.
const notificacaoSchema = new mongoose.Schema(
  {
    empreiteira: { type: String, required: true, trim: true, uppercase: true },
    alvaraId: { type: mongoose.Schema.Types.ObjectId, ref: 'Alvara', required: true },
    numeroProjeto: { type: String, required: true },
    mensagem: { type: String, required: true },
    // Só tem valor true em registros antigos, de quando a leitura valia para a
    // empreiteira toda; esses continuam lidos para todos.
    lida: { type: Boolean, default: false },
    lidaPor: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Usuario' }], default: [] },
    criadoPor: { type: String, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export default mongoose.model('Notificacao', notificacaoSchema);
