import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { setupPwa } from './lib/platform/pwa';
import { setupTelegramSafeArea } from './lib/platform/telegramMiniApp';

setupTelegramSafeArea();
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if (import.meta.env.PROD) setupPwa();
