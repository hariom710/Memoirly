import { argon2id } from 'hash-wasm';
import { bufferSource } from './encoding.js';
import type { CryptoProvider } from './provider.js';

/** Reference provider for tests only. Not used by the web app or the native app. */
export function createNodeProvider(): CryptoProvider {
  return {
    name: 'node-reference',
    randomBytes: (length) => crypto.getRandomValues(new Uint8Array(length)),
    argon2id: (password, salt, settings) =>
      argon2id({
        password,
        salt,
        parallelism: settings.p,
        iterations: settings.t,
        memorySize: settings.m,
        hashLength: settings.hashLength,
        outputType: 'binary',
      }),
    importAesGcmKey: async (raw, extractable = false) =>
      crypto.subtle.importKey('raw', bufferSource(raw), { name: 'AES-GCM' }, extractable, [
        'encrypt',
        'decrypt',
      ]),
    encrypt: (key, iv, plaintext, aad) =>
      crypto.subtle.encrypt(
        {
          name: 'AES-GCM',
          iv: bufferSource(iv),
          ...(aad && aad.length > 0 ? { additionalData: bufferSource(aad) } : {}),
        },
        key as CryptoKey,
        bufferSource(plaintext),
      ).then((value) => new Uint8Array(value)),
    decrypt: (key, iv, ciphertext, aad) =>
      crypto.subtle.decrypt(
        {
          name: 'AES-GCM',
          iv: bufferSource(iv),
          ...(aad && aad.length > 0 ? { additionalData: bufferSource(aad) } : {}),
        },
        key as CryptoKey,
        bufferSource(ciphertext),
      ).then((value) => new Uint8Array(value)),
    hkdfSha256: async (ikm, salt, info, length) => {
      const baseKey = await crypto.subtle.importKey('raw', bufferSource(ikm), 'HKDF', false, [
        'deriveBits',
      ]);
      const bits = await crypto.subtle.deriveBits(
        { name: 'HKDF', hash: 'SHA-256', salt: bufferSource(salt), info: bufferSource(info) },
        baseKey,
        length * 8,
      );
      return new Uint8Array(bits);
    },
    sha256: async (data) => new Uint8Array(await crypto.subtle.digest('SHA-256', bufferSource(data))),
  };
}
