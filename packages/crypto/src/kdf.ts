import { argon2id } from 'hash-wasm';
import { bufferSource, fromBase64Url } from './encoding.js';

export interface KdfSettings {
  m: number;
  t: number;
  p: number;
  hashLength: 32;
}

/** ~64 MB, 3 passes, 1 lane: roughly 0.5-1s on a mid-range phone. */
export const DEFAULT_KDF: KdfSettings = { m: 65536, t: 3, p: 1, hashLength: 32 };

export async function deriveKek(
  password: string,
  salt: string,
  settings: KdfSettings = DEFAULT_KDF,
): Promise<CryptoKey> {
  const raw = await argon2id({
    password,
    salt: fromBase64Url(salt),
    parallelism: settings.p,
    iterations: settings.t,
    memorySize: settings.m,
    hashLength: settings.hashLength,
    outputType: 'binary',
  });
  return crypto.subtle.importKey('raw', bufferSource(raw), { name: 'AES-GCM' }, false, [
    'encrypt',
    'decrypt',
  ]);
}
