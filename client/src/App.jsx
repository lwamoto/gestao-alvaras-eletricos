import { useCallback, useEffect, useRef, useState } from 'react';
import Sidebar from './components/Sidebar.jsx';
import AlvaraForm from './components/AlvaraForm.jsx';
import PesquisarAlvara from './components/PesquisarAlvara.jsx';
import AlvaraDetalhePainel from './components/AlvaraDetalhePainel.jsx';
import Login from './components/Login.jsx';
import SolicitacaoImpressao from './components/SolicitacaoImpressao.jsx';
import UsuariosAdmin from './components/UsuariosAdmin.jsx';
import EmpreiteirasAdmin from './components/EmpreiteirasAdmin.jsx';
import Dashboard from './components/Dashboard.jsx';
import { createAlvara } from './api.js';
import { useAvisoAoSair } from './avisoAoSair.js';
import { FUNDOS_CADASTRO, indiceFundoAtual } from './fundoCadastro.js';
import { AuthProvider, identidade, useAuth } from './contexts/AuthContext.jsx';
import { ThemeProvider } from './contexts/ThemeContext.jsx';

// Componente raiz. Não usa React Router — a tela atual e o alvará aberto
// vivem na própria URL (?view=...&projeto=...), lidos/gravados à mão com
// URLSearchParams + history.pushState. Decide o que mostrar: spinner
// (carregando sessão) -> Login (sem sessão) -> impressão (?imprimir=, só
// COPEL) -> shell normal (Sidebar + tela atual + painel de detalhe).

const VIEWS_VALIDAS = ['dashboard', 'cadastrar', 'pesquisar', 'usuarios', 'empreiteiras'];

// Lê a tela atual, o alvará aberto e o modo impressão direto da URL (não tem
// React Router aqui) — é assim que dar F5 ou colar o link mantém você na
// mesma tela/alvará em vez de voltar pro início.
function lerEstadoUrl() {
  const params = new URLSearchParams(window.location.search);
  const view = params.get('view');
  return {
    view: VIEWS_VALIDAS.includes(view) ? view : 'cadastrar',
    projeto: params.get('projeto'),
    imprimir: params.get('imprimir'),
  };
}

// Lê do localStorage se a sidebar tava recolhida na última visita, pra não
// "piscar" aberta e recolher logo em seguida.
function lerSidebarRecolhida() {
  try {
    return localStorage.getItem('sca:sidebarRecolhida') === '1';
  } catch {
    return false;
  }
}

// Componente raiz de verdade — só empilha os dois Provider (tema e auth) por
// fora do AppShell, porque um Provider não consegue consumir o próprio
// contexto que ele mesmo declara.
export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <AppShell />
      </AuthProvider>
    </ThemeProvider>
  );
}

// Decide entre spinner (carregando sessão), Login (ninguém logado) e o sistema.
// Se a sessão cair com o sistema aberto, o login aparece por cima e a tela de
// baixo continua montada, com o que foi digitado, mas invisível e inerte (sem
// foco nem clique). A `key` garante que, se entrar outra pessoa, tudo da
// anterior é descartado.
function AppShell() {
  const { usuario, carregando, sessaoEncerrada } = useAuth();

  // Com o login por cima, teclas e cliques não chegam aos atalhos que as telas
  // registram no document (ex: Esc fecha o painel).
  useEffect(() => {
    if (!sessaoEncerrada) return;
    const barrar = (e) => e.stopPropagation();
    window.addEventListener('keydown', barrar, true);
    window.addEventListener('mousedown', barrar, true);
    return () => {
      window.removeEventListener('keydown', barrar, true);
      window.removeEventListener('mousedown', barrar, true);
    };
  }, [sessaoEncerrada]);

  if (carregando) {
    return (
      <div className="h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-copel-laranja border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!usuario) {
    return <Login />;
  }

  return (
    <>
      {/* React 18 não conhece `inert` como booleano: '' liga, undefined desliga. */}
      <div inert={sessaoEncerrada ? '' : undefined} className={sessaoEncerrada ? 'invisible' : undefined}>
        <Sistema key={identidade(usuario)} />
      </div>
      {sessaoEncerrada && (
        <div role="dialog" aria-modal="true" aria-label="Entrar novamente" className="fixed inset-0 z-[60] overflow-y-auto bg-copel-cinza">
          <Login />
        </div>
      )}
    </>
  );
}

// O "dono da casa" de verdade, com alguém logado. Decide o que aparece:
// impressão (?imprimir=, só COPEL) ou o shell normal (Sidebar + tela atual +
// painel de detalhe).
function Sistema() {
  const { usuario, sessaoEncerrada, logout } = useAuth();
  const [{ view, projetoAberto, imprimirProjeto }, setEstado] = useState(() => {
    const inicial = lerEstadoUrl();
    return { view: inicial.view, projetoAberto: inicial.projeto, imprimirProjeto: inicial.imprimir };
  });
  const [refreshKey, setRefreshKey] = useState(0);
  const [cadastroLote, setCadastroLote] = useState(false);
  const [sidebarRecolhida, setSidebarRecolhida] = useState(lerSidebarRecolhida);
  const [indiceFundo, setIndiceFundo] = useState(indiceFundoAtual);
  // true enquanto o painel de detalhe tá editando endereços em modo largo
  // (AlvaraDetalhePainel.jsx) — recolhe a sidebar sozinho pra abrir espaço,
  // sem mexer na preferência manual do usuário (sidebarRecolhida continua
  // guardando só o que ele escolheu no botão).
  const [enderecoModoLargo, setEnderecoModoLargo] = useState(false);
  // O painel avisa aqui quando tem edição não salva. O menu continua clicável
  // com o painel aberto, então trocar de tela ou sair precisa perguntar antes.
  const edicaoPendenteRef = useRef(false);
  const avisarEdicaoPendente = useCallback((pendente) => {
    edicaoPendenteRef.current = pendente;
  }, []);
  useAvisoAoSair(() => edicaoPendenteRef.current);
  const sidebarEfetivamenteRecolhida = sidebarRecolhida || enderecoModoLargo;

  // Reavalia a janela de 6h periodicamente — cobre o caso de a aba ficar
  // aberta atravessando a virada, sem precisar recarregar a página.
  useEffect(() => {
    const id = setInterval(() => setIndiceFundo(indiceFundoAtual()), 5 * 60 * 1000);
    return () => clearInterval(id);
  }, []);

  // Botões voltar/avançar do navegador. Com edição pendente pergunta antes, e
  // com o login por cima não sai da tela: nos dois casos devolve a URL atual.
  useEffect(() => {
    function aoNavegar() {
      if (sessaoEncerrada || !podeDescartarEdicao()) {
        const params = new URLSearchParams({ view });
        if (projetoAberto) params.set('projeto', projetoAberto);
        if (imprimirProjeto) params.set('imprimir', imprimirProjeto);
        window.history.pushState(null, '', `/?${params.toString()}`);
        return;
      }
      const atual = lerEstadoUrl();
      setEstado({ view: atual.view, projetoAberto: atual.projeto, imprimirProjeto: atual.imprimir });
    }
    window.addEventListener('popstate', aoNavegar);
    return () => window.removeEventListener('popstate', aoNavegar);
  }, [sessaoEncerrada, view, projetoAberto, imprimirProjeto]);

  function podeDescartarEdicao() {
    return !edicaoPendenteRef.current || window.confirm('Há alterações não salvas neste alvará. Deseja descartá-las?');
  }

  function handleLogout() {
    if (podeDescartarEdicao()) logout();
  }

  // Trocar de tela pelo menu: atualiza o estado (React redesenha) E a URL
  // (pushState, sem recarregar a página) juntos, sempre fechando qualquer
  // alvará aberto.
  function setView(novaView) {
    if (!podeDescartarEdicao()) return;
    setEstado((prev) => ({ ...prev, view: novaView, projetoAberto: null }));
    const params = new URLSearchParams(window.location.search);
    params.set('view', novaView);
    params.delete('projeto');
    window.history.pushState(null, '', `/?${params.toString()}`);
  }

  // Abrir o painel de detalhe de um alvará específico (clique numa linha da
  // tabela, ou vindo de uma notificação).
  const abrirDetalhe = useCallback((numeroProjeto) => {
    // Também troca `view` aqui (não só na URL) — necessário pra quem chama
    // isso estando em outra tela, como o sino de notificações no dashboard.
    setEstado((prev) => ({ ...prev, projetoAberto: numeroProjeto, view: 'pesquisar' }));
    const params = new URLSearchParams(window.location.search);
    params.set('projeto', numeroProjeto);
    params.set('view', 'pesquisar');
    window.history.pushState(null, '', `/?${params.toString()}`);
  }, []);

  // Fechar o painel de detalhe: limpa o alvará aberto e incrementa
  // refreshKey (prop que força PesquisarAlvara a recarregar a tabela — cobre
  // o caso de ter editado/excluído algo enquanto o painel tava aberto).
  const fecharDetalhe = useCallback(() => {
    setEstado((prev) => ({ ...prev, projetoAberto: null }));
    setRefreshKey((k) => k + 1);
    const params = new URLSearchParams(window.location.search);
    params.delete('projeto');
    window.history.pushState(null, '', `/?${params.toString()}`);
  }, []);

  // Quando o painel de detalhe edita e o número do projeto muda, atualiza
  // qual projeto tá "aberto" aqui também, senão o painel perderia a
  // referência de qual alvará ele tava mostrando.
  const renomearDetalhe = useCallback((novoNumero) => {
    setEstado((prev) => ({ ...prev, projetoAberto: novoNumero }));
  }, []);

  // Recolher/expandir a sidebar (botão de seta), lembrando a escolha no
  // localStorage pra próxima visita.
  function alternarSidebar() {
    setSidebarRecolhida((atual) => {
      const proximo = !atual;
      try {
        localStorage.setItem('sca:sidebarRecolhida', proximo ? '1' : '0');
      } catch {
        /* localStorage indisponível — só não persiste entre sessões */
      }
      return proximo;
    });
  }
  // Ponte entre o formulário e a API — AlvaraForm.jsx não chama api.js
  // direto, chama essa função via prop `onCreate`.
  // Fluxo: AlvaraForm.jsx (formulário) → handleCreate em App.jsx → createAlvara() em api.js → POST /api/alvaras.
  async function handleCreate(data) {
    await createAlvara(data);
  }

  // Impressão é exclusiva de usuário COPEL — empreiteira não pode gerar o
  // documento, nem digitando a URL direto (mesma regra já vale no botão).
  if (imprimirProjeto && usuario.tipo === 'COPEL') {
    return <SolicitacaoImpressao numeroProjeto={imprimirProjeto} />;
  }

  // Usuário EMPREITEIRA só enxerga a pesquisa (só leitura, escopada à própria
  // empreiteira no backend) — qualquer outra view cai pra pesquisar.
  const viewsPermitidas = usuario.tipo === 'EMPREITEIRA' ? ['dashboard', 'pesquisar'] : VIEWS_VALIDAS;
  const viewEfetiva = viewsPermitidas.includes(view) ? view : 'pesquisar';

  const ePesquisar = viewEfetiva === 'pesquisar';
  const eCadastrar = viewEfetiva === 'cadastrar';

  return (
    <div className={ePesquisar ? 'h-screen overflow-hidden flex flex-col bg-copel-cinza' : 'min-h-screen'}>
      {eCadastrar && (
        <div className="fixed inset-0 -z-10">
          <div
            className="absolute inset-0 bg-cover bg-center"
            style={{ backgroundImage: `url(${FUNDOS_CADASTRO[indiceFundo]})` }}
          />
          <div className="absolute inset-0 bg-white/75 dark:bg-[#16181c]/85" />
        </div>
      )}

      <Sidebar
        view={viewEfetiva}
        onNavigate={setView}
        collapsed={sidebarEfetivamenteRecolhida}
        onToggleCollapse={alternarSidebar}
        usuario={usuario}
        onLogout={handleLogout}
        onAbrirProjeto={abrirDetalhe}
      />
      <main
        className={`transition-[padding-left] duration-200 ${sidebarEfetivamenteRecolhida ? 'lg:pl-16' : 'lg:pl-64'} ${
          ePesquisar ? 'flex-1 min-h-0 flex flex-col' : ''
        }`}
      >
        {viewEfetiva === 'dashboard' && (
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
            <Dashboard usuario={usuario} />
          </div>
        )}
        {viewEfetiva === 'cadastrar' && (
          <div
            className={`mx-auto px-4 sm:px-6 lg:px-8 py-8 transition-[max-width] duration-200 ${
              cadastroLote ? 'max-w-7xl' : 'max-w-5xl'
            }`}
          >
            <AlvaraForm onCreate={handleCreate} onModoLoteChange={setCadastroLote} />
          </div>
        )}
        {viewEfetiva === 'pesquisar' && (
          <div className="flex-1 min-h-0 flex flex-col">
            <PesquisarAlvara onAbrirDetalhe={abrirDetalhe} refreshKey={refreshKey} />
          </div>
        )}
        {viewEfetiva === 'usuarios' && (
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
            <UsuariosAdmin usuarioLogado={usuario} />
          </div>
        )}
        {viewEfetiva === 'empreiteiras' && (
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
            <EmpreiteirasAdmin />
          </div>
        )}
      </main>

      <AlvaraDetalhePainel
        numeroProjeto={projetoAberto}
        onFechar={fecharDetalhe}
        onRenomeado={renomearDetalhe}
        onModoEnderecoChange={setEnderecoModoLargo}
        onEdicaoPendenteChange={avisarEdicaoPendente}
      />
    </div>
  );
}
