import React from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import './fonts.css';
import './index.css';
import './site.css';
import App from './App';

// HashRouter: o esboço abre igual no GitHub Pages, em qualquer subpasta e direto do zip (file://).
ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
  </React.StrictMode>,
);
