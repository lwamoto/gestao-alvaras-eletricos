import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Printer } from 'lucide-react';
import { getAlvaraPorProjeto } from '../api.js';
import { NATUREZAS_SERVICOS } from '../constants.js';
import { formatarNumeroPlanilha, totaisPorNatureza, totaisDoAlvara } from '../planilha.js';
import { labelFolha, numeroDaFolha } from '../folhas.js';
import { useAuth } from '../contexts/AuthContext.jsx';

// Tela de impressão (sem sidebar/menu), aberta em ?imprimir=<numeroProjeto>,
// exclusiva COPEL. Monta, nessa ordem: 2 vias da Solicitação de Alvará, a ART
// (Anotação de Responsabilidade Técnica) do engenheiro responsável, e a
// Planilha de Alvará (essa em página deitada — precisa de mais largura pra
// tabela) com a tabela de endereços. Se os endereços tiverem mais de uma
// Folha N° (FL01, FL02...), repete esse conjunto (2 vias + ART + planilha)
// uma vez por folha, cada uma só com os endereços daquela folha e "- FL0X" no
// número do projeto. Fica sempre no tema claro (documento é pra imprimir em
// papel), mesmo se o app estiver no tema escuro.
//
// São 3 botões de impressão (Solicitação / ART / Planilha), não 1 só: cada
// clique dispara um trabalho de impressão isolado, só com aquele tipo de
// documento (ver imprimirParte + as regras [data-imprimir] em index.css) —
// evita que a impressora, no modo frente-e-verso, imprima um documento no
// verso do outro. De quebra, cada um sai com um nome de arquivo próprio
// (document.title vira o nome sugerido no "Salvar como PDF" do navegador).

// Dados FICTÍCIOS de demonstração. Nunca commitar aqui nome, CREA, telefone
// ou e-mail reais: este repositório é público.
const COPEL_INFO = {
  razaoSocial: 'COPEL DISTRIBUIÇÃO',
  cnpj: '00.000.000/0000-00',
  endereco: 'Rua Exemplo',
  numero: '100',
  cidadeUf: 'Curitiba/PR',
  bairro: 'Centro',
  telefone: '(00) 00000-0000',
  email: 'contato@example.com',
  responsavelTecnico: 'Nome do Responsável (exemplo)',
  crea: 'PR-000000/D',
  estado: 'Paraná',
};

const DESTINATARIO = {
  orgao: 'Secretaria de Trânsito - SETRAN',
  coordenadoria: 'Coordenadoria de Obras de Curitiba - COC.',
  engenheira: 'Nome do Destinatário (exemplo)',
};

const LEI_MUNICIPAL = '11095/2004';
const PRAZO_EXECUCAO_DIAS = 90;

// Escreve a data de hoje por extenso em português ("Curitiba, 22 de Setembro
// de 2026") — o formato exigido no cabeçalho da Solicitação de Alvará. O dia é
// o de São Paulo, qualquer que seja o fuso do computador.
function dataExtenso(data = new Date()) {
  const formatado = data.toLocaleDateString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const partes = formatado.split(' de ');
  const mes = partes[1].charAt(0).toUpperCase() + partes[1].slice(1);
  return `Curitiba, ${partes[0]} de ${mes} de ${partes[2]}`;
}

// Postes e cabos sempre aparecem os dois, mesmo quando um deles é 0 — a SA
// precisa declarar as duas informações independente da planilha ter ou não
// endereço de cabo cadastrado.
function fraseServicos(qtdPostes, qtdCaboM) {
  const postes = qtdPostes || 0;
  const cabos = qtdCaboM || 0;
  return `instalação/Substituição de ${postes} poste${postes === 1 ? '' : 's'} e instalação/lançamento de cabos aéreos de ${cabos} m`;
}

// Junta os valores distintos de um campo (localObra ou pavimento) dos
// endereços marcados pra constar na Solicitação — em projetos grandes é
// comum ter mais de uma rua principal ou mais de um tipo de pavimento na
// mesma folha, então a SA precisa listar todos, não só o primeiro endereço.
function nomesUnicos(enderecos, campo) {
  const vistos = new Set();
  const nomes = [];
  for (const e of enderecos) {
    if (e.constaNaSolicitacao === false) continue;
    const valor = (e[campo] || '').trim();
    if (valor && !vistos.has(valor)) {
      vistos.add(valor);
      nomes.push(valor);
    }
  }
  return nomes.join(' e ');
}

const TITULOS_IMPRESSAO = {
  solicitacao: 'solicitacao',
  art: 'art',
  planilha: 'planilha',
};

// Cria a impressão: busca o alvará, mostra a barra de botões (só na tela,
// nunca no papel) e monta as páginas (2 vias da Solicitação + ART + Planilha).
export default function SolicitacaoImpressao({ numeroProjeto }) {
  const [alvara, setAlvara] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const containerRef = useRef(null);
  const { retomada } = useAuth();

  useEffect(() => {
    (async () => {
      setCarregando(true);
      setErro('');
      try {
        const dados = await getAlvaraPorProjeto(numeroProjeto);
        if (!dados) setErro('Alvará não encontrado.');
        else setAlvara(dados);
      } catch (err) {
        setErro(err.message);
      } finally {
        setCarregando(false);
      }
    })();
  }, [numeroProjeto, retomada]);

  // Dispara um trabalho de impressão isolado só de um tipo de documento.
  // Muda o atributo data-imprimir direto no DOM via ref (não por setState —
  // window.print() rodaria antes do React re-renderizar) pra CSS esconder
  // os outros 2 tipos, e troca o document.title pra virar o nome sugerido
  // no "Salvar como PDF". Desfaz os dois no 'afterprint' (dispara depois que
  // o diálogo de impressão fecha, imprimindo de verdade ou cancelando).
  function imprimirParte(tipo) {
    const el = containerRef.current;
    if (!el || !alvara) return;
    const tituloOriginal = document.title;
    el.dataset.imprimir = tipo;
    document.title = `${TITULOS_IMPRESSAO[tipo]}_${alvara.numeroProjeto}`;
    const restaurar = () => {
      el.dataset.imprimir = '';
      document.title = tituloOriginal;
      window.removeEventListener('afterprint', restaurar);
    };
    window.addEventListener('afterprint', restaurar);
    window.print();
  }

  if (carregando) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-copel-laranja border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (erro || !alvara) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4">
        <div className="text-center">
          <AlertCircle size={36} className="mx-auto text-red-400 mb-3" />
          <p className="text-sm text-red-600">{erro || 'Alvará não encontrado.'}</p>
        </div>
      </div>
    );
  }

  const enderecosAll = alvara.enderecos || [];
  // Um projeto pode precisar de mais de uma Folha (FL01, FL02...) quando o
  // serviço é grande demais pra planilha de uma folha só — nesse caso, cada
  // folha vira sua própria Solicitação (1ª+2ª via) + sua própria Planilha,
  // cada uma só com os endereços daquela folha. Endereço sem folha entra na
  // FL01 (ver folhas.js). Com 1 folha só (ou nenhuma marcada), o documento
  // continua exatamente como sempre foi.
  const folhasUnicas = [...new Set(enderecosAll.map((e) => numeroDaFolha(e.folhaNumero)))].sort((a, b) => a - b);
  const multiFolha = folhasUnicas.length > 1;

  let blocos;
  if (!multiFolha) {
    const localObraTexto = nomesUnicos(enderecosAll, 'localObra') || '—';
    const pavimentoTexto = nomesUnicos(enderecosAll, 'pavimento') || '—';
    const naturezasUsadas = new Set(enderecosAll.map((e) => e.naturezaServico));
    const { qtdPostes, qtdCaboM } = totaisDoAlvara(alvara);
    blocos = [
      <PaginaSolicitacao key="via1" alvara={alvara} localObraTexto={localObraTexto} pavimentoTexto={pavimentoTexto} qtdPostes={qtdPostes} qtdCaboM={qtdCaboM} via="1ª via" />,
      <PaginaSolicitacao key="via2" alvara={alvara} localObraTexto={localObraTexto} pavimentoTexto={pavimentoTexto} qtdPostes={qtdPostes} qtdCaboM={qtdCaboM} via="2ª via" quebrarAntes />,
      <PaginaART key="art" quebrarAntes />,
      <PaginaPlanilha key="planilha" alvara={alvara} enderecos={enderecosAll} naturezasUsadas={naturezasUsadas} qtdPostes={qtdPostes} qtdCaboM={qtdCaboM} quebrarAntes />,
    ];
  } else {
    blocos = folhasUnicas.flatMap((numero, folhaIdx) => {
      const folha = labelFolha(numero);
      const enderecosFolha = enderecosAll.filter((e) => numeroDaFolha(e.folhaNumero) === numero);
      const localObraTexto = nomesUnicos(enderecosFolha, 'localObra') || '—';
      const pavimentoTexto = nomesUnicos(enderecosFolha, 'pavimento') || '—';
      const naturezasUsadasFolha = new Set(enderecosFolha.map((e) => e.naturezaServico));
      const { qtdPostes, qtdCaboM } = totaisPorNatureza(enderecosFolha);
      return [
        <PaginaSolicitacao key={`${folha}-via1`} alvara={alvara} localObraTexto={localObraTexto} pavimentoTexto={pavimentoTexto} qtdPostes={qtdPostes} qtdCaboM={qtdCaboM} via="1ª via" folhaLabel={folha} quebrarAntes={folhaIdx > 0} />,
        <PaginaSolicitacao key={`${folha}-via2`} alvara={alvara} localObraTexto={localObraTexto} pavimentoTexto={pavimentoTexto} qtdPostes={qtdPostes} qtdCaboM={qtdCaboM} via="2ª via" folhaLabel={folha} quebrarAntes />,
        <PaginaART key={`${folha}-art`} quebrarAntes />,
        <PaginaPlanilha key={`${folha}-planilha`} alvara={alvara} enderecos={enderecosFolha} naturezasUsadas={naturezasUsadasFolha} qtdPostes={qtdPostes} qtdCaboM={qtdCaboM} folhaLabel={folha} quebrarAntes />,
      ];
    });
  }

  return (
    // O documento é impresso em papel — precisa ficar sempre claro, mesmo com o
    // app inteiro no tema escuro. Redeclara os tokens de cor pro valor original
    // aqui, sobrescrevendo o que [data-tema="escuro"] redefine no <html>.
    <div
      ref={containerRef}
      className="bg-white min-h-screen overflow-x-auto text-copel-grafite"
      style={{ '--color-copel-grafite': '#222222', '--color-copel-cinza': '#f2f2f2', '--color-copel-cinza-medio': '#8a8a8a' }}
    >
      <div className="print:hidden sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 px-6 py-3 bg-copel-grafite text-white">
        <span className="text-sm font-medium">
          Solicitação de Alvará — Projeto {alvara.numeroProjeto}
        </span>
        <div className="flex items-center gap-2">
          <button
            onClick={() => imprimirParte('solicitacao')}
            className="inline-flex items-center gap-2 px-3.5 py-2 bg-copel-laranja hover:brightness-90 rounded text-sm font-medium transition-colors cursor-pointer"
          >
            <Printer size={15} />
            Solicitação
          </button>
          <button
            onClick={() => imprimirParte('art')}
            className="inline-flex items-center gap-2 px-3.5 py-2 bg-copel-laranja hover:brightness-90 rounded text-sm font-medium transition-colors cursor-pointer"
          >
            <Printer size={15} />
            ART
          </button>
          <button
            onClick={() => imprimirParte('planilha')}
            className="inline-flex items-center gap-2 px-3.5 py-2 bg-copel-laranja hover:brightness-90 rounded text-sm font-medium transition-colors cursor-pointer"
          >
            <Printer size={15} />
            Planilha
          </button>
        </div>
      </div>

      {blocos}
    </div>
  );
}

// Uma linha "Rótulo: valor" em negrito só no rótulo — reutilizada em vários
// campos da Solicitação (endereço, CNPJ, telefone, etc), pra não repetir o
// mesmo JSX pra cada campo.
function LabelValor({ label, valor }) {
  return (
    <p className="text-sm">
      <span className="font-semibold">{label}:</span> {valor}
    </p>
  );
}

// Moldura da Solicitação e da Planilha, com o aviso de demonstração: os dados
// deste repositório são fictícios e o papel não pode passar por documento de
// verdade. O conteúdo vai dentro de uma tabela só por causa da impressão: o
// navegador repete o <thead> no topo de cada folha, então o aviso sai também da
// 2ª folha em diante quando o documento não cabe em uma só.
function PaginaComAviso({ className, children }) {
  return (
    <div className={className}>
      <table className="w-full border-collapse">
        <thead>
          <tr>
            <th className="p-0 pb-1.5">
              <p className="border border-red-600 px-2 text-center text-[11px] font-bold tracking-wide text-red-600">
                DEMONSTRAÇÃO - DADOS FICTÍCIOS, SEM VALOR LEGAL
              </p>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="p-0">{children}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

// Esqueleto da impressão da Solicitação de Alvará: cabeçalho, dados da
// COPEL, dados do destinatário e do local da obra. Chamada 2x (1ª e 2ª via).
// Espaçamento apertado de propósito: com o espaçamento "confortável" original
// (mb-8/mb-6, p-8/p-4, space-y-1) o conteúdo passava um pouco da altura de
// uma folha A4 e a impressão cortava o quadro "Local da obra" ao meio,
// vazando pra uma 2ª folha (bug reportado num teste real). O espaçamento
// mais justo daqui garante uma margem de segurança pra sempre caber numa
// página só; break-inside-avoid nos 2 quadros é uma rede extra — se algum
// dia o texto (endereço/pavimento bem compridos) ainda assim não couber, o
// quadro inteiro pula pra próxima página em vez de ser cortado ao meio.
function PaginaSolicitacao({ alvara, localObraTexto, pavimentoTexto, qtdPostes, qtdCaboM, via, folhaLabel, quebrarAntes }) {
  return (
    <PaginaComAviso className={`doc-solicitacao w-[180mm] mx-auto px-10 py-6 ${quebrarAntes ? 'break-before-page' : ''}`}>
      <div className="border-4 border-blue-800 p-6">
        <p className="text-right text-[10px] text-copel-cinza-medio mb-2">{via}</p>
        <h1 className="text-center text-lg font-bold tracking-wide mb-6">SOLICITAÇÃO DE ALVARÁ</h1>

        <p className="text-sm mb-1">
          <span className="font-semibold">ALVARÁ Nº</span> ____________________
        </p>
        <p className="text-sm mb-4">
          <span className="font-semibold">PROJETO:</span>{' '}
          <span className="text-red-600 font-semibold">
            {alvara.numeroProjeto}
            {folhaLabel ? ` - ${folhaLabel}` : ''}
          </span>
        </p>

        <p className="text-sm mb-3">{dataExtenso()}</p>
        <p className="text-sm">À {DESTINATARIO.orgao}</p>
        <p className="text-sm">{DESTINATARIO.coordenadoria}</p>
        <p className="text-sm mb-3">{DESTINATARIO.engenheira}</p>

        <p className="text-sm leading-relaxed text-justify mb-4">
          Solicitamos autorização para executar serviços de{' '}
          <strong className="text-red-600">{fraseServicos(qtdPostes, qtdCaboM)}</strong>
          , conforme planilha em anexo, para a contratante <strong>{COPEL_INFO.razaoSocial}</strong>,
          nos comprometendo a cumprir as determinações da Municipalidade no que se refere às normas
          e posturas a serem estabelecidas por este Núcleo, de conformidade com a Lei Municipal nº{' '}
          {LEI_MUNICIPAL}.
          <br />
          Anexamos croqui de localização e o cronograma físico de execução da(s) obras(s).
          <br />
          Atenciosamente:
        </p>

        <div className="break-inside-avoid border border-copel-grafite p-3 mb-4 space-y-0.5">
          <LabelValor label="Razão Social" valor={COPEL_INFO.razaoSocial} />
          <LabelValor label="CNPJ/CPF" valor={COPEL_INFO.cnpj} />
          <div className="flex flex-wrap gap-x-8">
            <LabelValor label="Endereço" valor={COPEL_INFO.endereco} />
            <LabelValor label="Nº" valor={COPEL_INFO.numero} />
          </div>
          <div className="flex flex-wrap gap-x-8">
            <LabelValor label="Cidade/UF" valor={COPEL_INFO.cidadeUf} />
            <LabelValor label="Bairro" valor={COPEL_INFO.bairro} />
          </div>
          <LabelValor label="Telefone" valor={COPEL_INFO.telefone} />
          <LabelValor label="E-mail" valor={COPEL_INFO.email} />
          <LabelValor label="Responsável Técnico" valor={COPEL_INFO.responsavelTecnico} />
          <div className="flex flex-wrap gap-x-8">
            <LabelValor label="Número do CREA" valor={COPEL_INFO.crea} />
            <LabelValor label="Estado" valor={COPEL_INFO.estado} />
          </div>
        </div>

        <div className="break-inside-avoid border border-copel-grafite p-3 space-y-0.5">
          <p className="text-sm font-semibold">Local da obra:</p>
          <p className="text-sm text-red-600 font-medium">{localObraTexto}</p>
          <LabelValor label="Tipo de Pavimento" valor={pavimentoTexto} />
          <LabelValor label="Metragem" valor="CONFORME PLANILHA EM ANEXO" />
          <p className="text-sm">
            <span className="font-semibold">Data de execução:</span> CONFORME PLANILHA EM ANEXO (
            {PRAZO_EXECUCAO_DIAS} dias)
          </p>
          <p className="text-sm pt-1.5">
            Obs: Autorização de trânsito será solicitada posteriormente.
          </p>
        </div>
      </div>
    </PaginaComAviso>
  );
}

// Página da ART (Anotação de Responsabilidade Técnica). Aqui é só um modelo em
// branco: a ART real tem CPF, endereço e assinatura do responsável técnico e
// não pode ficar em repositório público.
function PaginaART({ quebrarAntes }) {
  return (
    <div className={`doc-art w-[180mm] mx-auto px-6 py-6 ${quebrarAntes ? 'break-before-page' : ''}`}>
      <div className="border-2 border-dashed border-copel-grafite p-10 text-center">
        <h1 className="text-lg font-bold mb-3">ART — MODELO DE DEMONSTRAÇÃO</h1>
        <p className="text-sm">Documento fictício, sem valor legal. Em uso real, anexar aqui a ART do responsável técnico.</p>
      </div>
    </div>
  );
}

// break-words é rede de segurança: "Natureza" é uma palavra só (sem espaço
// pra quebrar) e já vazou pra cima da coluna vizinha uma vez com a coluna
// estreita — isso garante que nunca mais escape da célula, mesmo se algum
// cabeçalho futuro for maior que a coluna reservada pra ele.
const thCls = 'border border-copel-grafite px-2 py-1.5 font-semibold break-words';
const tdCls = 'border border-copel-grafite px-2 py-1.5 break-words';

// A página deitada só tem 180mm de altura útil (210 − 2×15 de margem). Com 1
// endereço sobra espaço, então texto/linhas grandes fazem o conteúdo ocupar a
// folha; mas a altura cresce ~65px por endereço, então com 3+ linhas o estilo
// grande estoura pra uma 2ª página (medido: 5 linhas = 916px, cabem 680px).
// Por isso o tamanho se adapta ao número de endereços da folha.
const DENSIDADE_PLANILHA = {
  grande: {
    pagina: 'px-12 py-8', titulo: 'text-2xl mb-6', bloco: 'mb-5', texto: 'text-sm',
    celula: 'px-3 py-3 text-sm', caixa: 'w-5 h-5 text-xs',
  },
  medio: {
    pagina: 'px-10 py-6', titulo: 'text-xl mb-4', bloco: 'mb-4', texto: 'text-xs',
    celula: 'px-2 py-1.5 text-xs', caixa: 'w-4 h-4 text-[10px]',
  },
  compacto: {
    pagina: 'px-10 py-4', titulo: 'text-lg mb-3', bloco: 'mb-3', texto: 'text-[11px]',
    celula: 'px-2 py-1 text-[11px]', caixa: 'w-3.5 h-3.5 text-[9px]',
  },
};

function densidadeDaPlanilha(qtdLinhas) {
  if (qtdLinhas <= 1) return DENSIDADE_PLANILHA.grande;
  if (qtdLinhas <= 5) return DENSIDADE_PLANILHA.medio;
  return DENSIDADE_PLANILHA.compacto;
}

// Esqueleto da impressão da Planilha de Alvará: checklist de naturezas de
// serviço + tabela de endereços (com largura/área já calculadas) + totais.
// pagina-paisagem = usa a página A4 deitada (ver @page planilha em
// index.css) — dá mais largura pra tabela de endereços do que uma folha em
// pé, então w-[267mm] no lugar do w-[180mm] das outras páginas (267mm é a
// largura útil de A4 deitado com margem de 15mm: 297 − 15 − 15).
function PaginaPlanilha({ alvara, enderecos, naturezasUsadas, qtdPostes, qtdCaboM, folhaLabel, quebrarAntes }) {
  const d = densidadeDaPlanilha(enderecos.length);
  const thPaisagemCls = `border border-copel-grafite font-semibold break-words ${d.celula}`;
  const tdPaisagemCls = `border border-copel-grafite break-words ${d.celula}`;
  return (
    <PaginaComAviso className={`doc-planilha pagina-paisagem w-[267mm] mx-auto ${d.pagina} ${quebrarAntes ? 'break-before-page' : ''}`}>
      <h1 className={`text-center font-bold ${d.titulo}`}>
        PLANILHA DE ALVARÁ{folhaLabel ? ` — ${folhaLabel}` : ''}
      </h1>

      <table className={`w-full border-collapse border border-copel-grafite ${d.bloco}`}>
        <tbody>
          <tr>
            <td className={`${thPaisagemCls} w-1/6`}>CONCESSIONÁRIA</td>
            <td className={tdPaisagemCls}>{COPEL_INFO.razaoSocial}</td>
            <td className={`${thPaisagemCls} w-1/6`}>EXECUTORA</td>
            <td className={tdPaisagemCls}>{alvara.tipo === 'PARTICULAR' ? alvara.empreiteira : 'COPEL'}</td>
          </tr>
          <tr>
            <td className={thPaisagemCls}>ENGº RESP.</td>
            <td className={tdPaisagemCls}>{COPEL_INFO.responsavelTecnico}</td>
            <td className={thPaisagemCls}>Nº CREA</td>
            <td className={tdPaisagemCls}>{COPEL_INFO.crea}</td>
          </tr>
        </tbody>
      </table>

      <p className={`font-semibold mb-2 ${d.texto}`}>NATUREZA DOS SERVIÇOS:</p>
      <div className={`grid grid-cols-2 gap-x-8 gap-y-1 ${d.bloco}`}>
        {NATUREZAS_SERVICOS.map((n) => (
          <p key={n.valor} className={`flex items-center gap-2 ${d.texto}`}>
            <span className={`inline-flex items-center justify-center border border-copel-grafite shrink-0 ${d.caixa}`}>
              {naturezasUsadas.has(n.valor) ? 'X' : ''}
            </span>
            {n.label}-{n.descricao.toUpperCase()}
          </p>
        ))}
      </div>

      <table className="w-full border-collapse border border-copel-grafite table-fixed">
        <colgroup>
          <col className="w-[13%]" />
          <col className="w-[17%]" />
          <col className="w-[17%]" />
          <col className="w-[17%]" />
          <col className="w-[9%]" />
          <col className="w-[9%]" />
          <col className="w-[10%]" />
          <col className="w-[8%]" />
        </colgroup>
        <thead>
          <tr>
            <th className={thPaisagemCls}>Natureza</th>
            <th className={thPaisagemCls}>Local da Obra</th>
            <th className={thPaisagemCls}>Transversal — Rua 1</th>
            <th className={thPaisagemCls}>Transversal — Rua 2</th>
            <th className={thPaisagemCls}>Qtde/Ext. (m)</th>
            <th className={thPaisagemCls}>Largura (m)</th>
            <th className={thPaisagemCls}>Pavimento</th>
            <th className={thPaisagemCls}>Área (m²)</th>
          </tr>
        </thead>
        <tbody>
          {enderecos.map((e, i) => (
            <tr key={i}>
              <td className={`${tdPaisagemCls} text-center`}>{e.naturezaServico}</td>
              <td className={`${tdPaisagemCls} break-words`}>{e.localObra || '—'}</td>
              <td className={`${tdPaisagemCls} break-words`}>{e.transversal1 || '—'}</td>
              <td className={`${tdPaisagemCls} break-words`}>{e.transversal2 || '—'}</td>
              <td className={`${tdPaisagemCls} text-center`}>{formatarNumeroPlanilha(e.qtdExtensao)}</td>
              <td className={`${tdPaisagemCls} text-center`}>{formatarNumeroPlanilha(e.larguraM)}</td>
              <td className={tdPaisagemCls}>{e.pavimento || '—'}</td>
              <td className={`${tdPaisagemCls} text-center`}>{formatarNumeroPlanilha(e.areaM2)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <table className="mt-4 border-collapse border border-copel-grafite break-inside-avoid">
        <tbody>
          <tr>
            <td className={thPaisagemCls}>TOTAL DE POSTES:</td>
            <td className={`${tdPaisagemCls} w-20 text-center`}>{qtdPostes || 0}</td>
            <td className={tdPaisagemCls}>UND</td>
          </tr>
          <tr>
            <td className={thPaisagemCls}>TOTAL DE CABOS:</td>
            <td className={`${tdPaisagemCls} text-center`}>{qtdCaboM || 0}</td>
            <td className={tdPaisagemCls}>m</td>
          </tr>
        </tbody>
      </table>
    </PaginaComAviso>
  );
}
