import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { login as loginApi, logout as logoutApi, me as meApi } from '../authApi.js';
import { EVENTO_SESSAO_ENCERRADA } from '../http.js';

const AuthContext = createContext(null);

// Identifica quem está na tela. Tipo e empreiteira entram porque mudam o que a
// pessoa pode ver.
export function identidade(usuario) {
  return [usuario.id, usuario.tipo, usuario.empreiteira].join('|');
}

// Envolve o app inteiro (ver App.jsx) e guarda "quem tá logado" numa memória
// que qualquer componente filho consegue ler via useAuth(), sem precisar
// passar prop manualmente por cada nível.
export function AuthProvider({ children }) {
  const [usuario, setUsuario] = useState(null);
  const [carregando, setCarregando] = useState(true);
  // Por que a pessoa voltou pro login sem ter pedido (mostrado em Login.jsx).
  const [aviso, setAviso] = useState('');
  // true quando a sessão caiu com o sistema aberto: `usuario` continua
  // preenchido e o App.jsx mostra o login por cima, sem desmontar a tela, pra
  // não perder o que foi digitado.
  const [sessaoEncerrada, setSessaoEncerrada] = useState(false);
  // Sobe quando a mesma pessoa volta a entrar. As telas usam como dependência
  // para buscar de novo o que falhou enquanto não havia sessão.
  const [retomada, setRetomada] = useState(0);

  // Ao abrir o app (só 1x, [] vazio): pergunta pro servidor "esse cookie
  // ainda é válido, e de quem é?" — é assim que a sessão sobrevive a um F5
  // sem precisar logar nada.
  useEffect(() => {
    (async () => {
      try {
        const dados = await meApi();
        setUsuario(dados);
      } catch (err) {
        setUsuario(null);
        // 401 comum é só "ninguém logado". Empreiteira inativa ou servidor
        // fora do ar precisam de explicação.
        if (err.status !== 401 || err.codigo) setAviso(err.message);
      } finally {
        setCarregando(false);
      }
    })();
  }, []);

  // Qualquer chamada à API que receba 401 dispara esse evento (ver http.js):
  // a sessão venceu, a senha mudou ou a empreiteira foi desativada.
  useEffect(() => {
    function aoEncerrar(e) {
      setAviso(e.detail.codigo ? e.detail.message : 'Sua sessão terminou. Entre novamente.');
      setSessaoEncerrada(true);
    }
    window.addEventListener(EVENTO_SESSAO_ENCERRADA, aoEncerrar);
    return () => window.removeEventListener(EVENTO_SESSAO_ENCERRADA, aoEncerrar);
  }, []);

  // Login: chama o servidor e, se der certo, guarda o usuário devolvido —
  // é essa mudança de estado que faz o App.jsx trocar da tela de Login pro
  // resto do sistema.
  const login = useCallback(async (identificador, senha) => {
    setAviso('');
    const dados = await loginApi(identificador, senha);
    if (usuario && identidade(usuario) === identidade(dados)) {
      setRetomada((n) => n + 1);
    } else if (usuario) {
      // Entrou outra pessoa: o App.jsx descarta a tela anterior inteira, e a
      // URL não pode levar ao alvará que estava aberto nela.
      window.history.replaceState(null, '', '/');
    }
    setSessaoEncerrada(false);
    setUsuario(dados);
    return dados;
  }, [usuario]);

  // Logout: avisa o servidor pra apagar o cookie, e limpa o usuário local
  // de qualquer jeito no finally (mesmo se a chamada falhar, desloga aqui).
  const logout = useCallback(async () => {
    try {
      await logoutApi();
    } finally {
      window.history.replaceState(null, '', '/');
      setSessaoEncerrada(false);
      setUsuario(null);
    }
  }, []);

  return (
    <AuthContext.Provider value={{ usuario, carregando, aviso, sessaoEncerrada, retomada, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

// Atalho pra qualquer componente pegar { usuario, login, logout, ... }
// sem importar o Context inteiro — dá erro alto e claro se alguém tentar usar
// fora do AuthProvider, em vez de quebrar silenciosamente mais tarde.
export function useAuth() {
  const contexto = useContext(AuthContext);
  if (!contexto) throw new Error('useAuth precisa ser usado dentro de um AuthProvider');
  return contexto;
}
