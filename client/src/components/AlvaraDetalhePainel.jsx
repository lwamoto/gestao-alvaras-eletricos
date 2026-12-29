import { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Trash2,
  Plus,
  LayoutTemplate,
  Activity,
  MapPin,
  Check,
  AlertCircle,
  Printer,
  Bell,
  ChevronDown,
  ChevronUp,
  Info,
} from 'lucide-react';
import { getAlvaraPorProjeto, updateAlvara, deleteAlvara } from '../api.js';
import { corDoTipo, corDoNumero } from '../cores.js';
import { NATUREZAS_SERVICOS } from '../constants.js';
import {
  formatarNumeroPlanilha,
  calcularLarguraArea,
  lerNumero,
  numeroParaCampo,
  totaisPorNatureza,
  totaisDoAlvara,
} from '../planilha.js';
import { labelFolha, numeroDaFolha } from '../folhas.js';
import { formToState, montarAlteracoes, novoEnderecoVazio, quantidadeInvalida } from '../edicaoAlvara.js';
import { formatarDataSomente } from '../datas.js';
import { formatarProtocolo } from '../protocolo.js';
import { useAuth } from '../contexts/AuthContext.jsx';

// Painel lateral que abre ao clicar num alvará (na Pesquisa). Tem 3 abas:
// Projeto (dados gerais + histórico), Status (situação, responsável,
// protocolo, número do alvará, data de recebimento) e Endereço (planilha
// técnica, com largura/área calculadas automaticamente). Usuário EMPREITEIRA
// só visualiza; só COPEL pode clicar em "Alterar".

const SITUACOES = ['A_FAZER', 'ENVIADO', 'RECEBIDO', 'NAO_NECESSARIO'];

const SITUACAO_BADGE = {
  A_FAZER: 'bg-copel-cinza text-copel-grafite',
  ENVIADO: 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-400',
  RECEBIDO: 'bg-green-50 dark:bg-green-500/15 text-green-700 dark:text-green-400',
  NAO_NECESSARIO: 'bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-400',
};

const SITUACAO_LABEL = {
  A_FAZER: 'A FAZER',
  ENVIADO: 'ENVIADO',
  RECEBIDO: 'RECEBIDO',
  NAO_NECESSARIO: 'NÃO NECESSÁRIO',
};

const COR_TEXTO = {
  preto: 'text-copel-grafite',
  verde: 'text-green-700',
  vermelho: 'text-red-600',
  roxo: 'text-purple-600',
};

const inputCls =
  'px-3 py-2 border border-gray-300 dark:border-white/15 bg-white dark:bg-[#20232a] rounded text-sm text-copel-grafite placeholder:text-copel-cinza-medio focus:border-copel-laranja transition-colors';

const inputNumCls =
  'px-3 py-2 border border-gray-300 dark:border-white/15 bg-white dark:bg-[#20232a] rounded text-sm text-copel-grafite placeholder:text-copel-cinza-medio focus:border-copel-laranja transition-colors w-full';

// Versões compactas dos inputs acima, pra caber dentro de célula de tabela
// (editor de endereços em formato planilha) sem ficar gigante. Sem largura
// fixa aqui de propósito — cada uso abaixo define a sua própria (w-56, w-14,
// etc); duas classes de largura juntas (essa + a w-XX de cada input) brigam
// pela mesma propriedade CSS e quem "ganha" não é quem vem depois no JSX, é
// quem o Tailwind colocou depois no stylesheet gerado — imprevisível.
const inputCelulaCls =
  'px-2 py-1.5 border border-gray-300 dark:border-white/15 bg-white dark:bg-[#20232a] rounded text-xs text-copel-grafite placeholder:text-copel-cinza-medio focus:border-copel-laranja transition-colors';
// Mesma cara do input de célula, mas <textarea> em vez de <input> — nome de
// rua comprido quebra em 2-3 linhas sozinho em vez de estourar a coluna ou
// cortar o texto (resize-none: usuário não estica manualmente, a caixa já
// vem com o tamanho certo via `rows`).
const textareaCelulaCls =
  'px-2 py-1.5 border border-gray-300 dark:border-white/15 bg-white dark:bg-[#20232a] rounded text-xs text-copel-grafite placeholder:text-copel-cinza-medio focus:border-copel-laranja transition-colors resize-none leading-snug';
const thCelulaCls = 'px-2 py-1.5 text-[10px] font-semibold text-copel-cinza-medio uppercase whitespace-nowrap';
// Estilo pra valor que o sistema calcula sozinho (largura/área/folha/
// totais) — azul avisa "isso aqui você não digita, é automático".
const valorAutomaticoCls = 'text-blue-600 dark:text-blue-400';

const LARGURA_MIN = 420;
const LARGURA_MAX = 1100;
const LARGURA_PADRAO = 640;

// Lê do localStorage a largura que o usuário deixou o painel da última vez
// (arrastando a borda), com limites mín/máx — se não tiver nada salvo, usa
// a largura padrão.
function larguraInicial() {
  try {
    const salva = parseInt(localStorage.getItem('sca:painelLargura'), 10);
    if (Number.isFinite(salva)) return Math.min(LARGURA_MAX, Math.max(LARGURA_MIN, salva));
  } catch {
    /* localStorage indisponível — usa o padrão */
  }
  return LARGURA_PADRAO;
}

// Formata data+hora completa no padrão brasileiro (ex: "Criado em", "Última
// alteração").
function formatarData(iso) {
  return new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
}

// `numeroProjeto` null/vazio = painel fechado. `onFechar`/`onRenomeado` são
// as pontes de volta pro App.jsx (avisar quando o painel fecha ou quando o
// número do projeto foi editado, pra manter a URL sincronizada).
// `onEdicaoPendenteChange` avisa se há alteração não salva, pra ele perguntar
// antes de trocar de tela. `onModoEnderecoChange` avisa quando entra/sai do modo
// largo de edição de endereço, pra ele recolher a Sidebar automaticamente e
// devolver mais espaço de tela.
export default function AlvaraDetalhePainel({ numeroProjeto, onFechar, onRenomeado, onModoEnderecoChange, onEdicaoPendenteChange }) {
  const { usuario, retomada } = useAuth();
  const podeEditar = usuario?.tipo !== 'EMPREITEIRA';
  const [numeroProjetoExibido, setNumeroProjetoExibido] = useState(numeroProjeto);
  const [painelMontado, setPainelMontado] = useState(!!numeroProjeto);
  const [painelEntrou, setPainelEntrou] = useState(false);
  const [abrirToken, setAbrirToken] = useState(0);
  const [largura, setLargura] = useState(larguraInicial);
  const arrastandoRef = useRef(null);
  // Guarda a largura de antes de entrar no modo largo (edição de endereço em
  // tela cheia), pra devolver exatamente esse valor ao sair — não confundir
  // com a largura "lembrada" no localStorage, que só muda com arraste manual.
  const larguraAnteriorRef = useRef(null);

  const [alvara, setAlvara] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [abaAtiva, setAbaAtiva] = useState('projeto');
  const [editando, setEditando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  // Trava contra clique duplo: vale na hora, sem esperar o React redesenhar o
  // botão desabilitado.
  const gravandoRef = useRef(false);
  // Texto do campo de quantidade ao receber o foco (ver formatarQtdExtensaoAoSair).
  const qtdAoEntrarRef = useRef(null);
  const [sucesso, setSucesso] = useState(false);
  const [form, setForm] = useState(null);
  // true quando o último salvar foi recusado porque outra pessoa alterou o
  // alvará antes (mostra o botão de recarregar junto do erro).
  const [conflito, setConflito] = useState(false);
  // Sobe a cada busca de alvará. Uma resposta que chega depois de outra
  // abertura compara o número e é ignorada.
  const aberturaRef = useRef(0);
  // Qual "aba de folha" tá selecionada dentro da aba Endereço: um número
  // (1, 2, 3...) edita os endereços daquela folha, a string 'planilha' troca
  // pra prévia somente-leitura de tudo junto (ver PreviaPlanilha).
  const [abaFolha, setAbaFolha] = useState(1);
  // Minimizar/expandir o checklist de Natureza — libera espaço vertical
  // quando não precisa dele na tela o tempo todo.
  const [naturezaColapsada, setNaturezaColapsada] = useState(false);
  // null | 'excluir' | 'notificar' | 'excluir-folha' | 'descartar' — só um
  // desses modais por vez, então compartilham a mesma máquina de
  // entrada/saída (modalMounted/Entered).
  const [modalTipo, setModalTipo] = useState(null);
  const [modalMounted, setModalMounted] = useState(false);
  const [modalEntered, setModalEntered] = useState(false);

  // O que a pessoa mudou e ainda não salvou ({} = nada).
  const alteracoes = useMemo(
    () => (editando && form && alvara ? montarAlteracoes(form, alvara) : {}),
    [editando, form, alvara]
  );
  const temAlteracoes = Object.keys(alteracoes).length > 0;

  useEffect(() => {
    onEdicaoPendenteChange?.(temAlteracoes);
  }, [temAlteracoes, onEdicaoPendenteChange]);

  // Fechar pelo X, Esc ou clique fora: com alteração não salva, pergunta antes.
  function tentarFechar() {
    if (salvando) return;
    if (temAlteracoes) setModalTipo('descartar');
    else onFechar();
  }

  function confirmarDescarte() {
    setModalTipo(null);
    setEditando(false);
    onFechar();
  }

  // Controla a animação de abrir/fechar o painel. Mantém o painel montado
  // durante a saída (a prop já pode ter virado null) para a transição de
  // slide tocar até o fim, igual ao drawer mobile e ao modal.
  useEffect(() => {
    if (numeroProjeto) {
      // Reseta aba/edição aqui (não no efeito de busca): reabrir o MESMO projeto
      // não muda `numeroProjetoExibido`, então o efeito de busca abaixo não
      // dispararia de novo — isso é o que de fato marca "uma abertura aconteceu".
      setAbaAtiva('projeto');
      setAbaFolha(1);
      setModalTipo(null);
      setEditando(false);
      setNumeroProjetoExibido(numeroProjeto);
      setAbrirToken((t) => t + 1);
      setPainelMontado(true);
      const raf = requestAnimationFrame(() => setPainelEntrou(true));
      return () => cancelAnimationFrame(raf);
    }
    // Também ao fechar por fora (menu, botão voltar): senão a sidebar ficaria
    // recolhida pelo modo largo.
    setEditando(false);
    setModalTipo(null);
    aberturaRef.current++; // resposta que chegar depois de fechar não vale mais
    setPainelEntrou(false);
    const timer = setTimeout(() => setPainelMontado(false), 220);
    return () => clearTimeout(timer);
  }, [numeroProjeto]);

  // Tecla Esc fecha o painel (só quando nenhum modal tá aberto por cima). Sem
  // lista de dependências: tentarFechar precisa enxergar a edição atual.
  useEffect(() => {
    if (!numeroProjeto) return;
    function aoTeclar(e) {
      // O modal de exclusão tem seu próprio listener de Esc — se ele estiver
      // aberto, o Esc fecha só ele (camada de cima primeiro), não o painel junto.
      if (e.key === 'Escape' && !modalTipo) tentarFechar();
    }
    document.addEventListener('keydown', aoTeclar);
    return () => document.removeEventListener('keydown', aoTeclar);
  });

  // Busca os dados do alvará no servidor toda vez que muda qual projeto tá
  // exibido (ou o mesmo projeto é reaberto, via abrirToken). Limpa o anterior
  // antes: se o novo não carregar, não pode sobrar o antigo na tela com o botão
  // Excluir funcionando.
  useEffect(() => {
    if (!numeroProjetoExibido) return;
    const abertura = ++aberturaRef.current;
    setCarregando(true);
    setErro('');
    setConflito(false);
    setAlvara(null);
    setForm(null);
    (async () => {
      try {
        const dados = await getAlvaraPorProjeto(numeroProjetoExibido);
        if (abertura !== aberturaRef.current) return;
        if (!dados) {
          setErro('Alvará não encontrado. O número do projeto pode ter sido alterado por outra pessoa, ou o alvará foi excluído. Pesquise de novo.');
        } else {
          setAlvara(dados);
          setForm(formToState(dados));
        }
      } catch (err) {
        if (abertura === aberturaRef.current) setErro(err.message);
      } finally {
        if (abertura === aberturaRef.current) setCarregando(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [numeroProjetoExibido, abrirToken]);

  // A pessoa voltou a entrar depois de a sessão terminar: se o alvará não tinha
  // carregado, busca de novo. Se já estava na tela, não mexe na edição.
  useEffect(() => {
    if (retomada > 0 && numeroProjeto && !alvara) setAbrirToken((t) => t + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retomada]);

  // Controla a animação de abrir/fechar o modal (exclusão ou notificação) —
  // mesmo padrão do painel: monta, espera 1 frame, marca "entrou".
  useEffect(() => {
    if (modalTipo) {
      setModalMounted(true);
      const raf = requestAnimationFrame(() => setModalEntered(true));
      return () => cancelAnimationFrame(raf);
    }
    setModalEntered(false);
    const timer = setTimeout(() => setModalMounted(false), 160);
    return () => clearTimeout(timer);
  }, [modalTipo]);

  // Tecla Esc fecha o modal (camada de cima, checada antes do listener do
  // painel acima).
  useEffect(() => {
    if (!modalTipo) return;
    function aoTeclar(e) {
      if (e.key === 'Escape') setModalTipo(null);
    }
    document.addEventListener('keydown', aoTeclar);
    return () => document.removeEventListener('keydown', aoTeclar);
  }, [modalTipo]);

  // "Modo largo": só enquanto editando a aba Endereço — o painel se expande
  // quase até a Sidebar (que o App.jsx recolhe sozinho via
  // onModoEnderecoChange) pra caber o editor tipo planilha + a prévia lado a
  // lado. Guarda a largura de antes em larguraAnteriorRef e devolve ela ao
  // sair (trocar de aba ou cancelar/salvar a edição), sem mexer na largura
  // "lembrada" do localStorage.
  useEffect(() => {
    const modoLargo = editando && abaAtiva === 'endereco';
    onModoEnderecoChange?.(modoLargo);
    if (modoLargo) {
      larguraAnteriorRef.current = largura;
      const alvo = typeof window !== 'undefined' ? Math.max(LARGURA_MIN, window.innerWidth - 72) : LARGURA_MAX;
      setLargura(alvo);
    } else if (larguraAnteriorRef.current != null) {
      setLargura(larguraAnteriorRef.current);
      larguraAnteriorRef.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editando, abaAtiva]);

  // Início do arraste da borda esquerda do painel (redimensionar): guarda a
  // posição/largura iniciais e trava o cursor/seleção de texto da página
  // enquanto arrasta.
  function iniciarArraste(e) {
    arrastandoRef.current = { startX: e.clientX, startWidth: largura, larguraAtual: largura };
    e.currentTarget.setPointerCapture(e.pointerId);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  }

  // Durante o arraste: recalcula a largura em tempo real seguindo o mouse
  // (1:1, como puxar uma borda de janela), respeitando os limites mín/máx.
  // No modo largo (edição de endereço), o máximo sobe até quase encostar na
  // Sidebar, em vez do LARGURA_MAX normal das outras abas.
  function moverArraste(e) {
    const arr = arrastandoRef.current;
    if (!arr) return;
    const modoLargo = editando && abaAtiva === 'endereco';
    const max = modoLargo && typeof window !== 'undefined' ? Math.max(LARGURA_MIN, window.innerWidth - 72) : LARGURA_MAX;
    const nova = Math.min(max, Math.max(LARGURA_MIN, arr.startWidth - (e.clientX - arr.startX)));
    arr.larguraAtual = nova;
    setLargura(nova);
  }

  // Fim do arraste: destrava cursor/seleção e salva a largura final no
  // localStorage, pra lembrar na próxima vez que o painel abrir.
  function finalizarArraste() {
    const arr = arrastandoRef.current;
    if (!arr) return;
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
    try {
      localStorage.setItem('sca:painelLargura', String(arr.larguraAtual));
    } catch {
      /* localStorage indisponível — só não persiste entre sessões */
    }
    arrastandoRef.current = null;
  }

  // Botão "Alterar": entra em edição sempre pela primeira folha — a aba que
  // ficou de uma edição anterior pode nem existir mais.
  function handleAlterar() {
    setAbaFolha(1);
    setEditando(true);
  }

  // Botão "Cancelar": descarta as edições, volta o formulário pros dados
  // originais do alvará (não pro servidor de novo, já tem em `alvara`).
  function handleCancelar() {
    setForm(formToState(alvara));
    setEditando(false);
    setAbaFolha(1);
    setErro('');
    setConflito(false);
  }

  // Botão "Salvar": decide se precisa perguntar sobre notificar a
  // empreiteira antes de salvar de fato.
  function handleSalvarClick() {
    if (!temAlteracoes) {
      handleCancelar();
      return;
    }
    // Só confere os endereços se eles mudaram: um alvará antigo pode ter um
    // número negativo gravado, e isso não impede de editar o resto.
    const invalido = alteracoes.enderecos && form.enderecos.find(quantidadeInvalida);
    if (invalido) {
      setErro(`Quantidade inválida em um endereço: "${invalido.qtdExtensao}". Use um número maior ou igual a zero, como 12 ou 12,5.`);
      return;
    }
    // Só oferece notificar quando a mudança é justamente ENVIADO -> RECEBIDO
    // e existe alguém pra notificar (alvará PARTICULAR com empreiteira).
    const indoParaRecebido =
      alvara.situacao === 'ENVIADO' && form.situacao === 'RECEBIDO' && !!alvara.empreiteira;
    if (indoParaRecebido) {
      setModalTipo('notificar');
      return;
    }
    salvar(false);
  }

  // ATUALIZAR alvará: manda só o que mudou (ver edicaoAlvara.js) e a versão
  // que estava aberta — se outra pessoa salvou nesse meio-tempo, o servidor
  // recusa em vez de desfazer a edição dela. Depois detecta se o número do
  // projeto mudou (renomeou) pra atualizar a URL sem precisar recarregar a
  // página, e troca `alvara`/`form` pelo que voltou do servidor já salvo.
  async function salvar(notificar) {
    if (gravandoRef.current) return;
    gravandoRef.current = true;
    const abertura = aberturaRef.current;
    setModalTipo(null);
    setSalvando(true);
    setErro('');
    setConflito(false);
    try {
      const atualizado = await updateAlvara(alvara._id, { ...alteracoes, versao: alvara.versao, notificar });
      // Já abriram outro alvará enquanto este salvava: não mexe na tela dele.
      if (abertura !== aberturaRef.current) return;

      if (atualizado.numeroProjeto !== alvara.numeroProjeto) {
        const params = new URLSearchParams(window.location.search);
        params.set('projeto', atualizado.numeroProjeto);
        window.history.replaceState(null, '', `/?${params.toString()}`);
        setNumeroProjetoExibido(atualizado.numeroProjeto);
        onRenomeado?.(atualizado.numeroProjeto);
      }

      setAlvara(atualizado);
      setForm(formToState(atualizado));
      setEditando(false);
      setSucesso(true);
      setTimeout(() => setSucesso(false), 3000);
    } catch (err) {
      if (abertura !== aberturaRef.current) return;
      setErro(err.message);
      setConflito(err.codigo === 'VERSAO_DESATUALIZADA');
    } finally {
      gravandoRef.current = false;
      setSalvando(false);
    }
  }

  // Botão que aparece junto do erro de versão: descarta o que foi digitado e
  // busca o alvará como está agora no servidor.
  function handleRecarregar() {
    setEditando(false);
    setAbrirToken((t) => t + 1);
  }

  // EXCLUIR alvará: em 2 passos. handleExcluir só abre o modal de
  // confirmação (não apaga nada ainda); confirmarExclusao (clique em
  // "Confirmar" no modal) é que de fato chama deleteAlvara e fecha o painel.
  function handleExcluir() {
    setModalTipo('excluir');
  }

  async function confirmarExclusao() {
    if (gravandoRef.current) return;
    gravandoRef.current = true;
    try {
      await deleteAlvara(alvara._id);
      setModalTipo(null);
      onFechar();
    } catch (err) {
      setErro(err.message);
      setModalTipo(null);
    } finally {
      gravandoRef.current = false;
    }
  }

  function atualizarEndereco(idx, campo, valor) {
    setForm((prev) => {
      const enderecos = [...prev.enderecos];
      const atual = { ...enderecos[idx], [campo]: valor };
      // Largura e área não são digitadas — recalculadas a cada mudança de
      // natureza/extensão, seguindo a regra fixa da Planilha de Alvará.
      if (campo === 'naturezaServico' || campo === 'qtdExtensao') {
        const { larguraM, areaM2 } = calcularLarguraArea(atual.naturezaServico, atual.qtdExtensao);
        atual.larguraM = formatarNumeroPlanilha(larguraM);
        atual.areaM2 = formatarNumeroPlanilha(areaM2);
      }
      enderecos[idx] = atual;
      return { ...prev, enderecos };
    });
  }

  // Ao sair do campo Qtde/Extensão (onBlur): aplica a formatação numérica
  // padrão da planilha (de 1 a 3 casas decimais). Texto que não é número fica
  // como está, pra pessoa ver e corrigir. Quem só passou pelo campo, sem mudar
  // nada, não altera o valor.
  function formatarQtdExtensaoAoSair(idx) {
    const texto = form.enderecos[idx].qtdExtensao;
    if (texto === qtdAoEntrarRef.current || lerNumero(texto) === null) return;
    atualizarEndereco(idx, 'qtdExtensao', numeroParaCampo(formatarNumeroPlanilha(texto)));
  }

  // Muda quantas folhas o alvará precisa. 1 folha = sem rótulo de folha
  // nenhum (comportamento de sempre, "- FL0X" não aparece na impressão);
  // 2+ = cada endereço sem folha ainda vai pra FL01, e quem apontava pra
  // uma folha que deixou de existir (reduziu de 3 pra 2, por exemplo) é
  // realocado pra última folha válida, pra nunca sobrar endereço órfão.
  function alterarQtdFolhas(valor) {
    const n = Math.max(1, parseInt(valor, 10) || 1);
    setForm((prev) => {
      const enderecos = prev.enderecos.map((e) => {
        if (n === 1) return { ...e, folhaNumero: '' };
        return { ...e, folhaNumero: labelFolha(Math.min(numeroDaFolha(e.folhaNumero), n)) };
      });
      return { ...prev, qtdFolhas: n, enderecos };
    });
    // abaFolha pode ser a string 'planilha' (aba de prévia) — só reajusta
    // quando for mesmo um número de folha, senão Math.min quebraria.
    setAbaFolha((atual) => (typeof atual === 'number' ? Math.min(atual, n) : atual));
  }

  // Botão "+ Adicionar folha": aumenta em 1 e já pula pra nova aba vazia,
  // pronta pra preencher.
  function adicionarFolha() {
    const novoTotal = (form?.qtdFolhas || 1) + 1;
    alterarQtdFolhas(novoTotal);
    setAbaFolha(novoTotal);
  }

  // Botão "Remover FL0N": só remove a ÚLTIMA folha (a de número mais alto) —
  // tirar uma do meio exigiria renumerar todas as de trás, então não dá.
  // Se ela já tiver endereço, confirma antes (o endereço não é apagado, só
  // realocado pra folha anterior — mesma regra de alterarQtdFolhas).
  function handleRemoverFolha() {
    const ultimaFolha = labelFolha(form.qtdFolhas);
    const temEndereco = form.enderecos.some((e) => e.folhaNumero === ultimaFolha);
    if (temEndereco) {
      setModalTipo('excluir-folha');
      return;
    }
    alterarQtdFolhas(form.qtdFolhas - 1);
  }

  function confirmarRemoverFolha() {
    alterarQtdFolhas(form.qtdFolhas - 1);
    setModalTipo(null);
  }

  // Adiciona um novo bloco de endereço vazio no formulário (botão
  // "Adicionar endereço") — já nasce marcado pra folha que estiver sendo
  // editada agora, quando o alvará tem mais de 1 folha.
  function adicionarEndereco() {
    setForm((prev) => ({
      ...prev,
      enderecos: [...prev.enderecos, novoEnderecoVazio(prev.qtdFolhas > 1 ? labelFolha(abaFolha) : '')],
    }));
  }

  // Remove o endereço `idx`, nunca deixando a lista vazia (sempre sobra
  // pelo menos 1).
  function removerEndereco(idx) {
    setForm((prev) => {
      if (prev.enderecos.length <= 1) return prev;
      return { ...prev, enderecos: prev.enderecos.filter((_, i) => i !== idx) };
    });
  }

  if (!painelMontado) return null;

  const corNumero = alvara ? corDoNumero(alvara) : 'preto';
  const corTipo = alvara ? corDoTipo(alvara) : 'preto';

  const TABS = [
    { key: 'projeto', label: 'Projeto', icon: LayoutTemplate },
    { key: 'status', label: 'Status', icon: Activity },
    { key: 'endereco', label: 'Endereço', icon: MapPin },
  ];

  return (
    <>
      <div
        className={`fixed inset-0 z-30 bg-[#000000]/20 dark:bg-black/50 transition-opacity ease-[var(--ease-fluid)] ${
          painelEntrou ? 'opacity-100 duration-[240ms]' : 'opacity-0 duration-[180ms]'
        }`}
        onClick={tentarFechar}
      />

      <div
        className={`fixed inset-y-0 right-0 z-40 max-lg:z-50 bg-white dark:bg-[#1a1c22] border-l border-gray-200 dark:border-white/10 shadow-xl flex flex-col transition-transform ease-[var(--ease-fluid)] ${
          painelEntrou ? 'translate-x-0 duration-[280ms]' : 'translate-x-full duration-[200ms]'
        }`}
        style={{ width: largura, maxWidth: '100%' }}
      >
        <div
          onPointerDown={iniciarArraste}
          onPointerMove={moverArraste}
          onPointerUp={finalizarArraste}
          role="separator"
          aria-orientation="vertical"
          aria-label="Redimensionar painel"
          className="absolute left-0 top-0 bottom-0 w-1.5 -translate-x-1/2 cursor-col-resize hover:bg-copel-laranja/20 active:bg-copel-laranja/30 transition-colors z-10 touch-none"
        />

        {carregando ? (
          <div className="flex-1 flex items-center justify-center">
            <div className="text-center">
              <div className="w-8 h-8 border-4 border-copel-laranja border-t-transparent rounded-full animate-spin mx-auto mb-3" />
              <p className="text-sm text-copel-cinza-medio">Carregando...</p>
            </div>
          </div>
        ) : !alvara ? (
          <div className="flex-1 flex items-center justify-center px-6">
            <div className="text-center">
              <AlertCircle size={36} className="mx-auto text-red-400 mb-3" />
              <p className="text-sm text-red-600">{erro}</p>
              <button
                onClick={onFechar}
                className="mt-4 text-sm text-copel-laranja hover:underline cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-gray-200 dark:border-white/10 shrink-0">
              <div className="flex items-center gap-2 flex-wrap min-w-0">
                <h1 className={`text-base font-bold truncate ${COR_TEXTO[corNumero]}`}>
                  Projeto {alvara.numeroProjeto}
                </h1>
                <span className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium rounded shrink-0 ${SITUACAO_BADGE[alvara.situacao]}`}>
                  {SITUACAO_LABEL[alvara.situacao]}
                </span>
                <span className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium rounded shrink-0 ${
                  corTipo === 'vermelho' ? 'bg-red-50 dark:bg-red-500/15 text-red-700 dark:text-red-400' :
                  corTipo === 'roxo' ? 'bg-purple-50 dark:bg-purple-500/15 text-purple-700 dark:text-purple-400' :
                  'bg-copel-cinza text-copel-grafite'
                }`}>
                  {alvara.tipo}
                </span>
              </div>
              <button
                onClick={tentarFechar}
                aria-label="Fechar painel"
                className="p-1.5 text-copel-cinza-medio hover:text-copel-grafite hover:bg-copel-cinza rounded transition-colors active:scale-90 cursor-pointer shrink-0"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex items-center gap-2 px-5 py-3 border-b border-gray-100 dark:border-white/5 shrink-0">
              {!editando ? (
                <>
                  {podeEditar && (
                    <>
                      <button
                        onClick={handleAlterar}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-copel-laranja text-white text-xs font-medium rounded hover:brightness-90 active:scale-[0.97] transition-all cursor-pointer"
                      >
                        Alterar
                      </button>
                      <button
                        onClick={handleExcluir}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-white dark:bg-[#20232a] border border-gray-300 dark:border-white/15 text-red-600 dark:text-red-400 text-xs font-medium rounded hover:bg-red-50 dark:hover:bg-red-500/10 active:scale-[0.97] transition-all cursor-pointer"
                      >
                        <Trash2 size={13} />
                        Excluir
                      </button>
                      <button
                        onClick={() => window.open(`/?imprimir=${encodeURIComponent(alvara.numeroProjeto)}`, '_blank')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-white dark:bg-[#20232a] border border-gray-300 dark:border-white/15 text-copel-grafite text-xs font-medium rounded hover:bg-copel-cinza active:scale-[0.97] transition-all cursor-pointer"
                      >
                        <Printer size={13} />
                        Imprimir
                      </button>
                    </>
                  )}
                </>
              ) : (
                <>
                  <button
                    onClick={handleCancelar}
                    disabled={salvando}
                    className="px-3.5 py-1.5 bg-white dark:bg-[#20232a] border border-gray-300 dark:border-white/15 text-copel-grafite text-xs font-medium rounded hover:bg-copel-cinza active:scale-[0.97] transition-all cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    onClick={handleSalvarClick}
                    disabled={salvando}
                    className="px-3.5 py-1.5 bg-copel-laranja text-white text-xs font-medium rounded hover:brightness-90 disabled:bg-gray-200 dark:disabled:bg-white/10 disabled:text-copel-cinza-medio active:scale-[0.97] transition-all cursor-pointer"
                  >
                    {salvando ? 'Salvando...' : 'Salvar'}
                  </button>
                </>
              )}
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto">
              <div className="px-5 pt-4">
                {sucesso && (
                  <div className="mb-4 flex items-center gap-2 px-3.5 py-2.5 bg-green-50 dark:bg-green-500/10 border border-green-200 dark:border-green-500/30 text-green-700 dark:text-green-400 rounded text-sm animate-[pop-in_180ms_var(--ease-fluid)]">
                    <Check size={16} />
                    Alterações salvas com sucesso!
                  </div>
                )}
                {erro && (
                  <div className="mb-4 flex items-center gap-2 px-3.5 py-2.5 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-400 rounded text-sm animate-[pop-in_180ms_var(--ease-fluid)]">
                    <AlertCircle size={16} className="shrink-0" />
                    <span>
                      {erro}
                      {conflito && (
                        <button
                          onClick={handleRecarregar}
                          className="block mt-1 font-medium underline cursor-pointer"
                        >
                          Descartar minhas alterações e recarregar
                        </button>
                      )}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex border-b border-gray-200 dark:border-white/10 px-5">
                {TABS.map(({ key, label, icon: Icon }) => (
                  <button
                    key={key}
                    onClick={() => setAbaAtiva(key)}
                    className={`inline-flex items-center gap-1.5 px-4 py-3 text-sm font-medium transition-colors active:scale-[0.98] cursor-pointer ${
                      abaAtiva === key
                        ? 'text-copel-laranja border-b-2 border-copel-laranja -mb-px'
                        : 'text-copel-cinza-medio hover:text-copel-grafite'
                    }`}
                  >
                    <Icon size={15} />
                    {label}
                  </button>
                ))}
              </div>

              {/* Trava os campos enquanto salva: o que fosse digitado nesse meio-tempo
                  seria trocado pela resposta do servidor. */}
              <fieldset disabled={salvando} className="p-5 min-w-0">
                {abaAtiva === 'projeto' && (
                  <div key="projeto" className="space-y-5 animate-[tab-in_200ms_var(--ease-fluid)]">
                    <LinhaCampo label="Número do projeto">
                      {editando ? (
                        <input
                          type="text"
                          value={form.numeroProjeto}
                          onChange={(e) => setForm({ ...form, numeroProjeto: e.target.value })}
                          className={`${inputCls} w-40 text-right`}
                        />
                      ) : (
                        <span className={`text-sm font-semibold ${COR_TEXTO[corNumero]}`}>
                          {alvara.numeroProjeto}
                        </span>
                      )}
                    </LinhaCampo>
                    <LinhaCampo label="Tipo">
                      <span className={`text-sm font-semibold ${
                        corTipo === 'vermelho' ? 'text-red-600' :
                        corTipo === 'roxo' ? 'text-purple-600' :
                        'text-copel-grafite'
                      }`}>
                        {alvara.tipo}
                        {alvara.empreiteira && <span className="text-copel-cinza-medio font-normal ml-2">— {alvara.empreiteira}</span>}
                      </span>
                    </LinhaCampo>
                    <LinhaCampo label="Incluído por">
                      <span className="text-sm text-copel-grafite">{alvara.incluidoPor}</span>
                    </LinhaCampo>
                    <LinhaCampo label="Criado em">
                      <span className="text-sm text-copel-grafite">{formatarData(alvara.createdAt)}</span>
                    </LinhaCampo>
                    {alvara.editadoPor && (
                      <LinhaCampo label="Última alteração">
                        <span className="text-sm text-copel-grafite">
                          {alvara.editadoPor} em {formatarData(alvara.editadoEm)}
                        </span>
                      </LinhaCampo>
                    )}
                  </div>
                )}

                {abaAtiva === 'status' && (
                  <div key="status" className="space-y-5 animate-[tab-in_200ms_var(--ease-fluid)]">
                    <LinhaCampo label="Situação">
                      {editando ? (
                        <select
                          value={form.situacao}
                          onChange={(e) => setForm({ ...form, situacao: e.target.value })}
                          className={`${inputCls} w-48`}
                        >
                          {SITUACOES.map((s) => (
                            <option key={s} value={s}>{SITUACAO_LABEL[s]}</option>
                          ))}
                        </select>
                      ) : (
                        <span className={`inline-flex items-center px-2.5 py-1 text-xs font-medium rounded ${SITUACAO_BADGE[alvara.situacao]}`}>
                          {SITUACAO_LABEL[alvara.situacao]}
                        </span>
                      )}
                    </LinhaCampo>
                    <LinhaCampo label="Responsável">
                      {editando ? (
                        <input
                          type="text"
                          value={form.responsavel}
                          onChange={(e) => setForm({ ...form, responsavel: e.target.value.toUpperCase() })}
                          placeholder="Quem está tratando"
                          className={`${inputCls} w-64`}
                        />
                      ) : (
                        <span className="text-sm text-copel-grafite">{alvara.responsavel || 'Não atribuído'}</span>
                      )}
                    </LinhaCampo>
                    {alvara.tipo === 'PARTICULAR' && (
                      <LinhaCampo label="Protocolo">
                        {editando ? (
                          <input
                            type="text"
                            value={form.protocolo}
                            onChange={(e) => setForm({ ...form, protocolo: e.target.value })}
                            onBlur={() => setForm((prev) => ({ ...prev, protocolo: formatarProtocolo(prev.protocolo) }))}
                            placeholder="Ex: 01.00000000000001"
                            className={`${inputCls} w-64`}
                          />
                        ) : (
                          <span className="text-sm text-copel-grafite">{alvara.protocolo || '—'}</span>
                        )}
                      </LinhaCampo>
                    )}
                    <LinhaCampo label="Número do Alvará">
                      {editando ? (
                        <input
                          type="text"
                          value={form.numeroAlvara}
                          onChange={(e) => setForm({ ...form, numeroAlvara: e.target.value })}
                          placeholder="Ex: 2026/9000001"
                          className={`${inputCls} w-64`}
                        />
                      ) : (
                        <span className="text-sm text-copel-grafite">{alvara.numeroAlvara || '—'}</span>
                      )}
                    </LinhaCampo>
                    <LinhaCampo label="Data Recebimento">
                      {editando ? (
                        <input
                          type="date"
                          value={form.dataRecebimentoAlvara}
                          onChange={(e) => setForm({ ...form, dataRecebimentoAlvara: e.target.value })}
                          className={`${inputCls} w-48`}
                        />
                      ) : (
                        <span className="text-sm text-copel-grafite">
                          {alvara.dataRecebimentoAlvara ? formatarDataSomente(alvara.dataRecebimentoAlvara) : '—'}
                        </span>
                      )}
                    </LinhaCampo>
                  </div>
                )}

                {abaAtiva === 'endereco' && (
                  <div key="endereco" className="animate-[tab-in_200ms_var(--ease-fluid)]">
                    <div className="mb-6">
                      <button
                        onClick={() => setNaturezaColapsada((v) => !v)}
                        className="flex items-center gap-1.5 mb-3 text-xs font-semibold text-copel-cinza-medio uppercase tracking-wider hover:text-copel-grafite transition-colors cursor-pointer"
                      >
                        {naturezaColapsada ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
                        Natureza dos Serviços
                      </button>
                      {!naturezaColapsada && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {NATUREZAS_SERVICOS.map((n) => {
                            const usada = editando && form.enderecos.some((e) => e.naturezaServico === n.valor);
                            return (
                              <div
                                key={n.valor}
                                className={`flex items-center gap-2 px-2.5 py-2 rounded border transition-colors ${
                                  usada ? 'border-copel-laranja/30 bg-copel-laranja/10' : 'border-gray-200 dark:border-white/10 bg-copel-cinza'
                                }`}
                              >
                                <div className={`w-6 h-6 rounded flex items-center justify-center text-[10px] font-bold shrink-0 ${
                                  usada ? 'bg-copel-laranja text-white' : 'bg-gray-200 dark:bg-white/10 text-copel-cinza-medio'
                                }`}>
                                  {n.label}
                                </div>
                                <span className="text-[11px] text-copel-grafite leading-tight">{n.descricao}</span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {editando && (() => {
                      // Sempre pelo menos 2 abas: a(s) de edição (FL01, FL02...
                      // ou só "Endereços" quando o alvará tem 1 folha só) mais
                      // a aba fixa PLANILHA (prévia somente-leitura de tudo
                      // junto, ver PreviaPlanilha).
                      const abasFolha = form.qtdFolhas > 1
                        ? Array.from({ length: form.qtdFolhas }, (_, i) => ({ key: i + 1, label: labelFolha(i + 1) }))
                        : [{ key: 1, label: 'Endereços' }];
                      return (
                        <div className="mb-5 flex items-center justify-between flex-wrap gap-2">
                          <div className="flex items-center gap-1 border-b border-gray-200 dark:border-white/10 overflow-x-auto">
                            {abasFolha.map(({ key, label }) => (
                              <button
                                key={key}
                                onClick={() => setAbaFolha(key)}
                                className={`shrink-0 px-3 py-2 text-xs font-medium border-b-2 -mb-px transition-colors cursor-pointer ${
                                  abaFolha === key
                                    ? 'text-copel-laranja border-copel-laranja'
                                    : 'text-copel-cinza-medio border-transparent hover:text-copel-grafite'
                                }`}
                              >
                                {label}
                              </button>
                            ))}
                            <button
                              onClick={() => setAbaFolha('planilha')}
                              className={`shrink-0 px-3 py-2 text-xs font-medium border-b-2 -mb-px transition-colors cursor-pointer ${
                                abaFolha === 'planilha'
                                  ? 'text-copel-laranja border-copel-laranja'
                                  : 'text-copel-cinza-medio border-transparent hover:text-copel-grafite'
                              }`}
                            >
                              PLANILHA
                            </button>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {form.qtdFolhas > 1 && (
                              <button
                                onClick={handleRemoverFolha}
                                title={`Remover ${labelFolha(form.qtdFolhas)} (a última folha)`}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 border border-red-200 dark:border-red-500/30 rounded hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors cursor-pointer"
                              >
                                <X size={13} />
                                Remover {labelFolha(form.qtdFolhas)}
                              </button>
                            )}
                            <button
                              onClick={adicionarFolha}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-copel-cinza-medio border border-gray-300 dark:border-white/15 rounded hover:bg-copel-cinza transition-colors cursor-pointer"
                            >
                              <Plus size={13} />
                              Adicionar folha
                            </button>
                          </div>
                        </div>
                      );
                    })()}

                    <div>
                      {editando && abaFolha !== 'planilha' && (
                        <div className="flex items-center justify-between mb-3">
                          <h3 className="text-xs font-semibold text-copel-cinza-medio uppercase tracking-wider">
                            Endereços{form.qtdFolhas > 1 ? ` — ${labelFolha(abaFolha)}` : ''}
                          </h3>
                          <button
                            onClick={adicionarEndereco}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-copel-laranja border border-copel-laranja/30 rounded hover:bg-copel-laranja/10 transition-colors cursor-pointer"
                          >
                            <Plus size={14} />
                            Adicionar endereço
                          </button>
                        </div>
                      )}

                      {editando && abaFolha === 'planilha' ? (
                        // Aba PLANILHA: só leitura, tudo junto (todas as
                        // folhas de uma vez) — é a prévia de como o documento
                        // vai sair impresso, não um formulário.
                        <PreviaPlanilha
                          enderecos={form.enderecos}
                          naturezasUsadas={new Set(form.enderecos.map((e) => e.naturezaServico))}
                          qtdPostes={totaisPorNatureza(form.enderecos).qtdPostes}
                          qtdCaboM={totaisPorNatureza(form.enderecos).qtdCaboM}
                          mostrarColunaFolha={form.qtdFolhas > 1}
                        />
                      ) : editando ? (() => {
                        // Só os endereços da folha sendo editada agora (se o
                        // alvará só tem 1 folha, não filtra nada — mostra
                        // todos). Mesmas referências de objeto de form.enderecos
                        // (não clonado), então dá pra achar o índice real com
                        // indexOf pra chamar atualizarEndereco/removerEndereco.
                        const enderecosDaFolha = form.qtdFolhas > 1
                          ? form.enderecos.filter((e) => e.folhaNumero === labelFolha(abaFolha))
                          : form.enderecos;

                        return (
                          <div className="overflow-x-auto border border-gray-200 dark:border-white/10 rounded-md">
                            <table className="border-collapse w-full">
                              <thead>
                                <tr className="bg-copel-cinza border-b border-gray-200 dark:border-white/10">
                                  <th className={`${thCelulaCls} whitespace-normal align-bottom`} rowSpan={2}>
                                    Natureza<br />(5/9/290/Z)
                                  </th>
                                  <th className={`${thCelulaCls} align-bottom`} rowSpan={2}>Local da Obra</th>
                                  <th className={`${thCelulaCls} text-center border-b border-gray-200 dark:border-white/10`} colSpan={2}>Transversais</th>
                                  <th className={`${thCelulaCls} align-bottom`} rowSpan={2}>Qtd/Ext</th>
                                  <th className={`${thCelulaCls} align-bottom`} rowSpan={2}>Largura</th>
                                  <th className={`${thCelulaCls} align-bottom`} rowSpan={2}>Pavimento</th>
                                  <th className={`${thCelulaCls} align-bottom`} rowSpan={2}>Área</th>
                                  {form.qtdFolhas > 1 && <th className={`${thCelulaCls} align-bottom`} rowSpan={2}>Folha</th>}
                                  <th className={`${thCelulaCls} align-bottom`} rowSpan={2} title="Consta na SA: inclui o Local da obra/Pavimento desse endereço no resumo da Solicitação de Alvará impressa.">
                                    <span className="inline-flex items-center gap-0.5 cursor-help">
                                      SA <Info size={10} />
                                    </span>
                                  </th>
                                  <th className={thCelulaCls} rowSpan={2}></th>
                                </tr>
                                <tr className="bg-copel-cinza border-b border-gray-200 dark:border-white/10">
                                  <th className={thCelulaCls}>Rua 1</th>
                                  <th className={thCelulaCls}>Rua 2</th>
                                </tr>
                              </thead>
                              <tbody>
                                {enderecosDaFolha.length === 0 ? (
                                  <tr>
                                    <td colSpan={form.qtdFolhas > 1 ? 11 : 10} className="px-3 py-6 text-center text-xs text-copel-cinza-medio">
                                      Nenhum endereço {form.qtdFolhas > 1 ? `na ${labelFolha(abaFolha)}` : 'cadastrado'} ainda.
                                    </td>
                                  </tr>
                                ) : (
                                  enderecosDaFolha.map((end) => {
                                    const idx = form.enderecos.indexOf(end);
                                    return (
                                      <tr key={idx} className="border-b border-gray-100 dark:border-white/5 last:border-0">
                                        <td className="p-1.5">
                                          <select
                                            value={end.naturezaServico}
                                            onChange={(e) => atualizarEndereco(idx, 'naturezaServico', e.target.value)}
                                            className={`${inputCelulaCls} w-14`}
                                            title={NATUREZAS_SERVICOS.find((n) => n.valor === end.naturezaServico)?.descricao}
                                          >
                                            {NATUREZAS_SERVICOS.map((n) => (
                                              <option key={n.valor} value={n.valor}>{n.label}</option>
                                            ))}
                                          </select>
                                        </td>
                                        <td className="p-1.5">
                                          <textarea
                                            id={`InputLocalObra${idx}`}
                                            rows={2}
                                            value={end.localObra}
                                            onChange={(e) => atualizarEndereco(idx, 'localObra', e.target.value)}
                                            placeholder="Rua principal"
                                            className={`${textareaCelulaCls} w-40`}
                                          />
                                        </td>
                                        <td className="p-1.5">
                                          <textarea
                                            id={`InputTransversal1_${idx}`}
                                            rows={2}
                                            value={end.transversal1}
                                            onChange={(e) => atualizarEndereco(idx, 'transversal1', e.target.value)}
                                            placeholder="Rua 1"
                                            className={`${textareaCelulaCls} w-32`}
                                          />
                                        </td>
                                        <td className="p-1.5">
                                          <textarea
                                            id={`InputTransversal2_${idx}`}
                                            rows={2}
                                            value={end.transversal2}
                                            onChange={(e) => atualizarEndereco(idx, 'transversal2', e.target.value)}
                                            placeholder="Rua 2"
                                            className={`${textareaCelulaCls} w-32`}
                                          />
                                        </td>
                                        <td className="p-1.5">
                                          <input
                                            id={`InputQtdExtensao_${idx}`}
                                            type="text"
                                            inputMode="decimal"
                                            value={end.qtdExtensao}
                                            onChange={(e) => atualizarEndereco(idx, 'qtdExtensao', e.target.value)}
                                            onFocus={() => { qtdAoEntrarRef.current = end.qtdExtensao; }}
                                            onBlur={() => formatarQtdExtensaoAoSair(idx)}
                                            placeholder="0"
                                            className={`${inputCelulaCls} w-16 text-center`}
                                          />
                                        </td>
                                        <td className={`p-1.5 text-center text-xs font-medium ${valorAutomaticoCls}`} title="Calculado automaticamente">
                                          {formatarNumeroPlanilha(end.larguraM)}
                                        </td>
                                        <td className="p-1.5">
                                          <input
                                            id={`InputPavimento_${idx}`}
                                            type="text"
                                            value={end.pavimento}
                                            onChange={(e) => atualizarEndereco(idx, 'pavimento', e.target.value)}
                                            placeholder="Ex: Paver"
                                            className={`${inputCelulaCls} w-24`}
                                          />
                                        </td>
                                        <td className={`p-1.5 text-center text-xs font-medium ${valorAutomaticoCls}`} title="Calculado automaticamente">
                                          {formatarNumeroPlanilha(end.areaM2)}
                                        </td>
                                        {form.qtdFolhas > 1 && (
                                          <td className={`p-1.5 text-center text-xs font-medium whitespace-nowrap ${valorAutomaticoCls}`} title="Definido pela aba selecionada acima">
                                            {end.folhaNumero || labelFolha(1)}
                                          </td>
                                        )}
                                        <td className="p-1.5 text-center">
                                          <input
                                            id={`InputConstaSolicitacao_${idx}`}
                                            type="checkbox"
                                            checked={end.constaNaSolicitacao !== false}
                                            onChange={(e) => atualizarEndereco(idx, 'constaNaSolicitacao', e.target.checked)}
                                            title="Consta na SA: inclui o Local da obra/Pavimento desse endereço no resumo da Solicitação de Alvará impressa. Desmarque em endereços secundários pra não poluir o resumo com toda rua transversal."
                                            className="w-3.5 h-3.5 accent-copel-laranja cursor-pointer"
                                          />
                                        </td>
                                        <td className="p-1.5">
                                          {form.enderecos.length > 1 && (
                                            <button
                                              onClick={() => removerEndereco(idx)}
                                              title="Excluir endereço"
                                              className="p-1.5 text-red-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-500/10 rounded transition-colors cursor-pointer"
                                            >
                                              <X size={14} strokeWidth={2.5} />
                                            </button>
                                          )}
                                        </td>
                                      </tr>
                                    );
                                  })
                                )}
                              </tbody>
                            </table>
                          </div>
                        );
                      })() : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-sm border border-gray-200 dark:border-white/10 rounded-md">
                            <thead>
                              <tr className="bg-copel-cinza border-b border-gray-200 dark:border-white/10">
                                <th className="px-3 py-2 text-[10px] font-semibold text-copel-cinza-medio uppercase text-center">Natureza</th>
                                <th className="px-3 py-2 text-[10px] font-semibold text-copel-cinza-medio uppercase text-left">Local da Obra</th>
                                <th className="px-3 py-2 text-[10px] font-semibold text-copel-cinza-medio uppercase text-center">Rua 1</th>
                                <th className="px-3 py-2 text-[10px] font-semibold text-copel-cinza-medio uppercase text-center">Rua 2</th>
                                <th className="px-3 py-2 text-[10px] font-semibold text-copel-cinza-medio uppercase text-center">Qtde/Ext.</th>
                                <th className="px-3 py-2 text-[10px] font-semibold text-copel-cinza-medio uppercase text-center">Largura</th>
                                <th className="px-3 py-2 text-[10px] font-semibold text-copel-cinza-medio uppercase text-center">Pavimento</th>
                                <th className="px-3 py-2 text-[10px] font-semibold text-copel-cinza-medio uppercase text-center">Área</th>
                                <th className="px-3 py-2 text-[10px] font-semibold text-copel-cinza-medio uppercase text-center">Folha</th>
                              </tr>
                            </thead>
                            <tbody>
                              {(alvara.enderecos && alvara.enderecos.length > 0
                                ? alvara.enderecos
                                : [{ naturezaServico: '5', localObra: '', transversal1: '', transversal2: '', qtdExtensao: 0, larguraM: 0, pavimento: '', areaM2: 0, folhaNumero: '' }]
                              ).map((end, idx) => (
                                <tr key={idx} className="border-b border-gray-100 dark:border-white/5 last:border-0">
                                  <td className="px-3 py-2.5 text-center text-xs font-semibold">{end.naturezaServico}</td>
                                  <td className="px-3 py-2.5 text-xs">{end.localObra || '—'}</td>
                                  <td className="px-3 py-2.5 text-xs text-center">{end.transversal1 || '—'}</td>
                                  <td className="px-3 py-2.5 text-xs text-center">{end.transversal2 || '—'}</td>
                                  <td className="px-3 py-2.5 text-xs text-center">{formatarNumeroPlanilha(end.qtdExtensao)}</td>
                                  <td className="px-3 py-2.5 text-xs text-center">{formatarNumeroPlanilha(end.larguraM)}</td>
                                  <td className="px-3 py-2.5 text-xs text-center">{end.pavimento || '—'}</td>
                                  <td className="px-3 py-2.5 text-xs text-center">{formatarNumeroPlanilha(end.areaM2)}</td>
                                  <td className="px-3 py-2.5 text-xs text-center">{form.qtdFolhas > 1 ? labelFolha(numeroDaFolha(end.folhaNumero)) : end.folhaNumero || '—'}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>

                    {!(editando && abaFolha === 'planilha') && (() => {
                      // Total do alvará inteiro (todas as folhas) — sempre a
                      // soma da tabela, nunca mais digitado à mão. Em modo
                      // edição usa form.enderecos (ao vivo); fora de edição,
                      // soma a tabela já salva (totaisDoAlvara — o valor gravado
                      // em qtdPostes/qtdCaboM só entra como reserva).
                      // Escondido na aba PLANILHA porque ela já mostra o
                      // próprio total — mostrar os dois juntos seria repetido.
                      const totaisGerais = editando
                        ? totaisPorNatureza(form.enderecos)
                        : totaisDoAlvara(alvara);
                      return (
                        <div className="mt-6 grid grid-cols-2 gap-4">
                          <div className="border border-gray-200 dark:border-white/10 rounded-md p-4">
                            <label className="block text-[10px] font-semibold text-copel-cinza-medio uppercase tracking-wider mb-1.5">
                              Total de Postes{form.qtdFolhas > 1 ? ' (todas as folhas)' : ''}
                            </label>
                            <div className="flex items-center gap-2">
                              <span className={`text-xl font-bold ${valorAutomaticoCls}`}>
                                {formatarNumeroPlanilha(totaisGerais.qtdPostes)}
                              </span>
                              <span className="text-xs text-copel-cinza-medio">UND</span>
                            </div>
                          </div>
                          <div className="border border-gray-200 dark:border-white/10 rounded-md p-4">
                            <label className="block text-[10px] font-semibold text-copel-cinza-medio uppercase tracking-wider mb-1.5">
                              Total de Cabo{form.qtdFolhas > 1 ? ' (todas as folhas)' : ''}
                            </label>
                            <div className="flex items-center gap-2">
                              <span className={`text-xl font-bold ${valorAutomaticoCls}`}>
                                {formatarNumeroPlanilha(totaisGerais.qtdCaboM)}
                              </span>
                              <span className="text-xs text-copel-cinza-medio">m</span>
                            </div>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}
              </fieldset>
            </div>
          </>
        )}
      </div>

      {modalMounted && (
        <div
          className={`fixed inset-0 z-50 flex items-center justify-center px-4 bg-black/40 dark:bg-black/60 backdrop-blur-[2px] transition-opacity ease-[var(--ease-fluid)] ${
            modalEntered ? 'opacity-100 duration-[180ms]' : 'opacity-0 duration-[140ms]'
          }`}
          // Já fechando (animação de saída): os botões não valem mais.
          onClickCapture={(e) => { if (!modalTipo) e.stopPropagation(); }}
          onClick={() => setModalTipo(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="titulo-modal-painel"
            className={`bg-white dark:bg-[#1e2127] rounded-lg shadow-xl max-w-sm w-full p-6 origin-center transition-[transform,opacity] ease-[var(--ease-fluid)] ${
              modalEntered ? 'opacity-100 scale-100 duration-[220ms]' : 'opacity-0 scale-95 duration-[140ms]'
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            {modalTipo === 'excluir' ? (
              <>
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-full bg-red-50 dark:bg-red-500/15 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
                    <AlertCircle size={20} />
                  </div>
                  <div>
                    <h2 id="titulo-modal-painel" className="text-sm font-semibold text-copel-grafite">
                      Excluir projeto {alvara?.numeroProjeto}?
                    </h2>
                    <p className="mt-1 text-sm text-copel-cinza-medio">Essa ação não pode ser desfeita.</p>
                  </div>
                </div>
                <div className="mt-6 flex justify-end gap-2">
                  <button
                    onClick={() => setModalTipo(null)}
                    className="px-4 py-2 bg-white dark:bg-[#20232a] border border-gray-300 dark:border-white/15 text-copel-grafite text-sm font-medium rounded hover:bg-copel-cinza active:scale-[0.97] transition-all cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    onClick={confirmarExclusao}
                    className="px-4 py-2 bg-red-600 text-white text-sm font-medium rounded hover:bg-red-700 active:scale-[0.97] transition-all cursor-pointer"
                  >
                    Excluir
                  </button>
                </div>
              </>
            ) : modalTipo === 'descartar' ? (
              <>
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-full bg-red-50 dark:bg-red-500/15 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
                    <AlertCircle size={20} />
                  </div>
                  <div>
                    <h2 id="titulo-modal-painel" className="text-sm font-semibold text-copel-grafite">
                      Descartar alterações?
                    </h2>
                    <p className="mt-1 text-sm text-copel-cinza-medio">
                      O projeto {alvara?.numeroProjeto} tem alterações que ainda não foram salvas.
                    </p>
                  </div>
                </div>
                <div className="mt-6 flex justify-end gap-2">
                  <button
                    onClick={() => setModalTipo(null)}
                    className="px-4 py-2 bg-white dark:bg-[#20232a] border border-gray-300 dark:border-white/15 text-copel-grafite text-sm font-medium rounded hover:bg-copel-cinza active:scale-[0.97] transition-all cursor-pointer"
                  >
                    Continuar editando
                  </button>
                  <button
                    onClick={confirmarDescarte}
                    className="px-4 py-2 bg-red-600 text-white text-sm font-medium rounded hover:bg-red-700 active:scale-[0.97] transition-all cursor-pointer"
                  >
                    Descartar
                  </button>
                </div>
              </>
            ) : modalTipo === 'excluir-folha' ? (
              <>
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-full bg-red-50 dark:bg-red-500/15 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
                    <AlertCircle size={20} />
                  </div>
                  <div>
                    <h2 id="titulo-modal-painel" className="text-sm font-semibold text-copel-grafite">
                      Remover {form?.qtdFolhas ? labelFolha(form.qtdFolhas) : ''}?
                    </h2>
                    <p className="mt-1 text-sm text-copel-cinza-medio">
                      Essa folha já tem endereço cadastrado. Ele não é apagado — só é realocado pra{' '}
                      {form?.qtdFolhas ? labelFolha(form.qtdFolhas - 1) : ''}.
                    </p>
                  </div>
                </div>
                <div className="mt-6 flex justify-end gap-2">
                  <button
                    onClick={() => setModalTipo(null)}
                    className="px-4 py-2 bg-white dark:bg-[#20232a] border border-gray-300 dark:border-white/15 text-copel-grafite text-sm font-medium rounded hover:bg-copel-cinza active:scale-[0.97] transition-all cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    onClick={confirmarRemoverFolha}
                    className="px-4 py-2 bg-red-600 text-white text-sm font-medium rounded hover:bg-red-700 active:scale-[0.97] transition-all cursor-pointer"
                  >
                    Remover
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-full bg-copel-laranja/10 text-copel-laranja flex items-center justify-center shrink-0">
                    <Bell size={20} />
                  </div>
                  <div>
                    <h2 id="titulo-modal-painel" className="text-sm font-semibold text-copel-grafite">
                      Deseja notificar a empreiteira?
                    </h2>
                    <p className="mt-1 text-sm text-copel-cinza-medio">
                      A {alvara?.empreiteira} vai receber um aviso de que o projeto {alvara?.numeroProjeto} foi recebido.
                    </p>
                  </div>
                </div>
                <div className="mt-6 flex justify-end gap-2">
                  <button
                    onClick={() => salvar(false)}
                    className="px-4 py-2 bg-white dark:bg-[#20232a] border border-gray-300 dark:border-white/15 text-copel-grafite text-sm font-medium rounded hover:bg-copel-cinza active:scale-[0.97] transition-all cursor-pointer"
                  >
                    Não
                  </button>
                  <button
                    onClick={() => salvar(true)}
                    className="px-4 py-2 bg-copel-laranja text-white text-sm font-medium rounded hover:brightness-90 active:scale-[0.97] transition-all cursor-pointer"
                  >
                    Sim, notificar
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}

// Prévia somente-leitura de como a Planilha de Alvará vai sair impressa —
// atualiza a cada tecla digitada nos editores das abas FL01/FL02 (recebe
// direto o estado do formulário, não o que tá salvo no banco). Mesma cara da
// tabela de impressão (SolicitacaoImpressao.jsx), só que sem a moldura de
// página/impressão, porque aqui é só pra acompanhar o preenchimento. É a
// aba "PLANILHA" — quando o alvará tem mais de 1 folha, mostra tudo junto,
// com uma coluna extra marcando de qual folha é cada linha.
function PreviaPlanilha({ enderecos, naturezasUsadas, qtdPostes, qtdCaboM, mostrarColunaFolha }) {
  const thCls = 'border border-copel-grafite/40 px-2 py-1.5 text-[10px] font-semibold uppercase break-words';
  const tdCls = 'border border-copel-grafite/40 px-2 py-1.5 text-xs break-words';
  return (
    <div className="border border-gray-200 dark:border-white/10 rounded-md p-4 bg-copel-cinza/40 dark:bg-white/[0.02]">
      {enderecos.length === 0 ? (
        <p className="text-xs text-copel-cinza-medio py-8 text-center">
          Preencha um endereço nas abas de folha pra ver a planilha se montando aqui.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-copel-grafite">
            <thead>
              <tr>
                <th className={thCls}>Nat.</th>
                <th className={thCls}>Local da Obra</th>
                <th className={thCls}>Rua 1</th>
                <th className={thCls}>Rua 2</th>
                <th className={thCls}>Qtde/Ext.</th>
                <th className={thCls}>Largura</th>
                <th className={thCls}>Pavimento</th>
                <th className={thCls}>Área</th>
                {mostrarColunaFolha && <th className={thCls}>Folha</th>}
              </tr>
            </thead>
            <tbody>
              {enderecos.map((e, i) => (
                <tr key={i}>
                  <td className={`${tdCls} text-center`}>{e.naturezaServico}</td>
                  <td className={tdCls}>{e.localObra || '—'}</td>
                  <td className={`${tdCls} text-center`}>{e.transversal1 || '—'}</td>
                  <td className={`${tdCls} text-center`}>{e.transversal2 || '—'}</td>
                  <td className={`${tdCls} text-center`}>{formatarNumeroPlanilha(e.qtdExtensao)}</td>
                  <td className={`${tdCls} text-center ${valorAutomaticoCls}`}>{formatarNumeroPlanilha(e.larguraM)}</td>
                  <td className={tdCls}>{e.pavimento || '—'}</td>
                  <td className={`${tdCls} text-center ${valorAutomaticoCls}`}>{formatarNumeroPlanilha(e.areaM2)}</td>
                  {mostrarColunaFolha && <td className={`${tdCls} text-center ${valorAutomaticoCls}`}>{e.folhaNumero || '—'}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-3 flex items-center gap-4 text-xs text-copel-grafite">
        <span><strong className={valorAutomaticoCls}>{formatarNumeroPlanilha(qtdPostes)}</strong> poste(s)</span>
        <span><strong className={valorAutomaticoCls}>{formatarNumeroPlanilha(qtdCaboM)}</strong> m de cabo</span>
      </div>
      {naturezasUsadas.size > 0 && (
        <p className="mt-2 text-[10px] text-copel-cinza-medio">
          Natureza usada: {[...naturezasUsadas].sort().join(', ')}
        </p>
      )}
    </div>
  );
}

// Uma linha "rótulo: valor" reutilizável (aba Projeto/Status) — evita repetir
// o mesmo layout flex pra cada campo.
function LinhaCampo({ label, children }) {
  return (
    <div className="flex items-center justify-between py-3 border-b border-gray-100 dark:border-white/5 last:border-0">
      <span className="text-sm text-copel-cinza-medio">{label}</span>
      <div className="text-sm text-right">{children}</div>
    </div>
  );
}
