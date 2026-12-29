import Alvara from '../models/Alvara.js';
import Empreiteira from '../models/Empreiteira.js';
import Notificacao from '../models/Notificacao.js';
import Usuario from '../models/Usuario.js';

// Usuários, alvarás e notificações guardam o NOME da empreiteira, então
// renomear exige atualizar todos eles. Um MongoDB local simples não tem
// transações; por isso o nome antigo fica anotado em `nomesPendentes` até tudo
// ser atualizado. Se algo falhar no meio, o acesso continua funcionando pelos
// dois nomes (ver requireAuth) e basta repetir esta função para concluir.

// Troca o nome gravado nos registros vinculados e devolve quantos mudaram.
export async function trocarNomeNosVinculos(antigos, novo) {
  const filtro = { empreiteira: { $in: antigos } };
  const novoNome = { $set: { empreiteira: novo } };
  // timestamps: false — renomear a empresa não é uma edição do alvará.
  const opcoes = { timestamps: false };
  const alvaras = await Alvara.updateMany(filtro, novoNome, opcoes);
  const notificacoes = await Notificacao.updateMany(filtro, novoNome, opcoes);
  const usuarios = await Usuario.updateMany(filtro, novoNome, opcoes);
  return {
    usuarios: usuarios.modifiedCount,
    alvaras: alvaras.modifiedCount,
    notificacoes: notificacoes.modifiedCount,
  };
}

// Leva o nome atual a todos os registros que ainda usam um nome antigo.
// Pode ser repetida à vontade: o que já foi atualizado não é tocado.
export async function concluirRenomeacao(empreiteira) {
  const antigos = [...(empreiteira.nomesPendentes || [])];
  if (antigos.length === 0) return empreiteira;

  await trocarNomeNosVinculos(antigos, empreiteira.nome);

  // Só limpa a pendência se o nome ainda for este: se alguém renomeou de novo
  // nesse meio-tempo, a outra renomeação é que termina o serviço.
  const concluida = await Empreiteira.findOneAndUpdate(
    { _id: empreiteira._id, nome: empreiteira.nome },
    { $unset: { nomesPendentes: 1 } },
    { returnDocument: 'after' }
  );
  return concluida || empreiteira;
}

// Chamada ao iniciar o servidor, para terminar o que uma queda interrompeu.
export async function concluirRenomeacoesPendentes() {
  const pendentes = await Empreiteira.find({ 'nomesPendentes.0': { $exists: true } });
  for (const empreiteira of pendentes) {
    await concluirRenomeacao(empreiteira);
    console.log(`Renomeação pendente concluída: ${empreiteira.nome}`);
  }
}

// Nomes de empreiteira que aparecem em registros mas não têm cadastro. Vêm de
// versões antigas, em que renomear ou excluir não cuidava dos vínculos. Quem
// está ligado a um desses nomes não consegue entrar. Devolve
// [{ nome, usuarios, alvaras, notificacoes }].
export async function listarVinculosSemCadastro() {
  const cadastradas = await Empreiteira.find().lean();
  const conhecidos = cadastradas.flatMap((e) => [e.nome, ...(e.nomesPendentes || [])]);
  const semCadastro = { empreiteira: { $nin: [...conhecidos, null, ''] } };

  const orfaos = new Map();
  async function contar(campo, Model, filtro) {
    const grupos = await Model.aggregate([{ $match: filtro }, { $group: { _id: '$empreiteira', total: { $sum: 1 } } }]);
    for (const { _id: nome, total } of grupos) {
      if (!orfaos.has(nome)) orfaos.set(nome, { nome, usuarios: 0, alvaras: 0, notificacoes: 0 });
      orfaos.get(nome)[campo] = total;
    }
  }
  // Só usuários do tipo EMPREITEIRA: nos demais, o nome gravado não tem efeito.
  await contar('usuarios', Usuario, { ...semCadastro, tipo: 'EMPREITEIRA' });
  await contar('alvaras', Alvara, semCadastro);
  await contar('notificacoes', Notificacao, semCadastro);
  return [...orfaos.values()].sort((a, b) => a.nome.localeCompare(b.nome));
}

export function descreverVinculos({ usuarios, alvaras, notificacoes }) {
  return `${usuarios} usuário(s), ${alvaras} alvará(s), ${notificacoes} notificação(ões)`;
}
