import { isIPv6 } from 'node:net';

// Limite de tentativas de login, em memória.
//
// Há três contadores:
// - por IP + identificador digitado: segura quem insiste em um login;
// - por IP + usuário encontrado: soma o e-mail e a chave de acesso da mesma
//   conta, para trocar de um pelo outro não dobrar as tentativas;
// - por IP: segura quem testa muitas contas.
// O segundo nunca é informado a quem tenta: um aviso de limite na primeira
// tentativa com uma chave revelaria que ela existe e de quem é. A rota responde
// como senha errada.
//
// De propósito, não existe bloqueio
// só pelo identificador: com ele, qualquer pessoa que soubesse o e-mail de
// alguém poderia impedir essa pessoa de entrar. Em troca, um ataque vindo de
// muitos IPs ao mesmo tempo não é barrado aqui.
//
// Os contadores somem ao reiniciar o servidor e não são compartilhados entre
// processos.

const JANELA_MS = 15 * 60 * 1000;
const LIMITE_POR_CONTA = 10;
const LIMITE_POR_IP = 100; // folgado: um escritório inteiro pode sair pelo mesmo IP
const MAX_REGISTROS = 10000; // por contador, para a memória não crescer sem limite

const porConta = new Map();
const porUsuario = new Map();
const porIp = new Map();

// Em IPv6, um único cliente costuma ter um bloco /64 inteiro; conta o bloco
// (os 4 primeiros grupos) em vez do endereço.
function chaveDoIp(ip) {
  const valor = String(ip || '');
  if (!isIPv6(valor) || valor.startsWith('::ffff:')) return valor;

  const [inicio, fim] = valor.split('::');
  const grupos = inicio ? inicio.split(':') : [];
  if (fim !== undefined) {
    const finais = fim ? fim.split(':') : [];
    while (grupos.length + finais.length < 8) grupos.push('0');
    grupos.push(...finais);
  }
  return grupos.slice(0, 4).join(':');
}

function buscar(mapa, chave, agora) {
  const registro = mapa.get(chave);
  if (registro && registro.expira <= agora) {
    mapa.delete(chave);
    return undefined;
  }
  return registro;
}

function somar(mapa, chave, agora) {
  const registro = buscar(mapa, chave, agora);
  if (registro) {
    registro.total += 1;
    return;
  }
  // O Map guarda a ordem de inserção e todos duram o mesmo tempo, então os
  // primeiros são sempre os mais antigos: descarta os vencidos e, se ainda
  // estiver cheio, o mais velho.
  for (const [antiga, dados] of mapa) {
    if (dados.expira > agora && mapa.size < MAX_REGISTROS) break;
    mapa.delete(antiga);
  }
  mapa.set(chave, { total: 1, expira: agora + JANELA_MS });
}

function descontar(mapa, chave) {
  const registro = mapa.get(chave);
  if (!registro) return;
  registro.total -= 1;
  if (registro.total <= 0) mapa.delete(chave);
}

// Conta a tentativa ANTES de conferir a senha — se contasse depois, várias
// requisições simultâneas passariam juntas pelo limite. Quem chama deve usar
// sucesso() ou cancelar() quando não foi senha errada.
// Se já passou do limite, devolve só `esperarSegundos`. Tentativas feitas
// durante o bloqueio não aumentam o tempo de espera.
export function iniciarTentativa(ip, identificador) {
  const agora = Date.now();
  const chaveIp = chaveDoIp(ip);
  // Maiúsculas e depois minúsculas: letras como "ı" e "ſ" viram "I" e "S" na
  // busca da chave de acesso e precisam cair no mesmo contador.
  const chaveConta = `${chaveIp}|${identificador.trim().toUpperCase().toLowerCase()}`;
  let chaveUsuario;

  const conta = buscar(porConta, chaveConta, agora);
  const origem = buscar(porIp, chaveIp, agora);
  const esperas = [];
  if (conta && conta.total >= LIMITE_POR_CONTA) esperas.push(conta.expira - agora);
  if (origem && origem.total >= LIMITE_POR_IP) esperas.push(origem.expira - agora);
  if (esperas.length > 0) return { esperarSegundos: Math.ceil(Math.max(...esperas) / 1000) };

  somar(porConta, chaveConta, agora);
  somar(porIp, chaveIp, agora);

  return {
    esperarSegundos: 0,
    // Chamar assim que o usuário for encontrado, antes de conferir a senha.
    // Devolve false se ele já passou do limite, somando os dois identificadores.
    somarUsuario(id) {
      const chave = `${chaveIp}|${id}`;
      if ((buscar(porUsuario, chave, agora)?.total || 0) >= LIMITE_POR_CONTA) return false;
      chaveUsuario = chave;
      somar(porUsuario, chave, agora);
      return true;
    },
    // Senha certa: zera a conta e devolve só esta tentativa ao IP (zerar o IP
    // deixaria quem tem uma conta válida testar as dos outros sem limite).
    sucesso() {
      porConta.delete(chaveConta);
      porUsuario.delete(chaveUsuario);
      descontar(porIp, chaveIp);
    },
    // Falha nossa (ex: banco fora do ar): não conta contra a pessoa.
    cancelar() {
      descontar(porConta, chaveConta);
      descontar(porUsuario, chaveUsuario);
      descontar(porIp, chaveIp);
    },
  };
}
