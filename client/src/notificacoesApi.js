import { request } from './http.js';

const API_URL = '/api/notificacoes';

// LISTAR as últimas notificações (pro dropdown do sininho).
export async function listNotificacoes() {
  return request(API_URL, {}, 'Falha ao buscar notificações');
}

// Contar quantas notificações ainda não foram lidas — é esse número que
// aparece na bolinha vermelha em cima do sino.
export async function contarNaoLidas() {
  const { total } = await request(`${API_URL}/nao-lidas`, {}, 'Falha ao buscar notificações');
  return total;
}

// Marcar UMA notificação específica como lida (clique nela).
export async function marcarLida(id) {
  return request(`${API_URL}/${id}/marcar-lida`, { method: 'PATCH' }, 'Falha ao marcar notificação como lida');
}

// Marcar TODAS como lidas de uma vez (botão "marcar todas como lidas").
export async function marcarTodasLidas() {
  return request(`${API_URL}/marcar-todas-lidas`, { method: 'PATCH' }, 'Falha ao marcar notificações como lidas');
}
