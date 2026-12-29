import { ErroRequisicao } from './requisicao.js';

// As datas "de calendário" (data marcada, data de recebimento) são gravadas
// como meia-noite UTC do dia escolhido, que é o que o banco recebe quando o
// front envia "AAAA-MM-DD".

// Dia de hoje em São Paulo, nesse mesmo formato. Usar Date.now() direto fazia
// o alvará criado depois das 21h aparecer com a data do dia seguinte.
export function hojeEmSaoPaulo() {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const valor = (tipo) => partes.find((p) => p.type === tipo).value;
  return new Date(`${valor('year')}-${valor('month')}-${valor('day')}T00:00:00.000Z`);
}

const FORMATO = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z)?$/;

// Aceita "AAAA-MM-DD" ou data ISO completa em UTC; null e '' significam "sem
// data". A faixa de anos barra datas pela metade, como 0002-01-01, que o campo
// do navegador envia enquanto o ano ainda está sendo digitado.
export function exigirData(dados, campo) {
  const valor = dados[campo];
  if (valor === undefined || valor === null || valor === '') return;

  const data = typeof valor === 'string' && FORMATO.test(valor) ? new Date(valor) : null;
  const existe =
    data && !Number.isNaN(data.getTime()) && data.toISOString().slice(0, 10) === valor.slice(0, 10);
  const ano = existe ? data.getUTCFullYear() : 0;
  if (ano < 2000 || ano > 2100) {
    throw new ErroRequisicao(400, `Data inválida no campo "${campo}".`);
  }
}
