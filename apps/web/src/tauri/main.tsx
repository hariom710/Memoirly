import { setDefaultCryptoProvider } from '@memoirly/crypto';
import { createWebProvider } from '@memoirly/crypto/web-provider';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { TauriVaultStore } from '@memoirly/desktop/store';
import { LocalApp } from '../local/LocalApp.js';
import '../index.css';

setDefaultCryptoProvider(createWebProvider());

const storeFactory = (namespace?: string) => new TauriVaultStore(namespace);
const first = storeFactory();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LocalApp store={first} storeFactory={storeFactory} autoBackup={(bytes, retention) => first.autoBackup(bytes, retention)} />
  </StrictMode>,
);
