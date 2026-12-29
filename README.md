# Sistema de Controle de Alvará (SCA)

Aplicação web para controlar os alvarás de obras em redes elétricas da COPEL Distribuição. Reúne em um só lugar o cadastro dos projetos, a situação de cada alvará junto à prefeitura, a tabela de endereços da obra e a impressão da Solicitação e da Planilha de Alvará. As empreiteiras têm acesso próprio, restrito às suas obras.

Projeto de TCC do curso técnico em Desenvolvimento de Sistemas do SENAI.

> **Dados fictícios.** Nomes, contatos, alvarás e empreiteiras deste repositório são exemplos. Não inclua dados reais em commits.

> **Somente visualização.** Fique à vontade para olhar o código, mas não é permitido copiar, modificar, executar ou distribuir este código sem autorização por escrito do autor. Veja a [licença](LICENSE).

**Conteúdo:** [Funcionalidades](#funcionalidades) · [Tecnologias](#tecnologias) · [Como rodar](#como-rodar) · [Configuração](#configuração) · [Arquitetura](#arquitetura) · [Regras de negócio](#regras-de-negócio) · [API](#api) · [Limitações](#limitações-conhecidas) · [Licença](#licença)

## Funcionalidades

| Recurso | COPEL | EMPREITEIRA |
|---|---|---|
| Dashboard | Todos os alvarás, com gráfico por empreiteira | Somente os seus |
| Pesquisa com filtros e paginação | Todos os alvarás | Somente os seus |
| Detalhe do alvará | Consulta, edição e exclusão | Somente leitura |
| Cadastro individual ou em lote (2 a 10) | Sim | Não |
| Impressão de Solicitação, ART e Planilha | Sim | Não |
| Gestão de usuários e empreiteiras | Sim | Não |
| Avisos de alvará recebido | Decide se envia | Recebe no sino do menu |

"Os seus" são os alvarás do tipo PARTICULAR vinculados à empreiteira do usuário. O servidor aplica essa restrição em todas as consultas de alvará.

- **Endereços:** podem ser divididos em folhas (FL01, FL02...), com prévia da planilha e totais de postes e cabos calculados durante a edição.
- **Impressão:** cada documento é impresso separadamente pelo navegador. A Solicitação sai em duas vias e a Planilha, em A4 paisagem. A ART é apenas um modelo fictício, sem valor legal.
- **Edição simultânea:** se outra pessoa salvar o mesmo alvará antes, o sistema avisa e não sobrescreve o trabalho dela.
- **Interface:** tema claro e escuro; a tela e o alvará aberto ficam na URL, o que permite recarregar a página ou compartilhar o link.

| Dashboard | Pesquisa |
|---|---|
| ![Dashboard com totais e gráficos](docs/telas/dashboard.png) | ![Lista de alvarás com filtros](docs/telas/pesquisa.png) |
| **Detalhe do alvará** | **Acesso da empreiteira** |
| ![Painel de detalhe na aba de endereços](docs/telas/detalhe.png) | ![Lista restrita aos alvarás da empreiteira](docs/telas/empreiteira.png) |

Documentos impressos: [Solicitação](docs/telas/impressao-solicitacao.png) e [Planilha](docs/telas/impressao-planilha.png).

## Tecnologias

| Camada | Principais dependências |
|---|---|
| Front-end | React 18, Vite 7, Tailwind CSS 4, Recharts 3 |
| Back-end | Node.js, Express 4, Mongoose 9 |
| Banco de dados | MongoDB |
| Autenticação | JWT em cookie `httpOnly`, senhas com bcrypt |

O projeto usa JavaScript com módulos ES, sem TypeScript.

## Como rodar

Instruções para o autor e para quem tiver autorização de uso.

### Pré-requisitos

- **Node.js com npm.** Recomendação: versão 24.12 ou superior. O Vite 7 exige pelo menos a 20.19 ou a 22.12.
- **Um banco MongoDB**, local ou no [MongoDB Atlas](https://www.mongodb.com/cloud/atlas/register). No Atlas, crie um cluster e um usuário de banco, libere seu IP em *Network Access* e copie a string de conexão.

Os comandos abaixo funcionam no PowerShell e em terminais Linux/macOS. Comece na raiz do projeto.

> No Windows, se o PowerShell bloquear a execução de scripts, use `npm.cmd` no lugar de `npm`.

### 1. Back-end

```bash
cd server
npm install
```

Gere um valor para `JWT_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Crie o arquivo `server/.env` com as duas variáveis obrigatórias (veja [Configuração](#configuração)):

```text
MONGODB_URI=mongodb://127.0.0.1:27017/alvaras
JWT_SECRET=valor-gerado-acima
```

Inicie o servidor:

```bash
npm run dev
```

O terminal deve mostrar `Conectado ao MongoDB` e `Servidor rodando em http://localhost:4000`. Deixe-o aberto.

### 2. Primeiro usuário

Não há autocadastro. Em um segundo terminal, a partir da raiz, crie um usuário COPEL, trocando os valores do exemplo:

```bash
cd server
node scripts/criarUsuario.js "Nome Completo" usuario@example.com C000000 SUA_SENHA
```

Os argumentos são nome, e-mail, chave de acesso e senha, que deve ter pelo menos 6 caracteres. Use `-` no lugar do e-mail ou da chave que não existir. O login aceita qualquer um dos dois.

### 3. Dados de demonstração (opcional)

Ainda em `server/`, e somente em um banco de testes:

```bash
node scripts/importarAlvarasDemo.js
```

O script exige um usuário COPEL e cria 3 empreiteiras e 8 alvarás PARTICULAR. Pode ser executado de novo: os registros existentes são mantidos.

Se o banco já tiver outros alvarás ou empreiteiras, o script para sem gravar nada. Para usar mesmo assim um banco de testes, confirme o nome dele com `--banco=nome_do_banco`.

### 4. Front-end

No segundo terminal, ainda em `server/`:

```bash
cd ../client
npm install
npm run dev
```

Acesse `http://localhost:5173` e entre com o usuário criado.

Para testar o acesso de empreiteira, crie o usuário pela tela **Usuários**. A empreiteira precisa existir e estar ativa; cadastre-a em **Empreiteiras** ou use uma das criadas pela demonstração.

### Scripts disponíveis

| Pasta | Comando | Uso |
|---|---|---|
| `server/` | `npm run dev` | API com reinício automático |
| `server/` | `npm start` | API sem reinício automático |
| `server/` | `node scripts/religarEmpreiteira.js` | Lista registros ligados a empreiteiras sem cadastro. Só altera com `--de="NOME ANTIGO" --para="NOME CADASTRADO"`; copie o banco antes |
| `client/` | `npm run dev` | Servidor de desenvolvimento |
| `client/` | `npm run build` | Gera os arquivos estáticos em `client/dist` |
| `client/` | `npm run preview` | Serve localmente os arquivos gerados pelo build |

## Configuração

As variáveis ficam em `server/.env`. Nunca inclua esse arquivo em commits. O front-end não usa variáveis de ambiente.

| Variável | Obrigatória | Padrão | Descrição |
|---|---|---|---|
| `MONGODB_URI` | Sim | - | String de conexão. Mantenha o nome do banco no endereço (`/alvaras` no exemplo) |
| `JWT_SECRET` | Sim | - | Segredo que assina as sessões. Use um valor aleatório e não o versione. O servidor não inicia com o valor de exemplo |
| `PORT` | Não | `4000` | Porta da API. Se mudar, ajuste também o proxy em [`client/vite.config.js`](client/vite.config.js) |
| `CLIENT_ORIGIN` | Não | `http://localhost:5173` | Origem do front-end aceita pelo CORS |
| `NODE_ENV` | Não | - | Com `production`, o cookie de sessão só é enviado por HTTPS. O mesmo vale se `CLIENT_ORIGIN` começar com `https://` |
| `TRUST_PROXY` | Não | `0` | Quantidade de proxies na frente da API. Ajuste ao publicar: o limite de tentativas de login depende do IP correto |

## Arquitetura

Em desenvolvimento, o Vite encaminha as chamadas de `/api` para o Express, que acessa o MongoDB pelo Mongoose.

```text
client/
  src/
    components/        telas, painel de detalhe e documentos de impressão
    contexts/          sessão e tema
    api.js, *Api.js    chamadas à API
    http.js            requisições, erros e fim de sessão
    edicaoAlvara.js    define o que mudou e deve ser enviado ao salvar
    planilha.js        cálculo de largura, área e totais
    App.jsx            navegação e layout
server/
  scripts/             criação de usuário, demonstração e manutenção
  src/
    middleware/        autenticação, permissão por perfil e tratamento de erros
    models/            esquemas do Mongoose
    routes/            rotas da API e regras de negócio
    utils/             sessão, limite de login, vínculos e validações
    config.js          verificação das variáveis de ambiente
    index.js           ponto de entrada
docs/telas/            imagens deste README
```

Decisões que ajudam a ler o código:

- **Sessão:** o token dura 7 dias, e o usuário é relido do banco a cada requisição. Exclusão, mudança de perfil e desativação da empreiteira valem na requisição seguinte. Trocar a senha encerra as sessões abertas em outros dispositivos.
- **Login:** após 10 erros na mesma conta ou 100 no mesmo IP, novas tentativas daquele IP são recusadas por até 15 minutos.
- **Concorrência:** cada alvará tem um número de versão. O painel envia só os campos alterados e a versão lida; se ela estiver desatualizada, a API responde 409.
- **Endereços:** ficam embutidos no documento do alvará, porque são sempre lidos e gravados com ele.
- **Auditoria:** fica em coleção própria e permanece após a exclusão do alvará.
- **Navegação:** usa parâmetros da URL e a API de histórico do navegador, sem biblioteca de rotas.

## Regras de negócio

**Tipos de alvará.** `CONSUMIDOR`, `PARTICULAR` e `POO`. Apenas PARTICULAR tem empreiteira, obrigatória, e protocolo, opcional. O número do projeto é único. Tipo e empreiteira não mudam depois do cadastro.

**Situações.** `A_FAZER`, `ENVIADO`, `RECEBIDO` e `NAO_NECESSARIO`. O fluxo usual é A fazer, Enviado, Recebido, mas o sistema não impõe essa ordem. Os alvarás "Não necessário" só aparecem na pesquisa quando esse filtro é selecionado.

**Notificação.** Quando um alvará com empreiteira passa de Enviado para Recebido, a tela pergunta se ela deve ser notificada. Nada é enviado sem essa confirmação, e o aviso aparece somente dentro do sistema.

**Cálculo da planilha.** Largura e área dependem da natureza do serviço:

| Natureza | Serviço | Largura (m) | Área (m²) |
|---|---|---|---|
| 5 | Postes | 1,0 | 1,0 por endereço, qualquer que seja a quantidade |
| 9 | Lançamento de cabos aéreos | 0,1 | Extensão × 0,1 |
| 290 | Troca de cabos aéreos | 0,1 | Extensão × 0,1 |
| Z | Cabos de rede subterrânea | 0,1 | Extensão × 0,1 |

A área dos cabos é arredondada para o múltiplo de 0,05 mais próximo. O cálculo é feito no front-end; a API apenas armazena os valores.

**Auditoria.** Criação, edição e exclusão de alvarás são registradas com autor e data. A consulta existe somente na API; a interface mostra apenas quem incluiu o alvará e a última alteração.

## API

Todas as rotas usam JSON e, exceto login e logout, exigem o cookie de sessão. Os erros seguem o formato `{ "erro": "mensagem", "codigo": "..." }`; o código só aparece quando a tela precisa distinguir o caso, como em `VERSAO_DESATUALIZADA`.

| Recurso | Operações | Acesso |
|---|---|---|
| `/api/auth` | `POST /login`, `POST /logout`, `GET /me` | Login e logout públicos |
| `/api/alvaras` | `GET /`, `GET /estatisticas`, `GET /projeto/:numeroProjeto` | Ambos, conforme o perfil |
| `/api/alvaras` | `POST /`, `PATCH /:id`, `DELETE /:id`, `GET /:id/historico` | COPEL |
| `/api/usuarios` | `GET /`, `POST /`, `PATCH /:id`, `DELETE /:id` | COPEL |
| `/api/empreiteiras` | `GET /` | Ambos |
| `/api/empreiteiras` | `POST /`, `PATCH /:id`, `DELETE /:id` | COPEL |
| `/api/notificacoes` | `GET /`, `GET /nao-lidas`, `PATCH /:id/marcar-lida`, `PATCH /marcar-todas-lidas` | Avisos da própria empreiteira |

A listagem de alvarás aceita `tipo`, `situacao`, `empreiteira`, `busca` (número do projeto), `pagina` e `limite` (padrão 50, máximo 200).

## Limitações conhecidas

- O repositório não inclui testes automatizados, lint nem integração contínua.
- Não há recuperação de senha pelo usuário: um usuário COPEL precisa definir outra.
- Sair encerra a sessão somente no navegador em uso.
- O limite de tentativas de login fica na memória do servidor: reiniciar zera a contagem, e várias instâncias não a compartilham.
- O vínculo com a empreiteira é feito pelo nome. Renomear atualiza os registros ligados a ela, mas sem transação: se o servidor cair no meio, a próxima partida conclui a troca ou avisa sobre os registros que ficaram sem empresa.
- Os dados da concessionária e do destinatário, a lei municipal e o prazo de execução impressos estão fixos em [`SolicitacaoImpressao.jsx`](client/src/components/SolicitacaoImpressao.jsx).
- Não há configuração de implantação. O Express não serve o front-end: em produção, é preciso publicar `client/dist` e encaminhar `/api` para o servidor.

## Licença

Todos os direitos reservados. O código está público apenas para consulta: copiar, modificar, executar ou distribuir exige autorização prévia e por escrito do autor. Os termos completos estão em [LICENSE](LICENSE).
