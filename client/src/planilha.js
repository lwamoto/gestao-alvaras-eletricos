// Converte o que foi digitado em número, ou null se não for um número maior ou
// igual a zero. Aceita vírgula ou ponto como decimal ("1,5" e "1.5"), mas ponto
// seguido de grupos de 3 dígitos é milhar, como se escreve no Brasil: "1.500"
// é mil e quinhentos, não 1,5.
export function lerNumero(valor) {
  if (typeof valor === 'number') return Number.isFinite(valor) ? valor : null;
  let texto = String(valor ?? '').trim();
  if (/^[1-9]\d{0,2}(\.\d{3})+(,\d*)?$/.test(texto)) texto = texto.replaceAll('.', '');
  texto = texto.replace(',', '.');
  return /^(\d+\.?\d*|\.\d+)$/.test(texto) ? Number(texto) : null;
}

// Caminho inverso: número do banco pro campo de edição. Com exatamente 3 casas
// usa vírgula, senão 1.125 voltaria como mil cento e vinte e cinco.
export function numeroParaCampo(valor) {
  const texto = String(valor);
  return /\.\d{3}$/.test(texto) ? texto.replace('.', ',') : texto;
}

// Arredonda em 3 casas, o máximo que a planilha guarda — somar decimais em
// JavaScript deixa sobras como 30.299999999999997.
function arredondar(n) {
  return Math.round(n * 1000) / 1000;
}

// Regras de formatação numérica da Planilha de Alvará: sempre ponto decimal
// (nunca vírgula) e de 1 a 3 casas depois do ponto — "7" vira "7.0".
export function formatarNumeroPlanilha(valor) {
  const n = lerNumero(valor);
  if (n === null) return '0.0';
  return arredondar(n).toFixed(3).replace(/0{1,2}$/, '');
}

// Largura e área não são digitadas — derivam da natureza do serviço:
// postes (natureza 5) sempre 1.0x1.0; cabos (9/290/Z) largura fixa em 0.1 e
// área = extensão(m) × 0.1, arredondada pro múltiplo de 0.05 mais próximo.
export function calcularLarguraArea(naturezaServico, qtdExtensao) {
  if (naturezaServico === '5') {
    return { larguraM: 1, areaM2: 1 };
  }
  const qtd = lerNumero(qtdExtensao) || 0;
  const areaBruta = qtd * 0.1;
  const areaM2 = arredondar(Math.round(areaBruta / 0.05) * 0.05);
  return { larguraM: 0.1, areaM2 };
}

// Soma poste/cabo de um grupo de endereços — natureza '5' é poste, qualquer
// outra (9/290/Z) é cabo. Usada tanto na impressão (SolicitacaoImpressao.jsx,
// totais por folha) quanto na tela de edição (AlvaraDetalhePainel.jsx, total
// automático ao salvar) — um lugar só pra essa conta não ficar dessincronizada
// entre as duas telas.
export function totaisPorNatureza(enderecos) {
  let qtdPostes = 0;
  let qtdCaboM = 0;
  for (const e of enderecos) {
    const qtd = lerNumero(e.qtdExtensao) || 0;
    if (e.naturezaServico === '5') qtdPostes += qtd;
    else qtdCaboM += qtd;
  }
  return { qtdPostes: arredondar(qtdPostes), qtdCaboM: arredondar(qtdCaboM) };
}

// Totais de um alvará já salvo: a fonte da verdade é a própria tabela de
// endereços. Os campos qtdPostes/qtdCaboM gravados no banco só entram como
// reserva — alvarás antigos, criados antes do total automático existir,
// podem ter 0 gravado mesmo com endereços preenchidos, e imprimir "0 postes"
// com a planilha cheia seria errado.
export function totaisDoAlvara(alvara) {
  const soma = totaisPorNatureza(alvara.enderecos || []);
  return {
    qtdPostes: soma.qtdPostes || arredondar(alvara.qtdPostes || 0),
    qtdCaboM: soma.qtdCaboM || arredondar(alvara.qtdCaboM || 0),
  };
}
