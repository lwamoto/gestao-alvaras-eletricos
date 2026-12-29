import { request } from './http.js';

const API_URL = '/api/usuarios';

// LISTAR todos os usuários (tela UsuariosAdmin).
export async function listUsuarios() {
  return request(API_URL, {}, 'Falha ao buscar usuários');
}

// CRIAR usuário novo.
export async function createUsuario(dados) {
  return request(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(dados),
  }, 'Falha ao criar usuário');
}

// ATUALIZAR usuário: id na URL (quem editar), alteracoes no corpo (o que
// mudar — sempre o formulário inteiro, não só o campo alterado).
export async function updateUsuario(id, alteracoes) {
  return request(`${API_URL}/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(alteracoes),
  }, 'Falha ao atualizar usuário');
}

// EXCLUIR usuário pelo id.
export async function deleteUsuario(id) {
  return request(`${API_URL}/${id}`, { method: 'DELETE' }, 'Falha ao excluir usuário');
}
