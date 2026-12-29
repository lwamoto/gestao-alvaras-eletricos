import Alvara from '../models/Alvara.js';
import { ErroRequisicao, exigirTextos } from './requisicao.js';
import { exigirData } from './datas.js';

// Validação e comparação dos campos editáveis do alvará, usadas pelo PATCH em
// routes/alvaras.js.

const CAMPOS_EDITAVEIS = [
  'numeroProjeto',
  'situacao',
  'responsavel',
  'ruaPrincipal',
  'transversal1',
  'transversal2',
  'dataMarcada',
  'dataRecebimentoAlvara',
  'numeroAlvara',
  'protocolo',
  'qtdPostes',
  'qtdCaboM',
  'qtdFolhas',
  'enderecos',
];

const TEXTOS_ALVARA = [
  'numeroProjeto',
  'situacao',
  'responsavel',
  'ruaPrincipal',
  'transversal1',
  'transversal2',
  'numeroAlvara',
  'protocolo',
];
const TEXTOS_ENDERECO = ['naturezaServico', 'localObra', 'transversal1', 'transversal2', 'pavimento', 'folhaNumero'];
const NUMEROS_ENDERECO = ['qtdExtensao', 'larguraM', 'areaM2'];
const CAMPOS_ENDERECO = [...TEXTOS_ENDERECO, ...NUMEROS_ENDERECO, 'constaNaSolicitacao'];

const MAX_FOLHAS = 99; // o rótulo da folha tem 2 dígitos (FL01 a FL99)

// Só aceita número de verdade, nunca texto: "1.500" significa 1500 para quem
// digita e 1,5 para o JavaScript, então quem converte é o front, que sabe o
// que foi digitado.
function exigirNumeros(dados, campos) {
  for (const campo of campos) {
    const valor = dados[campo];
    if (valor === undefined) continue;
    if (typeof valor !== 'number' || !Number.isFinite(valor) || valor < 0) {
      throw new ErroRequisicao(400, `O campo "${campo}" deve ser um número maior ou igual a zero.`);
    }
  }
}

// Lança ErroRequisicao (400) se algum campo enviado tiver tipo ou valor
// impossível. Obrigatoriedade e listas de opções continuam no schema.
export function validarEdicao(corpo) {
  exigirTextos(corpo, TEXTOS_ALVARA);
  if (corpo.numeroProjeto !== undefined && !corpo.numeroProjeto?.trim()) {
    throw new ErroRequisicao(400, 'Informe o número do projeto.');
  }
  if (corpo.situacao !== undefined && !corpo.situacao) {
    throw new ErroRequisicao(400, 'Informe a situação do alvará.');
  }
  exigirData(corpo, 'dataMarcada');
  exigirData(corpo, 'dataRecebimentoAlvara');
  exigirNumeros(corpo, ['qtdPostes', 'qtdCaboM']);

  const { qtdFolhas, enderecos } = corpo;
  if (qtdFolhas !== undefined && !(Number.isInteger(qtdFolhas) && qtdFolhas >= 1 && qtdFolhas <= MAX_FOLHAS)) {
    throw new ErroRequisicao(400, `A quantidade de folhas deve ser um número inteiro de 1 a ${MAX_FOLHAS}.`);
  }

  if (enderecos === undefined) return;
  if (!Array.isArray(enderecos)) throw new ErroRequisicao(400, 'A lista de endereços é inválida.');
  for (const endereco of enderecos) {
    if (!endereco || typeof endereco !== 'object' || Array.isArray(endereco)) {
      throw new ErroRequisicao(400, 'A lista de endereços é inválida.');
    }
    exigirTextos(endereco, TEXTOS_ENDERECO);
    exigirNumeros(endereco, NUMEROS_ENDERECO);
  }
}

// Deixa dois valores comparáveis: vazio é sempre null, números perdem o ruído
// de ponto flutuante e endereços perdem o _id, que o Mongoose gera de novo a
// cada gravação.
function normalizar(valor) {
  if (valor === undefined || valor === null || valor === '') return null;
  if (typeof valor === 'number') return Math.round(valor * 1e6) / 1e6;
  if (Array.isArray(valor)) {
    return Array.from(valor, (endereco) =>
      Object.fromEntries(CAMPOS_ENDERECO.map((campo) => [campo, normalizar(endereco[campo])]))
    );
  }
  return valor;
}

// Copia só os campos conhecidos de cada endereço recebido.
function limparEnderecos(enderecos) {
  return enderecos.map((endereco) =>
    Object.fromEntries(
      CAMPOS_ENDERECO.filter((campo) => endereco[campo] !== undefined).map((campo) => [campo, endereco[campo]])
    )
  );
}

// Compara o corpo já validado com o alvará atual e devolve só o que mudou:
// `alteracoes` (para gravar) e `diff` (para o histórico). O documento
// temporário aplica as conversões do schema (trim, maiúsculas, datas, valores
// padrão), para comparar os dois lados no mesmo formato.
export function calcularMudancas(antes, corpo) {
  const enviados = {};
  for (const campo of CAMPOS_EDITAVEIS) {
    if (corpo[campo] === undefined) continue;
    enviados[campo] = campo === 'enderecos' ? limparEnderecos(corpo.enderecos) : corpo[campo];
  }
  const convertido = new Alvara(enviados);

  const alteracoes = {};
  const diff = {};
  for (const campo of Object.keys(enviados)) {
    const de = normalizar(antes[campo]);
    const para = normalizar(convertido[campo]);
    if (JSON.stringify(de) === JSON.stringify(para)) continue;
    // Textos vão já convertidos; o resto vai como veio e o Mongoose converte e
    // valida na gravação, para que um valor inválido vire erro.
    alteracoes[campo] = TEXTOS_ALVARA.includes(campo) ? convertido[campo] : enviados[campo];
    diff[campo] = { de, para };
  }
  return { alteracoes, diff };
}
