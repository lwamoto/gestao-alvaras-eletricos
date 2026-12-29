import jwt from 'jsonwebtoken';

// Criação e remoção do cookie de sessão. Fica fora de routes/auth.js porque a
// troca da própria senha (routes/usuarios.js) também precisa renovar o cookie.

const NOME_COOKIE = 'sca_token';

const COOKIE_OPTS = {
  httpOnly: true,
  sameSite: 'lax',
  // Só trafega por HTTPS em produção ou quando o front-end já é servido por
  // HTTPS, mesmo que alguém esqueça de definir NODE_ENV.
  secure:
    process.env.NODE_ENV === 'production' ||
    (process.env.CLIENT_ORIGIN || '').startsWith('https://'),
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 dias
};

// Assina um JWT com os dados do usuário e guarda no cookie httpOnly. `versao`
// é comparada em requireAuth: quando a senha muda, a versão do usuário sobe e
// os tokens antigos deixam de valer.
export function abrirSessao(res, usuario) {
  const token = jwt.sign(
    {
      id: usuario._id,
      nome: usuario.nome,
      email: usuario.email,
      tipo: usuario.tipo,
      empreiteira: usuario.empreiteira || null,
      versao: usuario.versaoSessao || 0,
    },
    process.env.JWT_SECRET,
    { expiresIn: '7d' }
  );
  res.cookie(NOME_COOKIE, token, COOKIE_OPTS);
}

// Apaga o cookie (mesmas opções usadas ao criar, senão o navegador não
// reconhece como o mesmo cookie pra remover). O maxAge fica de fora: o
// Express 5 ignora/avisa quando ele vem junto no clearCookie.
export function fecharSessao(res) {
  const { maxAge, ...opcoesSemMaxAge } = COOKIE_OPTS;
  res.clearCookie(NOME_COOKIE, opcoesSemMaxAge);
}
