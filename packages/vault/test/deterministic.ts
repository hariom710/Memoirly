import type { CryptoProvider } from '@memoirly/crypto';
import { createNodeProvider } from '@memoirly/crypto/node-provider';

/** Deterministic RNG only for fixed test vectors — never used in production. */
export function deterministicProvider(): CryptoProvider {
  const base = createNodeProvider();
  let counter = 0;
  return {
    ...base,
    name: 'deterministic-test',
    randomBytes(length: number) {
      const out = new Uint8Array(length);
      for (let i = 0; i < length; i += 1) out[i] = (counter++ % 251) + 1;
      return out;
    },
  };
}
