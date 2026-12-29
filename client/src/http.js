// Mensageiro genérico, usado por todos os *Api.js: faz o fetch com o cookie
// sempre junto (credentials: 'include'), trata resposta vazia (204, ex:
// delete) e, quando a resposta não é 2xx, lança um erro com a mensagem do
// servidor, o `status` HTTP e o `codigo` (quando o servidor manda um).

export const EVENTO_SESSAO_ENCERRADA = 'sca:sessao-encerrada';

// `sessao: false` é só para login, logout e /me (authApi.js): neles um 401 não
// quer dizer que a sessão em uso caiu.
export async function request(path, options = {}, fallback = 'Falha na requisição.', { sessao = true } = {}) {
  let res;
  try {
    res = await fetch(path, { credentials: 'include', ...options });
  } catch {
    throw new Error('Sem conexão com o servidor. Tente novamente.');
  }
  if (res.status === 204) return null;

  const contentType = res.headers.get('content-type') || '';
  const body = contentType.includes('application/json') ? await res.json() : null;
  if (res.ok) return body;

  const erro = new Error(body?.erro || fallback);
  erro.status = res.status;
  erro.codigo = body?.codigo;
  // Sessão vencida ou encerrada: avisa o AuthContext, que mostra o login por
  // cima da tela. A mensagem fica na tela de baixo, pra quando a pessoa voltar.
  if (sessao && res.status === 401) {
    if (!erro.codigo) erro.message = 'Sua sessão terminou antes de concluir. Tente de novo.';
    window.dispatchEvent(new CustomEvent(EVENTO_SESSAO_ENCERRADA, { detail: erro }));
  }
  throw erro;
}
