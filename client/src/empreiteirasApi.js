import { request } from './http.js';

const API_URL = '/api/empreiteiras';

// LISTAR empreiteiras. somenteAtivas=true filtra as desativadas de fora —
// usado nos combos de seleção (form de alvará/usuário), que só devem
// oferecer empreiteira ativa.
export async function listEmpreiteiras({ somenteAtivas = false } = {}) {
  const query = somenteAtivas ? '?ativas=1' : '';
  return request(`${API_URL}${query}`, {}, 'Falha ao buscar empreiteiras');
}

// CRIAR empreiteira nova, só com o nome.
export async function createEmpreiteira(nome) {
  return request(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nome }),
  }, 'Falha ao criar empreiteira');
}

// ATUALIZAR empreiteira (renomear e/ou ativar/desativar).
export async function updateEmpreiteira(id, alteracoes) {
  return request(`${API_URL}/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(alteracoes),
  }, 'Falha ao atualizar empreiteira');
}

// EXCLUIR empreiteira pelo id.
export async function deleteEmpreiteira(id) {
  return request(`${API_URL}/${id}`, { method: 'DELETE' }, 'Falha ao excluir empreiteira');
}
