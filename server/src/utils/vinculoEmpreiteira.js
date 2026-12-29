import Empreiteira from '../models/Empreiteira.js';
import { ErroRequisicao } from './requisicao.js';

// Confere, logo DEPOIS de criar um alvará ou usuário, se a empreiteira dele
// ainda vale. A exclusão desativa a empresa antes de contar os vínculos; então,
// se a contagem não viu este registro, aqui a empresa já aparece inativa (ou
// nem existe) e o cadastro é desfeito. Sem isso, ele ficaria sem empresa.
export async function confirmarVinculo(documento, empreiteira) {
  const Modelo = documento.constructor;
  const atual = await Empreiteira.findOne({ _id: empreiteira._id, ativo: { $ne: false } });
  if (!atual) {
    await Modelo.deleteOne({ _id: documento._id });
    throw new ErroRequisicao(
      409,
      'A empreiteira foi desativada ou excluída durante o cadastro, e nada foi gravado. Confira a empreiteira e tente de novo.'
    );
  }
  // Renomeada durante o cadastro: a troca de nome pode ter passado antes de
  // este registro existir.
  if (atual.nome !== empreiteira.nome) {
    await Modelo.updateOne({ _id: documento._id, empreiteira: empreiteira.nome }, { $set: { empreiteira: atual.nome } });
    documento.empreiteira = atual.nome;
  }
}
