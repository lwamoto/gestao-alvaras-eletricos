import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import mongoose from 'mongoose';
import alvarasRouter from './routes/alvaras.js';
import authRouter from './routes/auth.js';
import usuariosRouter from './routes/usuarios.js';
import empreiteirasRouter from './routes/empreiteiras.js';
import notificacoesRouter from './routes/notificacoes.js';
import { requireAuth } from './middleware/auth.js';
import { rotaNaoEncontrada, tratarErros } from './middleware/erros.js';
import { problemasDeConfiguracao, quantidadeDeProxies, segredoCurto } from './config.js';
import {
  concluirRenomeacoesPendentes,
  descreverVinculos,
  listarVinculosSemCadastro,
} from './utils/renomearEmpreiteira.js';

// Ponto de entrada do backend. Monta o Express, conecta no MongoDB e liga
// cada grupo de rotas no seu prefixo (/api/auth, /api/alvaras, etc). Só
// /api/auth fica sem requireAuth — o resto exige estar logado (cookie JWT
// válido) antes de chegar na lógica de negócio.

const problemas = problemasDeConfiguracao();
if (problemas.length > 0) {
  console.error('O servidor não foi iniciado. Corrija a configuração:');
  for (const problema of problemas) console.error(`- ${problema}`);
  process.exit(1);
}
if (segredoCurto()) {
  console.warn('Aviso: JWT_SECRET tem menos de 32 caracteres. Gere um valor maior (veja server/.env.example).');
}

const app = express();
// Sem proxy configurado, req.ip é o endereço de quem se conectou de fato (ver
// TRUST_PROXY no .env.example). O limite de tentativas de login depende disso.
app.set('trust proxy', quantidadeDeProxies());
app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173', credentials: true }));
app.use(express.json());
app.use(cookieParser());

app.use('/api/auth', authRouter);
app.use('/api/alvaras', requireAuth, alvarasRouter);
app.use('/api/usuarios', requireAuth, usuariosRouter);
app.use('/api/empreiteiras', requireAuth, empreiteirasRouter);
app.use('/api/notificacoes', requireAuth, notificacoesRouter);

// Sempre por último: só chega aqui o que nenhuma rota respondeu ou o que falhou.
app.use(rotaNaoEncontrada);
app.use(tratarErros);

const PORT = process.env.PORT || 4000;

// Só avisa: escolher a empreiteira certa exige uma pessoa.
async function avisarVinculosSemCadastro() {
  const orfaos = await listarVinculosSemCadastro();
  if (orfaos.length === 0) return;
  console.warn(`Aviso: ${orfaos.length} empreiteira(s) sem cadastro ainda têm registros vinculados. Os usuários delas não conseguem entrar.`);
  for (const orfao of orfaos) console.warn(`- ${orfao.nome}: ${descreverVinculos(orfao)}`);
  console.warn('Para corrigir: node scripts/religarEmpreiteira.js');
}

mongoose
  .connect(process.env.MONGODB_URI)
  .then(async () => {
    console.log('Conectado ao MongoDB');
    try {
      await concluirRenomeacoesPendentes();
    } catch (err) {
      // Não impede a partida: o acesso funciona pelos dois nomes até concluir.
      console.error('Falha ao concluir renomeação de empreiteira pendente:', err.message);
    }
    try {
      await avisarVinculosSemCadastro();
    } catch (err) {
      console.error('Falha ao procurar vínculos de empreiteiras sem cadastro:', err.message);
    }
    app.listen(PORT, () => console.log(`Servidor rodando em http://localhost:${PORT}`));
  })
  .catch((err) => {
    console.error('Erro ao conectar no MongoDB:', err.message);
    process.exit(1);
  });
