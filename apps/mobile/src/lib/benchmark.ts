import { fromBase64Url, DEFAULT_KDF, getCryptoProvider } from '@memoirly/crypto';

/** Run on a real low-end Android device from Settings; never lower params automatically. */
export async function benchmarkArgon2id(): Promise<number> {
  const provider = getCryptoProvider();
  const salt = fromBase64Url('0102030405060708090a0b0c0d0e0f10');
  const start = Date.now();
  await provider.argon2id('benchmark-password', salt, DEFAULT_KDF);
  return Date.now() - start;
}
