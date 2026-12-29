// Folhas da Planilha de Alvará (FL01, FL02...). Alvarás antigos podem ter
// endereço sem folha, ou em uma folha acima de `qtdFolhas`. As regras daqui
// valem para a edição e para a impressão, para nenhum endereço sumir.

// Gera o rótulo padrão de folha a partir do número (1 -> "FL01", 12 -> "FL12").
export function labelFolha(n) {
  return `FL${String(n).padStart(2, '0')}`;
}

// Caminho inverso ("FL03" -> 3). Sem folha, ou com um texto que não dá uma
// folha de 1 a 99, conta como a primeira.
export function numeroDaFolha(folhaNumero) {
  const n = parseInt(String(folhaNumero || '').replace(/\D/g, ''), 10);
  return n >= 1 && n <= 99 ? n : 1;
}

// Quantas folhas o alvará tem de verdade: a quantidade gravada, ou mais, se
// houver endereço em uma folha acima dela.
export function totalDeFolhas(qtdFolhas, enderecos) {
  return Math.max(qtdFolhas || 1, ...(enderecos || []).map((e) => numeroDaFolha(e.folhaNumero)));
}
