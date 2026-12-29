// Confere as variáveis de ambiente antes de o servidor subir. Devolve a lista
// de problemas (vazia = tudo certo), cada um dizendo como resolver.

export function problemasDeConfiguracao() {
  const problemas = [];
  const segredo = (process.env.JWT_SECRET || '').trim();

  if (!process.env.MONGODB_URI) {
    problemas.push(
      'MONGODB_URI não está definida. Copie server/.env.example para server/.env e preencha a string de conexão.'
    );
  }

  // O valor do .env.example vem entre < e >: é público, então qualquer pessoa
  // conseguiria forjar uma sessão com ele.
  if (!segredo || /^<.*>$/.test(segredo)) {
    problemas.push(
      [
        `JWT_SECRET ${segredo ? 'ainda está com o valor de exemplo' : 'não está definida'}. Gere um valor com:`,
        `    node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`,
        '  e coloque o resultado em server/.env, na linha JWT_SECRET=. Depois, inicie o servidor de novo.',
      ].join('\n')
    );
  }

  if (process.env.TRUST_PROXY && !/^\d+$/.test(process.env.TRUST_PROXY.trim())) {
    problemas.push(
      'TRUST_PROXY deve ser um número inteiro: a quantidade de proxies na frente da API (0 se não houver).'
    );
  }

  return problemas;
}

// Segredo curto funciona, mas pode ser descoberto por tentativa. Só avisa, para
// não derrubar uma instalação que já está em uso.
export function segredoCurto() {
  return (process.env.JWT_SECRET || '').trim().length < 32;
}

// Quantos proxies existem na frente da API. Com 0, o cabeçalho
// X-Forwarded-For é ignorado, porque qualquer cliente pode inventá-lo.
export function quantidadeDeProxies() {
  return Number(process.env.TRUST_PROXY || 0);
}
