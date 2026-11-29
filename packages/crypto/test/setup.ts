import { setDefaultCryptoProvider } from '../src/index.js';
import { createNodeProvider } from '../src/node-provider.js';

setDefaultCryptoProvider(createNodeProvider());
