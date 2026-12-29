// Cria um usuário do SCA por linha de comando (bootstrap — depois disso,
// use a tela "Usuários" dentro do sistema, logado como um usuário COPEL).
// Uso COPEL:      node scripts/criarUsuario.js "Nome Completo" email@copel.com C000000 SUA_SENHA_FORTE
// Uso EMPREITEIRA: node scripts/criarUsuario.js "Nome Completo" email@empresa.com - SUA_SENHA_FORTE EMPREITEIRA "EMPREITEIRA ALFA"
// Use - (hífen) no lugar do e-mail ou da chave que não existir. Não use "": o
// PowerShell 5.1 descarta argumentos vazios e os seguintes mudam de posição.
import 'dotenv/config';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import Usuario from '../src/models/Usuario.js';
import Empreiteira from '../src/models/Empreiteira.js';

const [nome, emailArg, chaveArg, senha, tipoArg, empreiteiraArg] = process.argv.slice(2);
const email = emailArg === '-' ? '' : emailArg;
const chaveAcesso = chaveArg === '-' ? '' : chaveArg;
const tipo = tipoArg || 'COPEL';
const empreiteira = empreiteiraArg || '';

// Imprime a linha de ajuda quando os argumentos obrigatórios faltam.
function uso() {
  console.log('Uso: node scripts/criarUsuario.js "Nome Completo" email@copel.com C000000 SUA_SENHA_FORTE [COPEL|EMPREITEIRA] [NomeEmpreiteira]');
  console.log('Use - (hífen) no lugar do e-mail ou da chave de acesso que não existir.');
}

// Valida os argumentos, conecta no banco, confere duplicidade e cria o
// usuário — mesmas regras da rota POST /api/usuarios, só que rodando fora
// do servidor (por isso hash de senha e checagens são refeitos aqui).
async function main() {
  if (!nome || !senha) {
    uso();
    process.exit(1);
  }
  if (!email && !chaveAcesso) {
    console.error('Informe pelo menos um e-mail ou uma chave de acesso.');
    process.exit(1);
  }
  if (email && !/^\S+@\S+\.\S+$/.test(email)) {
    console.error('E-mail inválido.');
    process.exit(1);
  }
  if (senha.length < 6) {
    console.error('A senha precisa ter pelo menos 6 caracteres.');
    process.exit(1);
  }
  if (!['COPEL', 'EMPREITEIRA'].includes(tipo)) {
    console.error('Tipo inválido — use COPEL ou EMPREITEIRA.');
    uso();
    process.exit(1);
  }
  if (tipo === 'EMPREITEIRA' && !empreiteira) {
    console.error('Informe o nome da empreiteira (6º argumento) para tipo EMPREITEIRA.');
    process.exit(1);
  }

  await mongoose.connect(process.env.MONGODB_URI);

  let nomeEmpreiteira;
  if (tipo === 'EMPREITEIRA') {
    nomeEmpreiteira = (await Empreiteira.acharAtiva(empreiteira))?.nome;
    if (!nomeEmpreiteira) {
      console.error(`Empreiteira "${empreiteira}" não cadastrada ou inativa. Cadastre-a ou ative-a antes, na tela Empreiteiras.`);
      await mongoose.disconnect();
      process.exit(1);
    }
  }

  const existente = await Usuario.findOne({
    $or: [
      ...(email ? [{ email: email.toLowerCase() }] : []),
      ...(chaveAcesso ? [{ chaveAcesso: chaveAcesso.toUpperCase() }] : []),
    ],
  });
  if (existente) {
    console.error('Já existe um usuário com esse e-mail ou chave de acesso.');
    await mongoose.disconnect();
    process.exit(1);
  }

  const senhaHash = await bcrypt.hash(senha, 10);
  const usuario = await Usuario.create({
    nome,
    email: email || undefined,
    chaveAcesso: chaveAcesso || undefined,
    senhaHash,
    tipo,
    empreiteira: nomeEmpreiteira,
  });

  console.log(`Usuário criado: ${usuario.nome} (${usuario.tipo}${usuario.empreiteira ? ' — ' + usuario.empreiteira : ''})`);
  await mongoose.disconnect();
  process.exit(0);
}

main().catch((err) => {
  console.error('Erro ao criar usuário:', err.message);
  process.exit(1);
});
