import { request } from './http.js';

const AUTH_URL = '/api/auth';

// Aqui um 401 é senha errada ou "ninguém logado ainda", não sessão que caiu.
const SEM_AVISO = { sessao: false };

// Login: manda identificador (email ou chave de acesso) + senha, servidor
// devolve o crachá (cookie) e o usuário logado.
export async function login(identificador, senha) {
  const { usuario } = await request(
    `${AUTH_URL}/login`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identificador, senha }),
    },
    'Falha ao entrar.',
    SEM_AVISO
  );
  return usuario;
}

// Logout: avisa o servidor pra apagar o cookie de sessão.
export async function logout() {
  await request(`${AUTH_URL}/logout`, { method: 'POST' }, 'Falha ao sair.', SEM_AVISO);
}

// Restaurar sessão: pergunta "quem tá logado com esse cookie agora?" — é
// chamada pelo AuthContext quando o app abre, pra não perder o login num
// F5 (o React esquece tudo, mas o cookie continua no navegador).
export async function me() {
  const { usuario } = await request(`${AUTH_URL}/me`, {}, 'Não autenticado.', SEM_AVISO);
  return usuario;
}
