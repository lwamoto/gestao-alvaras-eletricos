import { corFixaDoTipo } from './constants.js';

// Situação (enviado/recebido) manda mais que o tipo na hora de colorir —
// se caiu num desses dois estados, fica verde independente de tudo o resto.
export function corDoAlvara(alvara) {
  if (alvara.situacao === 'ENVIADO' || alvara.situacao === 'RECEBIDO') return 'verde';
  return null;
}

// Cor de fundo/etiqueta do tipo (CONSUMIDOR/PARTICULAR/POO): verde se
// enviado/recebido, senão a cor fixa daquele tipo (constants.js).
export function corDoTipo(alvara) {
  return corDoAlvara(alvara) || corFixaDoTipo(alvara.tipo);
}

// Cor do número do projeto na tabela: verde se enviado/recebido, senão preto.
export function corDoNumero(alvara) {
  return corDoAlvara(alvara) || 'preto';
}
