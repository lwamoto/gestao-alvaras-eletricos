import mongoose from 'mongoose';
import { hojeEmSaoPaulo } from '../utils/datas.js';

// Entidade central do sistema. Cada alvará pertence a um tipo (CONSUMIDOR,
// PARTICULAR ou POO) e tem uma situação que evolui de A_FAZER -> ENVIADO ->
// RECEBIDO (ou NAO_NECESSARIO). enderecos é um array embutido (não uma
// coleção separada), já que sempre é lido/gravado junto com o alvará.

const enderecoSchema = {
  naturezaServico: { type: String, enum: ['5', '9', '290', 'Z'], default: '5' },
  localObra: { type: String, trim: true, default: '' },
  transversal1: { type: String, trim: true, default: '' },
  transversal2: { type: String, trim: true, default: '' },
  qtdExtensao: { type: Number, default: 0, min: 0 },
  larguraM: { type: Number, default: 0, min: 0 },
  pavimento: { type: String, trim: true, default: '' },
  areaM2: { type: Number, default: 0, min: 0 },
  folhaNumero: { type: String, trim: true, default: '' },
  // Controla se o Local da obra/Pavimento deste endereço entram no resumo
  // combinado da Solicitação de Alvará impressa (client/SolicitacaoImpressao.jsx).
  // Default true — some do resumo só quando alguém desmarca explicitamente.
  constaNaSolicitacao: { type: Boolean, default: true },
};

const alvaraSchema = new mongoose.Schema(
  {
    incluidoPor: { type: String, required: true, trim: true },
    numeroProjeto: { type: String, required: true, unique: true, trim: true },
    tipo: { type: String, required: true, enum: ['CONSUMIDOR', 'PARTICULAR', 'POO'] },
    // Validada contra a coleção Empreiteira nas rotas de criação/edição
    // (server/src/routes/alvaras.js) — não usamos mongoose `enum` aqui porque
    // a lista agora é gerenciável via CRUD, não fixa no schema.
    empreiteira: {
      type: String,
      trim: true,
      uppercase: true,
      required: [function () { return this.tipo === 'PARTICULAR'; }, 'Empreiteira é obrigatória para alvará PARTICULAR'],
    },
    situacao: {
      type: String,
      required: true,
      enum: ['A_FAZER', 'ENVIADO', 'RECEBIDO', 'NAO_NECESSARIO'],
      default: 'A_FAZER',
    },
    dataMarcada: { type: Date, default: hojeEmSaoPaulo },
    // Data em que o número do alvará (abaixo) foi efetivamente recebido —
    // só faz sentido quando situacao === 'RECEBIDO', mas fica livre pra
    // não travar edição fora de ordem.
    dataRecebimentoAlvara: { type: Date },
    // Número real emitido pela prefeitura (ex: "2026/9000001").
    numeroAlvara: { type: String, trim: true, default: '' },
    // Protocolo interno da empreiteira (padrão "01.<código>") — só relevante
    // pra alvará PARTICULAR, mas não é obrigatório.
    protocolo: { type: String, trim: true, default: '' },
    // uppercase:true evita "gustavo"/"GUSTAVO"/"Gustavo" quebrando o
    // agrupamento por responsável no Dashboard.
    responsavel: { type: String, trim: true, uppercase: true, default: '' },
    ruaPrincipal: { type: String, trim: true, default: '' },
    transversal1: { type: String, trim: true, default: '' },
    transversal2: { type: String, trim: true, default: '' },
    qtdPostes: { type: Number, default: 0, min: 0 },
    qtdCaboM: { type: Number, default: 0, min: 0 },
    // Quantas folhas (FL01, FL02...) esse alvará precisa — controla só a
    // TELA de edição de endereços (quantas abas/opções de folha oferecer),
    // não a impressão: a impressão continua olhando pra quais folhas os
    // endereços realmente têm marcado (client/SolicitacaoImpressao.jsx).
    qtdFolhas: { type: Number, default: 1, min: 1 },
    enderecos: { type: [enderecoSchema], default: [] },
    editadoPor: { type: String },
    editadoEm: { type: Date },
    // Sobe a cada edição (menos a de dataMarcada, feita na lista). O front
    // devolve a versão que leu e o PATCH recusa se ela já mudou, para uma
    // pessoa não desfazer a edição da outra. Alvarás antigos não têm o campo
    // no banco e valem como versão 0.
    versao: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export default mongoose.model('Alvara', alvaraSchema);
