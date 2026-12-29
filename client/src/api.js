import { request } from './http.js';

const API_URL = '/api/alvaras';

// LISTAR alvará: monta a URL com os filtros como query string (só inclui o
// que foi passado — filtro vazio não vira parâmetro na URL).
export async function listAlvaras(filtros = {}) {
  const params = new URLSearchParams();
  if (filtros.tipo) params.set('tipo', filtros.tipo);
  if (filtros.situacao) params.set('situacao', filtros.situacao);
  if (filtros.busca) params.set('busca', filtros.busca);
  if (filtros.empreiteira) params.set('empreiteira', filtros.empreiteira);
  if (filtros.pagina) params.set('pagina', filtros.pagina);
  if (filtros.limite) params.set('limite', filtros.limite);

  const query = params.toString();
  return request(query ? `${API_URL}?${query}` : API_URL, {}, 'Falha ao buscar alvarás');
}

// CRIAR alvará: manda o objeto inteiro como JSON no corpo da requisição.
export async function createAlvara(data) {
  return request(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  }, 'Falha ao criar alvará');
}

// Buscar 1 alvará pelo número do projeto (não pelo _id) — usado pelo painel e
// pela tela de impressão. Um 404 (não achou) devolve `null`; qualquer outra
// falha lança erro, pra tela não dizer "não encontrado" quando foi a conexão.
export async function getAlvaraPorProjeto(numeroProjeto) {
  try {
    return await request(`${API_URL}/projeto/${encodeURIComponent(numeroProjeto)}`, {}, 'Falha ao buscar alvará');
  } catch (err) {
    if (err.status === 404) return null;
    throw err;
  }
}

// ATUALIZAR alvará: id vai na URL (quem editar), alteracoes vai no corpo
// (o que mudar).
export async function updateAlvara(id, alteracoes) {
  return request(`${API_URL}/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(alteracoes),
  }, 'Falha ao atualizar alvará');
}

// EXCLUIR alvará pelo id.
export async function deleteAlvara(id) {
  return request(`${API_URL}/${id}`, { method: 'DELETE' }, 'Falha ao excluir alvará');
}

// Buscar os números prontos pro Dashboard (contagem por situação, responsável
// e empreiteira) — o servidor já calcula tudo, aqui só pede.
export async function getEstatisticas() {
  return request(`${API_URL}/estatisticas`, {}, 'Falha ao buscar estatísticas');
}
