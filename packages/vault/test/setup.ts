import { setDefaultCryptoProvider } from '@memoirly/crypto';
import { createNodeProvider } from '@memoirly/crypto/node-provider';

setDefaultCryptoProvider(createNodeProvider());
