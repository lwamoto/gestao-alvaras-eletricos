// Datas "de calendário" (data marcada, data de recebimento) são gravadas como
// meia-noite UTC do dia escolhido: o dia certo é o que está escrito na data,
// sem converter fuso. Registros antigos e createdAt têm horário de verdade;
// nesses, o dia certo é o de São Paulo.

const FUSO = 'America/Sao_Paulo';

// Devolve "AAAA-MM-DD", o único formato que um <input type="date"> aceita.
export function paraInputDate(iso) {
  if (!iso) return '';
  if (String(iso).endsWith('T00:00:00.000Z')) return iso.slice(0, 10);
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: FUSO,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(iso));
  const valor = (tipo) => partes.find((p) => p.type === tipo).value;
  return `${valor('year')}-${valor('month')}-${valor('day')}`;
}

// A mesma data no padrão brasileiro "dd/mm/aaaa".
export function formatarDataSomente(iso) {
  return paraInputDate(iso).split('-').reverse().join('/');
}
