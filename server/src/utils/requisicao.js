// Peças pequenas usadas por todas as rotas: captura de erro assíncrono,
// erro com status HTTP e checagens do que chega do cliente.

// O Express 4 não captura rejeição de função async: sem isto, qualquer falha
// dentro da rota derruba o processo. Encaminha o erro para o middleware final
// (middleware/erros.js).
export function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

// Erro causado pelo pedido do cliente. A mensagem é escrita por nós, então
// pode ir para a resposta. `codigo` ajuda o front a distinguir casos que têm o
// mesmo status.
export class ErroRequisicao extends Error {
  constructor(status, mensagem, codigo) {
    super(mensagem);
    this.name = 'ErroRequisicao';
    this.status = status;
    this.codigo = codigo;
  }
}

// Para usar com router.param('id', validarId). Também passa o id para
// minúsculas, para que comparações de texto (ex: "é o próprio usuário?")
// funcionem.
export function validarId(req, res, next, id) {
  if (!/^[0-9a-f]{24}$/i.test(id)) {
    return res.status(400).json({ erro: 'Identificador inválido.' });
  }
  req.params.id = id.toLowerCase();
  next();
}

// Garante que os campos, quando enviados, são texto (null é aceito e significa
// "vazio"). Impede que objetos como {"$ne": ""} cheguem às consultas. Também
// recusa o caractere nulo, que o MongoDB não aceita em uma busca.
export function exigirTextos(dados, campos) {
  for (const campo of campos) {
    const valor = dados[campo];
    if (valor === undefined || valor === null) continue;
    if (typeof valor !== 'string' || valor.includes('\0')) {
      throw new ErroRequisicao(400, `Valor inválido no campo "${campo}".`);
    }
  }
}

// Escapa os caracteres especiais de regex, para a busca tratar o que foi
// digitado como texto comum.
export function escaparRegex(texto) {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
