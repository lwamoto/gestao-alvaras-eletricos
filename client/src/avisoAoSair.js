import { useEffect, useRef } from 'react';

// Faz o navegador perguntar antes de fechar ou recarregar a aba quando há algo
// digitado e não salvo. `temPendencia` é uma função: ela só é consultada na
// hora de sair. O texto da pergunta é do próprio navegador.
export function useAvisoAoSair(temPendencia) {
  const consultaRef = useRef(temPendencia);
  useEffect(() => {
    consultaRef.current = temPendencia;
  });

  useEffect(() => {
    function aoSair(e) {
      if (!consultaRef.current()) return;
      e.preventDefault();
      e.returnValue = true; // navegadores mais antigos só olham este campo
    }
    window.addEventListener('beforeunload', aoSair);
    return () => window.removeEventListener('beforeunload', aoSair);
  }, []);
}
