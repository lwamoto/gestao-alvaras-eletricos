import React from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource-variable/ibm-plex-sans';
import App from './App.jsx';
import './index.css';

// Acha a <div id="root"> do index.html e pendura o App dentro dela — é o
// ponto de partida de tudo, a primeira linha que roda no navegador.
ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);