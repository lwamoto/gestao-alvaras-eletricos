// Popula um banco de TESTE com alvarás fictícios, para demonstração e prints.
// Pode rodar de novo: pula qualquer numeroProjeto que já exista.
// Uso: node scripts/importarAlvarasDemo.js
// Recusa rodar com NODE_ENV=production ou em um banco que já tenha outros
// alvarás ou outras empreiteiras. Neste último caso, se for mesmo um banco de
// teste, confirme pelo nome dele: node scripts/importarAlvarasDemo.js --banco=nome_do_banco
import 'dotenv/config';
import mongoose from 'mongoose';
import Alvara from '../src/models/Alvara.js';
import Empreiteira from '../src/models/Empreiteira.js';
import HistoricoAlvara from '../src/models/HistoricoAlvara.js';
import Usuario from '../src/models/Usuario.js';

const INCLUIDO_POR = 'DADOS DE DEMONSTRAÇÃO';

const EMPREITEIRAS = ['EMPREITEIRA ALFA', 'EMPREITEIRA BETA', 'EMPREITEIRA GAMA'];

// [numeroProjeto, empreiteira, situacao, dataMarcada, dataRecebimento, numeroAlvara, protocolo]
const REGISTROS = [
  ['9000001', 'EMPREITEIRA ALFA', 'RECEBIDO', '2026-01-05', '2026-01-20', '2026/9000001', '01.00000000000001'],
  ['9000002', 'EMPREITEIRA ALFA', 'ENVIADO', '2026-01-12', '', '', '01.00000000000002'],
  ['9000003', 'EMPREITEIRA ALFA', 'A_FAZER', '2026-01-19', '', '', ''],
  ['9000004', 'EMPREITEIRA BETA', 'RECEBIDO', '2026-02-02', '2026-02-16', '2026/9000004', '01.00000000000004'],
  ['9000005', 'EMPREITEIRA BETA', 'ENVIADO', '2026-02-09', '', '', ''],
  ['9000006', 'EMPREITEIRA BETA', 'NAO_NECESSARIO', '2026-02-16', '', '', ''],
  ['9000007', 'EMPREITEIRA GAMA', 'RECEBIDO', '2026-03-02', '2026-03-18', '2026/9000007', ''],
  ['9000008', 'EMPREITEIRA GAMA', 'A_FAZER', '2026-03-09', '', '', ''],
];

const ENDERECOS = [
  { naturezaServico: '5', localObra: 'RUA EXEMPLO UM', transversal1: 'RUA EXEMPLO DOIS', transversal2: 'RUA EXEMPLO TRES', qtdExtensao: 2, larguraM: 1, pavimento: 'PASSEIO', areaM2: 1 },
  { naturezaServico: '9', localObra: 'RUA EXEMPLO UM', transversal1: 'RUA EXEMPLO DOIS', transversal2: 'RUA EXEMPLO TRES', qtdExtensao: 50, larguraM: 0.1, pavimento: 'PASSEIO', areaM2: 5 },
];

// Impede que os dados fictícios parem em um banco de verdade.
async function conferirBancoDeTeste() {
  const banco = mongoose.connection.name;
  const alvaras = await Alvara.countDocuments({ incluidoPor: { $ne: INCLUIDO_POR } });
  const empreiteiras = await Empreiteira.countDocuments({ nome: { $nin: EMPREITEIRAS } });
  if (alvaras + empreiteiras > 0 && !process.argv.includes(`--banco=${banco}`)) {
    throw new Error(
      `o banco "${banco}" já tem ${alvaras} alvará(s) e ${empreiteiras} empreiteira(s) que não são de demonstração; nada foi gravado. ` +
        `Se for um banco de teste, confirme com: node scripts/importarAlvarasDemo.js --banco=${banco}`
    );
  }
  console.log(`Gravando no banco "${banco}".`);
}

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('NODE_ENV=production; este script é só para banco de teste.');
  }
  await mongoose.connect(process.env.MONGODB_URI);
  await conferirBancoDeTeste();

  const usuario = await Usuario.findOne({ tipo: 'COPEL' }).sort({ createdAt: 1 });
  if (!usuario) throw new Error('Crie um usuário COPEL antes (scripts/criarUsuario.js).');

  for (const nome of EMPREITEIRAS) {
    if (!(await Empreiteira.findOne({ nome }))) await Empreiteira.create({ nome });
  }

  let criados = 0;
  for (const [numeroProjeto, empreiteira, situacao, dataMarcada, dataRecebimento, numeroAlvara, protocolo] of REGISTROS) {
    if (await Alvara.findOne({ numeroProjeto })) continue;

    const alvara = await Alvara.create({
      incluidoPor: INCLUIDO_POR,
      numeroProjeto,
      tipo: 'PARTICULAR',
      empreiteira,
      situacao,
      dataMarcada: new Date(dataMarcada),
      dataRecebimentoAlvara: dataRecebimento ? new Date(dataRecebimento) : undefined,
      numeroAlvara,
      protocolo,
      responsavel: 'RESPONSÁVEL EXEMPLO',
      qtdPostes: 2,
      qtdCaboM: 50,
      enderecos: ENDERECOS,
    });

    await HistoricoAlvara.create({
      alvaraId: alvara._id,
      numeroProjeto,
      acao: 'criado',
      usuarioId: usuario._id,
      usuarioNome: usuario.nome,
      alteracoes: { origem: 'Dados de demonstração' },
    });
    criados++;
  }

  console.log(`Concluído: ${criados} alvará(s) fictício(s) criado(s).`);
}

main()
  .catch((err) => {
    console.error('Erro na importação:', err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
