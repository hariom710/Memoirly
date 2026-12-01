import { setDefaultCryptoProvider } from '@memoirly/crypto';
import { createWebProvider } from '@memoirly/crypto/web-provider';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { TauriVaultStore } from '@memoirly/desktop/store';
import { LocalApp } from '../local/LocalApp.js';
import '../index.css';

setDefaultCryptoProvider(createWebProvider());

const store = new TauriVaultStore();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LocalApp store={store} autoBackup={(bytes, retention) => store.autoBackup(bytes, retention)} />
  </StrictMode>,
);
