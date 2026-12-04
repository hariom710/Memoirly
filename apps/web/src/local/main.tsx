import { setDefaultCryptoProvider } from '@memoirly/crypto';
import { createWebProvider } from '@memoirly/crypto/web-provider';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../index.css';
import { LocalApp } from './LocalApp.js';
import { installAppearance } from '../lib/appearance.js';

setDefaultCryptoProvider(createWebProvider());
installAppearance();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LocalApp />
  </StrictMode>,
);
