// Religa registros que ficaram com o nome de uma empreiteira sem cadastro
// (renomeada ou excluída por uma versão antiga do sistema).
// Só listar, sem alterar nada: node scripts/religarEmpreiteira.js
// Corrigir: node scripts/religarEmpreiteira.js --de="NOME ANTIGO" --para="NOME CADASTRADO"
// Atualiza usuários, alvarás e notificações. Faça uma cópia do banco antes: se
// a empreiteira de destino já tiver registros, não dá para separar depois.
import 'dotenv/config';
import mongoose from 'mongoose';
import Empreiteira from '../src/models/Empreiteira.js';
import {
  descreverVinculos,
  listarVinculosSemCadastro,
  trocarNomeNosVinculos,
} from '../src/utils/renomearEmpreiteira.js';

function lerOpcoes() {
  const opcoes = {};
  for (const argumento of process.argv.slice(2)) {
    const [, nome, valor] = argumento.match(/^--(de|para)=(.+)$/) || [];
    if (!nome) throw new Error(`opção desconhecida: ${argumento}`);
    opcoes[nome] = valor.trim().toUpperCase();
  }
  if (Boolean(opcoes.de) !== Boolean(opcoes.para)) throw new Error('informe --de e --para juntos.');
  return opcoes;
}

async function main() {
  const { de, para } = lerOpcoes();
  await mongoose.connect(process.env.MONGODB_URI);
  console.log(`Banco: "${mongoose.connection.name}".`);

  const orfaos = await listarVinculosSemCadastro();
  if (!de) {
    if (orfaos.length === 0) {
      console.log('Nenhum registro com empreiteira sem cadastro.');
      return;
    }
    console.log('Empreiteiras sem cadastro que ainda têm registros vinculados:');
    for (const orfao of orfaos) console.log(`- ${orfao.nome}: ${descreverVinculos(orfao)}`);
    console.log('Nada foi alterado. Para corrigir: node scripts/religarEmpreiteira.js --de="NOME ANTIGO" --para="NOME CADASTRADO"');
    return;
  }

  if (!orfaos.some((orfao) => orfao.nome === de)) {
    throw new Error(`"${de}" não está na lista de empreiteiras sem cadastro; nada foi alterado.`);
  }
  const destino = await Empreiteira.findOne({ nome: para });
  if (!destino) throw new Error(`"${para}" não está cadastrada; nada foi alterado.`);

  const alterados = await trocarNomeNosVinculos([de], destino.nome);
  console.log(`Religados de "${de}" para "${destino.nome}": ${descreverVinculos(alterados)}.`);
  if (!destino.ativo) console.log('Atenção: essa empreiteira está inativa, então os usuários dela continuam sem acesso.');
}

main()
  .catch((err) => {
    console.error('Erro ao religar empreiteira:', err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
