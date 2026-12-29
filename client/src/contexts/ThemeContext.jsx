import { createContext, useCallback, useContext, useEffect, useState } from 'react';

const ThemeContext = createContext(null);

// Lê o tema salvo no navegador (localStorage) da última visita, pra abrir o
// app já no modo certo em vez de sempre nascer no claro e "piscar" pro escuro.
function lerTemaSalvo() {
  try {
    const salvo = localStorage.getItem('sca:tema');
    return salvo === 'escuro' ? 'escuro' : 'claro';
  } catch {
    return 'claro';
  }
}

// Envolve o app inteiro e guarda o tema atual (claro/escuro) numa memória
// que qualquer componente lê via useTheme().
export function ThemeProvider({ children }) {
  const [tema, setTema] = useState(lerTemaSalvo);

  // Toda vez que `tema` muda: escreve o atributo data-tema na tag <html>
  // (é o CSS que reage a esse atributo pra trocar as cores) e salva a
  // escolha no localStorage, pra lembrar na próxima visita.
  useEffect(() => {
    document.documentElement.setAttribute('data-tema', tema);
    try {
      localStorage.setItem('sca:tema', tema);
    } catch {
      /* localStorage indisponível — só não persiste entre sessões */
    }
  }, [tema]);

  // Inverte o tema atual (claro vira escuro e vice-versa) — é o que o botão
  // de sol/lua na Sidebar chama.
  const alternarTema = useCallback(() => {
    setTema((atual) => (atual === 'claro' ? 'escuro' : 'claro'));
  }, []);

  return (
    <ThemeContext.Provider value={{ tema, alternarTema }}>
      {children}
    </ThemeContext.Provider>
  );
}

// Atalho pra qualquer componente pegar { tema, alternarTema } sem importar o
// Context inteiro — dá erro claro se usado fora do ThemeProvider.
export function useTheme() {
  const contexto = useContext(ThemeContext);
  if (!contexto) throw new Error('useTheme precisa ser usado dentro de um ThemeProvider');
  return contexto;
}
