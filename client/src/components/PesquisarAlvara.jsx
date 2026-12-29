import { useEffect, useRef, useState, useCallback } from 'react';
import { Search, Inbox, Calendar, ChevronLeft, ChevronRight, ChevronDown, SlidersHorizontal } from 'lucide-react';
import { listAlvaras, updateAlvara } from '../api.js';
import { TIPOS } from '../constants.js';
import { listEmpreiteiras } from '../empreiteirasApi.js';
import { corDoTipo, corDoNumero } from '../cores.js';
import { formatarDataSomente, paraInputDate } from '../datas.js';
import { useAuth } from '../contexts/AuthContext.jsx';

// Tela "Pesquisar Alvará". Tabela paginada com busca por número, filtros de
// tipo/situação/empreiteira e edição rápida da "Data marcada" direto na
// linha (só COPEL; EMPREITEIRA vê a data como texto e não tem o filtro de
// empreiteira, já que só recebe os próprios alvarás). Clicar numa linha abre o painel de detalhe (AlvaraDetalhePainel).
// Alvarás "Não necessário" só aparecem quando esse filtro é escolhido.

const LIMITE = 50;

const COR_TEXTO = {
  preto: 'text-copel-grafite',
  verde: 'text-green-700',
  vermelho: 'text-red-600',
  roxo: 'text-purple-600',
};

const SITUACAO_LABEL = {
  A_FAZER: 'A FAZER',
  ENVIADO: 'ENVIADO',
  RECEBIDO: 'RECEBIDO',
  NAO_NECESSARIO: 'NÃO NECESSÁRIO',
};

const SITUACAO_BADGE = {
  A_FAZER: 'bg-copel-cinza text-copel-grafite',
  ENVIADO: 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-400',
  RECEBIDO: 'bg-green-50 dark:bg-green-500/15 text-green-700 dark:text-green-400',
  NAO_NECESSARIO: 'bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-400',
};

const selectCls =
  'w-full px-2.5 py-1.5 border border-gray-200 dark:border-white/10 bg-white dark:bg-[#20232a] rounded text-sm text-copel-grafite focus:border-copel-laranja transition-colors';

const filtroLabelCls = 'block mb-1 text-[10px] font-semibold text-copel-cinza-medio uppercase tracking-wider';

const thCls = 'px-3 py-2 text-[10px] font-semibold text-copel-cinza-medio uppercase';

// Formata data pro padrão brasileiro "dd/mm/aaaa" (coluna "Criado em").
function formatarDataCurta(iso) {
  return new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
}

// Calcula quais números de página aparecem nos botões (ex: 1 ... 4 5 6 ... 10)
// — sempre mostra primeira, última, e as vizinhas da página atual, sem repetir.
function paginasVisiveis(paginaAtual, totalPaginas) {
  const paginas = new Set(
    [1, totalPaginas, paginaAtual - 1, paginaAtual, paginaAtual + 1].filter(
      (p) => p >= 1 && p <= totalPaginas
    )
  );
  return [...paginas].sort((a, b) => a - b);
}

// Campo "Data marcada" da linha. Guarda o que está sendo digitado e só salva
// ao sair do campo (ou com Enter): digitar o ano passa por datas incompletas,
// que não podem ir pro banco. Esc, campo incompleto ou erro voltam à data
// original.
function CampoDataMarcada({ original, onSalvar }) {
  const [valor, setValor] = useState(original);
  const canceladoRef = useRef(false);

  useEffect(() => {
    setValor(original);
  }, [original]);

  async function aoSair() {
    const cancelado = canceladoRef.current;
    canceladoRef.current = false;
    if (cancelado || !valor) {
      setValor(original);
      return;
    }
    if (valor === original) return;
    if (!(await onSalvar(valor))) setValor(original);
  }

  return (
    <input
      type="date"
      min="2000-01-01"
      max="2100-12-31"
      aria-label="Data marcada"
      value={valor}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => setValor(e.target.value)}
      onBlur={aoSair}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== 'Escape') return;
        canceladoRef.current = e.key === 'Escape';
        e.currentTarget.blur();
      }}
      className="border border-gray-300 dark:border-white/15 rounded px-1.5 py-1 text-xs font-medium text-copel-grafite focus:border-copel-laranja transition-colors"
    />
  );
}

export default function PesquisarAlvara({ onAbrirDetalhe, refreshKey }) {
  const { usuario, retomada } = useAuth();
  const eCopel = usuario?.tipo === 'COPEL';
  const [busca, setBusca] = useState('');
  const [buscaAtiva, setBuscaAtiva] = useState('');
  const [filtros, setFiltros] = useState({ tipo: '', empreiteira: '', situacao: '' });
  const [pagina, setPagina] = useState(1);
  const [resultados, setResultados] = useState([]);
  const [paginacao, setPaginacao] = useState({ total: 0, totalPaginas: 1, limite: LIMITE });
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const [empreiteiras, setEmpreiteiras] = useState([]);
  const filtrosRef = useRef(null);
  const pedidoRef = useRef(0);
  // Data digitada que não foi salva porque a sessão terminou: { id, novaData }.
  const dataPendenteRef = useRef(null);

  useEffect(() => {
    if (!eCopel) return;
    listEmpreiteiras().then(setEmpreiteiras).catch(() => setEmpreiteiras([]));
  }, [eCopel, retomada]);

  // Busca uma página de resultados no servidor com os filtros/busca/página
  // atuais. useCallback pra não recriar essa função a cada render (ela é
  // dependência do useEffect logo abaixo). Cada busca ganha um número: resposta
  // que chega depois de já existir uma busca mais nova é ignorada.
  const carregar = useCallback(async (params) => {
    const pedido = ++pedidoRef.current;
    setCarregando(true);
    setErro('');
    try {
      const resposta = await listAlvaras(params);
      if (pedido !== pedidoRef.current) return;
      // A página pedida deixou de existir (ex: excluíram o último item dela):
      // vai pra última que existe em vez de mostrar uma lista vazia.
      if (params.pagina > resposta.paginacao.totalPaginas) {
        setPagina(resposta.paginacao.totalPaginas);
        return;
      }
      setResultados(resposta.dados);
      setPaginacao(resposta.paginacao);
    } catch (err) {
      if (pedido === pedidoRef.current) setErro(err.message);
    } finally {
      if (pedido === pedidoRef.current) setCarregando(false);
    }
  }, []);

  // Debounce só o texto digitado — filtros e paginação respondem na hora.
  useEffect(() => {
    const timer = setTimeout(() => setBuscaAtiva(busca), 300);
    return () => clearTimeout(timer);
  }, [busca]);

  // Toda vez que a busca ou os filtros mudam, volta pra página 1 — senão
  // você podia ficar "preso" na página 5 de um resultado filtrado que só
  // tem 2 páginas.
  useEffect(() => {
    setPagina(1);
  }, [buscaAtiva, filtros]);

  // O useEffect central da tela: dispara `carregar` de novo toda vez que
  // busca, filtro, página ou refreshKey mudam (refreshKey vem do App.jsx,
  // incrementado quando fecha o painel de detalhe — força recarregar a
  // tabela caso algo tenha sido editado/excluído). Também quando a pessoa volta
  // a entrar depois de a sessão terminar.
  useEffect(() => {
    carregar({ ...filtros, busca: buscaAtiva, pagina, limite: LIMITE });
  }, [buscaAtiva, filtros, pagina, refreshKey, retomada, carregar]);

  // Ao voltar a entrar, envia de novo a data que tinha ficado sem salvar. Depois
  // recarrega: a busca acima pode ter lido a lista antes dessa gravação.
  useEffect(() => {
    const pendente = dataPendenteRef.current;
    dataPendenteRef.current = null;
    if (!pendente) return;
    handleChangeData(pendente.id, pendente.novaData).then((salvou) => {
      if (salvou) carregar({ ...filtros, busca: buscaAtiva, pagina, limite: LIMITE });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retomada]);

  // Dropdown de filtros: fecha sozinho ao clicar fora da caixa ou apertar Esc.
  useEffect(() => {
    if (!filtrosAbertos) return;
    function aoClicarFora(e) {
      if (filtrosRef.current && !filtrosRef.current.contains(e.target)) setFiltrosAbertos(false);
    }
    function aoTeclar(e) {
      if (e.key === 'Escape') setFiltrosAbertos(false);
    }
    document.addEventListener('mousedown', aoClicarFora);
    document.addEventListener('keydown', aoTeclar);
    return () => {
      document.removeEventListener('mousedown', aoClicarFora);
      document.removeEventListener('keydown', aoTeclar);
    };
  }, [filtrosAbertos]);

  // Edição rápida da "Data marcada" direto na linha da tabela (sem abrir o
  // painel de detalhe): salva no servidor e depois atualiza só aquela linha
  // no array `resultados`, sem recarregar a tabela inteira. Devolve se deu
  // certo, pro campo saber se volta à data original.
  async function handleChangeData(id, novaData) {
    setErro('');
    try {
      const atualizado = await updateAlvara(id, { dataMarcada: novaData });
      setResultados((atual) => atual.map((a) => (a._id === id ? atualizado : a)));
      return true;
    } catch (err) {
      if (err.status === 401) {
        dataPendenteRef.current = { id, novaData };
        return true;
      }
      setErro(err.message);
      return false;
    }
  }

  // Zera busca e todos os filtros de uma vez (botão "Limpar filtros").
  function limparFiltros() {
    setBusca('');
    setFiltros({ tipo: '', empreiteira: '', situacao: '' });
  }

  const qtdFiltrosAtivos = [filtros.tipo, filtros.empreiteira, filtros.situacao].filter(Boolean).length;
  const temFiltros = busca || qtdFiltrosAtivos > 0;
  const { total, totalPaginas } = paginacao;
  const inicio = total === 0 ? 0 : (pagina - 1) * LIMITE + 1;
  const fim = Math.min(pagina * LIMITE, total);

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="shrink-0 flex items-center gap-2.5 px-4 sm:px-6 py-3 border-b border-gray-200 dark:border-white/10 bg-white dark:bg-[#1a1c22]">
        <div className="relative flex-1 max-w-sm">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-copel-cinza-medio" />
          <input
            type="text"
            placeholder="Buscar por número do projeto..."
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 text-sm border border-gray-200 dark:border-white/10 rounded-md placeholder:text-copel-cinza-medio focus:border-copel-laranja transition-colors"
          />
        </div>

        <div className="relative shrink-0" ref={filtrosRef}>
          <button
            onClick={() => setFiltrosAbertos((v) => !v)}
            className="relative inline-flex items-center gap-1.5 px-3 py-1.5 text-sm border border-gray-200 dark:border-white/10 rounded-md text-copel-grafite hover:bg-copel-cinza active:scale-[0.98] transition-all cursor-pointer"
          >
            <SlidersHorizontal size={14} />
            Filtros
            <ChevronDown size={13} className={`text-copel-cinza-medio transition-transform duration-150 ${filtrosAbertos ? 'rotate-180' : ''}`} />
            {qtdFiltrosAtivos > 0 && (
              <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-copel-laranja ring-2 ring-white dark:ring-[#1a1c22]" />
            )}
          </button>

          {filtrosAbertos && (
            <div className="absolute right-0 mt-1.5 w-64 bg-white dark:bg-[#20232a] border border-gray-200 dark:border-white/10 rounded-md shadow-lg p-3 z-20 flex flex-col gap-3 origin-top-right animate-[pop-in_160ms_var(--ease-fluid)]">
              <div>
                <label className={filtroLabelCls}>Modelo</label>
                <select
                  value={filtros.tipo}
                  onChange={(e) => setFiltros({ ...filtros, tipo: e.target.value })}
                  className={selectCls}
                >
                  <option value="">Todos os modelos</option>
                  {TIPOS.map((t) => (
                    <option key={t.valor} value={t.valor}>{t.valor}</option>
                  ))}
                </select>
              </div>

              {eCopel && (
                <div>
                  <label className={filtroLabelCls}>Empreiteira</label>
                  <select
                    value={filtros.empreiteira}
                    onChange={(e) => setFiltros({ ...filtros, empreiteira: e.target.value })}
                    className={selectCls}
                  >
                    <option value="">Todas as empreiteiras</option>
                    {empreiteiras.map((emp) => (
                      <option key={emp._id} value={emp.nome}>{emp.nome}</option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className={filtroLabelCls}>Situação</label>
                <select
                  value={filtros.situacao}
                  onChange={(e) => setFiltros({ ...filtros, situacao: e.target.value })}
                  className={selectCls}
                >
                  <option value="">Todas as situações</option>
                  <option value="A_FAZER">A fazer</option>
                  <option value="ENVIADO">Enviado</option>
                  <option value="RECEBIDO">Recebido</option>
                  <option value="NAO_NECESSARIO">Não necessário</option>
                </select>
                {!filtros.situacao && (
                  <p className="mt-1 text-[10px] text-copel-cinza-medio">
                    Alvarás "Não necessário" só aparecem com esse filtro selecionado.
                  </p>
                )}
              </div>

              {qtdFiltrosAtivos > 0 && (
                <button
                  onClick={() => setFiltros({ tipo: '', empreiteira: '', situacao: '' })}
                  className="text-xs text-copel-laranja hover:underline self-start cursor-pointer"
                >
                  Limpar filtros
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {erro && (
        <div className="shrink-0 mx-4 sm:mx-6 mt-3 px-4 py-3 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-400 rounded text-sm">
          {erro}
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-y-auto">
        {!carregando && resultados.length === 0 ? (
          <div className="h-full flex items-center justify-center text-center p-14">
            <div>
              <Inbox size={36} className="mx-auto text-gray-300 dark:text-white/15 mb-3" />
              <p className="text-copel-cinza-medio text-sm">
                {temFiltros ? 'Nenhum alvará encontrado com esses filtros.' : 'Nenhum alvará cadastrado ainda.'}
              </p>
              {temFiltros && (
                <button
                  onClick={limparFiltros}
                  className="mt-3 text-sm text-copel-laranja hover:underline cursor-pointer"
                >
                  Limpar filtros
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10">
                <tr className="bg-copel-cinza border-b border-gray-200 dark:border-white/10">
                  <th className={`${thCls} text-left`}>Nº Projeto</th>
                  <th className={`${thCls} text-left`}>Tipo</th>
                  <th className={`${thCls} text-left`}>Situação</th>
                  <th className={`${thCls} text-left`}>Responsável</th>
                  <th className={`${thCls} text-left`}>Endereço</th>
                  <th className={`${thCls} text-center`}>Data marcada</th>
                  <th className={`${thCls} text-center`}>Criado em</th>
                </tr>
              </thead>
              <tbody>
                {carregando
                  ? Array.from({ length: 12 }).map((_, i) => (
                      <tr key={i} className="border-b border-gray-100 dark:border-white/5 last:border-0 animate-pulse">
                        {Array.from({ length: 7 }).map((__, j) => (
                          <td key={j} className="px-3 py-2.5">
                            <div className="h-3 bg-copel-cinza rounded" style={{ width: j === 0 ? '70%' : '85%' }} />
                          </td>
                        ))}
                      </tr>
                    ))
                  : resultados.map((a) => {
                      const corNumero = corDoNumero(a);
                      const corTipo = corDoTipo(a);
                      const primeiroEndereco = a.enderecos?.[0]?.localObra;
                      const enderecosExtras = (a.enderecos?.length || 0) - 1;

                      return (
                        <tr
                          key={a._id}
                          onClick={() => onAbrirDetalhe(a.numeroProjeto)}
                          className={`border-b border-gray-100 dark:border-white/5 last:border-0 cursor-pointer transition-colors ${
                            a.situacao === 'NAO_NECESSARIO'
                              ? 'bg-teal-50/60 dark:bg-teal-500/10 hover:bg-teal-50 dark:hover:bg-teal-500/15'
                              : 'hover:bg-copel-cinza'
                          }`}
                        >
                          <td className="px-3 py-2.5">
                            <span className={`text-sm font-semibold ${COR_TEXTO[corNumero]}`}>
                              {a.numeroProjeto}
                            </span>
                          </td>
                          <td className="px-3 py-2.5">
                            <span className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium rounded ${
                              corTipo === 'vermelho' ? 'bg-red-50 dark:bg-red-500/15 text-red-700 dark:text-red-400' :
                              corTipo === 'roxo' ? 'bg-purple-50 dark:bg-purple-500/15 text-purple-700 dark:text-purple-400' :
                              'bg-copel-cinza text-copel-grafite'
                            }`}>
                              {a.tipo}
                            </span>
                            {a.empreiteira && (
                              <span className="ml-1.5 text-xs text-copel-cinza-medio">{a.empreiteira}</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            <span className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium rounded ${SITUACAO_BADGE[a.situacao]}`}>
                              {SITUACAO_LABEL[a.situacao]}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-xs text-copel-grafite whitespace-nowrap">
                            {a.responsavel || '—'}
                          </td>
                          <td className="px-3 py-2.5 text-xs text-copel-grafite max-w-[220px] truncate">
                            {primeiroEndereco || '—'}
                            {enderecosExtras > 0 && (
                              <span className="ml-1.5 text-[11px] text-copel-cinza-medio">+{enderecosExtras}</span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-center">
                            <div className="inline-flex items-center gap-1.5">
                              <Calendar size={13} className="text-copel-cinza-medio" />
                              {eCopel ? (
                                <CampoDataMarcada
                                  original={paraInputDate(a.dataMarcada || a.createdAt)}
                                  onSalvar={(data) => handleChangeData(a._id, data)}
                                />
                              ) : (
                                <span className="text-xs font-medium text-copel-grafite">
                                  {formatarDataSomente(a.dataMarcada || a.createdAt)}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-xs text-copel-cinza-medio text-center whitespace-nowrap">
                            {formatarDataCurta(a.createdAt)}
                          </td>
                        </tr>
                      );
                    })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {!carregando && resultados.length > 0 && (
        <div className="shrink-0 flex items-center justify-between flex-wrap gap-3 px-4 sm:px-6 py-3 border-t border-gray-200 dark:border-white/10 bg-white dark:bg-[#1a1c22]">
          <p className="text-xs text-copel-cinza-medio">
            Mostrando {inicio}–{fim} de {total} alvará{total !== 1 ? 's' : ''}
          </p>

          {totalPaginas > 1 && (
            <div className="flex items-center gap-1">
              <button
                onClick={() => setPagina((p) => Math.max(1, p - 1))}
                disabled={pagina === 1}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-copel-grafite border border-gray-300 dark:border-white/15 rounded hover:bg-copel-cinza disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <ChevronLeft size={14} />
                Anterior
              </button>

              {paginasVisiveis(pagina, totalPaginas).map((p, idx, arr) => (
                <span key={p} className="flex items-center">
                  {idx > 0 && p - arr[idx - 1] > 1 && (
                    <span className="px-1.5 text-xs text-gray-300 dark:text-white/15">…</span>
                  )}
                  <button
                    onClick={() => setPagina(p)}
                    className={`min-w-[28px] px-2 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                      p === pagina
                        ? 'bg-copel-laranja/10 text-copel-laranja border border-copel-laranja/30'
                        : 'text-copel-grafite border border-transparent hover:bg-copel-cinza'
                    }`}
                  >
                    {p}
                  </button>
                </span>
              ))}

              <button
                onClick={() => setPagina((p) => Math.min(totalPaginas, p + 1))}
                disabled={pagina === totalPaginas}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-copel-grafite border border-gray-300 dark:border-white/15 rounded hover:bg-copel-cinza disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                Próxima
                <ChevronRight size={14} />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
