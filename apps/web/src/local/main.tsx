import { setDefaultCryptoProvider } from '@memoirly/crypto';
import { createWebProvider } from '@memoirly/crypto/web-provider';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../index.css';
import { LocalApp } from './LocalApp.js';

setDefaultCryptoProvider(createWebProvider());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LocalApp />
  </StrictMode>,
);
