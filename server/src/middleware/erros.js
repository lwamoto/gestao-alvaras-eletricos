import { ErroRequisicao } from '../utils/requisicao.js';

// Últimos middlewares do Express: rota inexistente e tratamento central de
// erro. O detalhe técnico vai só para o console; a resposta leva uma mensagem
// segura no formato { erro, codigo? }.

export function rotaNaoEncontrada(req, res) {
  res.status(404).json({ erro: 'Rota não encontrada.' });
}

// Traduz um erro de validação do Mongoose. Só repassa mensagens escritas nos
// nossos models; as padrão do Mongoose (em inglês, com o caminho entre crases)
// viram um texto genérico.
function mensagemDeValidacao(err) {
  const mensagens = Object.values(err.errors || {}).map((e) => {
    if (e.name === 'ValidatorError' && e.message && !e.message.includes('`')) return e.message;
    if (e.kind === 'required') return `Preencha o campo "${e.path}".`;
    return e.path ? `Valor inválido no campo "${e.path}".` : 'Dados inválidos.';
  });
  return [...new Set(mensagens)].join(' ') || 'Dados inválidos.';
}

// Os 4 parâmetros são obrigatórios: é por eles que o Express reconhece um
// middleware de erro.
export function tratarErros(err, req, res, next) {
  if (res.headersSent) return next(err);

  if (err instanceof ErroRequisicao) {
    return res.status(err.status).json({ erro: err.message, codigo: err.codigo });
  }
  if (err?.name === 'ValidationError') {
    return res.status(400).json({ erro: mensagemDeValidacao(err) });
  }
  if (err?.name === 'CastError') {
    return res.status(400).json({ erro: `Valor inválido no campo "${err.path}".` });
  }
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ erro: 'Os dados enviados são grandes demais.' });
  }
  // JSON malformado, URL mal codificada e afins: erros 4xx do próprio Express.
  if (err?.status >= 400 && err?.status < 500) {
    return res.status(err.status).json({ erro: 'Requisição inválida.' });
  }

  console.error(`Erro em ${req.method} ${req.baseUrl}${req.path}:`, err);
  res.status(500).json({ erro: 'Erro interno do servidor. Tente novamente.' });
}
