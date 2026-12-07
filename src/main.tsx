import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { OverlayHud } from './components/OverlayHud';
import './index.css';

const isOverlayMode = new URLSearchParams(window.location.search).get('overlay') === '1';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {isOverlayMode ? <OverlayHud /> : <App />}
  </React.StrictMode>
);
