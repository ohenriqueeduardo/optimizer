import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { OverlayHud } from './components/OverlayHud';
import { TrayHud } from './components/TrayHud';
import './index.css';

const params = new URLSearchParams(window.location.search);
const isOverlayMode = params.get('overlay') === '1';
const isTrayHudMode = params.get('tray') === '1';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {isOverlayMode ? <OverlayHud /> : isTrayHudMode ? <TrayHud /> : <App />}
  </React.StrictMode>
);
