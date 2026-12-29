import { formatarNumeroPlanilha, calcularLarguraArea, lerNumero, numeroParaCampo, totaisPorNatureza } from './planilha.js';
import { labelFolha, numeroDaFolha, totalDeFolhas } from './folhas.js';
import { formatarProtocolo } from './protocolo.js';
import { paraInputDate } from './datas.js';

// Lógica (sem tela) da edição no painel de detalhe: monta o formulário a
// partir do alvará e descobre o que mudou na hora de salvar.

// Molde de um endereço novo vazio (natureza "5" = poste por padrão) — usado
// tanto no estado inicial de um alvará sem endereço quanto no botão
// "Adicionar endereço". `folhaNumero` vem pronto (ex: "FL02") quando o
// alvará tem mais de 1 folha, pra já nascer na aba de folha certa.
export function novoEnderecoVazio(folhaNumero = '') {
  const { larguraM, areaM2 } = calcularLarguraArea('5', '');
  return {
    naturezaServico: '5',
    localObra: '',
    transversal1: '',
    transversal2: '',
    qtdExtensao: '',
    larguraM: formatarNumeroPlanilha(larguraM),
    pavimento: '',
    areaM2: formatarNumeroPlanilha(areaM2),
    folhaNumero,
    constaNaSolicitacao: true,
  };
}

// Converte o alvará como veio do servidor (`dados`) no formato que os campos
// do formulário de edição entendem — tudo vira texto (inputs trabalham com
// string, não número), datas viram "AAAA-MM-DD", e endereço vazio nunca fica
// null (sempre pelo menos 1 linha, via novoEnderecoVazio). Folhas incoerentes
// de alvarás antigos são ajustadas aqui (ver folhas.js) para todo endereço
// aparecer em alguma aba; isso só vai pro banco se os endereços forem editados.
export function formToState(dados) {
  const qtdFolhas = totalDeFolhas(dados.qtdFolhas, dados.enderecos);
  const folhaDe = (folhaNumero) => (qtdFolhas > 1 ? labelFolha(numeroDaFolha(folhaNumero)) : '');
  return {
    numeroProjeto: dados.numeroProjeto,
    situacao: dados.situacao,
    responsavel: dados.responsavel || '',
    protocolo: dados.protocolo || '',
    numeroAlvara: dados.numeroAlvara || '',
    dataRecebimentoAlvara: paraInputDate(dados.dataRecebimentoAlvara),
    qtdFolhas,
    enderecos: dados.enderecos && dados.enderecos.length > 0
      ? dados.enderecos.map((e) => {
          const naturezaServico = e.naturezaServico || '5';
          const qtdExtensao = e.qtdExtensao ? numeroParaCampo(e.qtdExtensao) : '';
          // Normaliza largura/área pra regra fixa mesmo em endereços antigos,
          // que podem ter sido salvos antes dessa regra existir.
          const { larguraM, areaM2 } = calcularLarguraArea(naturezaServico, qtdExtensao);
          return {
            naturezaServico,
            localObra: e.localObra || '',
            transversal1: e.transversal1 || '',
            transversal2: e.transversal2 || '',
            qtdExtensao,
            larguraM: formatarNumeroPlanilha(larguraM),
            pavimento: e.pavimento || '',
            areaM2: formatarNumeroPlanilha(areaM2),
            folhaNumero: folhaDe(e.folhaNumero),
            constaNaSolicitacao: e.constaNaSolicitacao !== false,
          };
        })
      : [novoEnderecoVazio(folhaDe(''))],
  };
}

// Campo de quantidade preenchido com algo que não é um número válido (texto,
// negativo...). Precisa ser corrigido antes de salvar.
export function quantidadeInvalida(endereco) {
  return endereco.qtdExtensao.trim() !== '' && lerNumero(endereco.qtdExtensao) === null;
}

// Linha em que ninguém preencheu nada: existe só pra tela ter onde digitar,
// não vira endereço no banco.
function linhaVazia(e) {
  const textos = [e.localObra, e.transversal1, e.transversal2, e.pavimento];
  return textos.every((t) => !t.trim()) && !quantidadeInvalida(e) && !lerNumero(e.qtdExtensao);
}

// Endereços do formulário no formato que o servidor espera (números de
// verdade, sem linhas vazias).
function enderecosParaEnvio(enderecos) {
  return enderecos.filter((e) => !linhaVazia(e)).map((e) => ({
    naturezaServico: e.naturezaServico,
    localObra: e.localObra,
    transversal1: e.transversal1,
    transversal2: e.transversal2,
    qtdExtensao: quantidadeInvalida(e) ? e.qtdExtensao : lerNumero(e.qtdExtensao) || 0,
    larguraM: lerNumero(e.larguraM) || 0,
    pavimento: e.pavimento,
    areaM2: lerNumero(e.areaM2) || 0,
    folhaNumero: e.folhaNumero,
    constaNaSolicitacao: e.constaNaSolicitacao !== false,
  }));
}

function camposParaEnvio(form) {
  return {
    numeroProjeto: form.numeroProjeto,
    situacao: form.situacao,
    responsavel: form.responsavel,
    protocolo: formatarProtocolo(form.protocolo),
    numeroAlvara: form.numeroAlvara,
    dataRecebimentoAlvara: form.dataRecebimentoAlvara || null,
    qtdFolhas: form.qtdFolhas,
    enderecos: enderecosParaEnvio(form.enderecos),
  };
}

// Compara o formulário com o alvará aberto e devolve só o que a pessoa mudou —
// {} quando não mudou nada. Os totais vão junto apenas quando os endereços
// mudam: alvarás antigos têm total gravado sem endereço nenhum, e recalcular
// ao salvar outro campo zeraria esse total.
export function montarAlteracoes(form, alvara) {
  const antes = camposParaEnvio(formToState(alvara));
  const depois = camposParaEnvio(form);
  const alteracoes = {};
  for (const campo of Object.keys(depois)) {
    if (JSON.stringify(antes[campo]) !== JSON.stringify(depois[campo])) alteracoes[campo] = depois[campo];
  }
  if (alteracoes.enderecos) {
    Object.assign(alteracoes, totaisPorNatureza(alteracoes.enderecos));
    // Grava também a quantidade de folhas ajustada em formToState, se for o caso.
    if (depois.qtdFolhas !== (alvara.qtdFolhas || 1)) alteracoes.qtdFolhas = depois.qtdFolhas;
  }
  return alteracoes;
}
