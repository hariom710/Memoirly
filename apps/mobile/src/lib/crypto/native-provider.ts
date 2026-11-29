import argon2 from 'react-native-argon2';
import QuickCrypto from 'react-native-quick-crypto';
import type { CryptoProvider } from '@memoirly/crypto';

const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
const unhex = (value: string) => Uint8Array.from(value.match(/.{2}/g) ?? [], (p) => parseInt(p, 16));

/** Native modules only. KDF parameters always come from the server envelope. */
export function createNativeProvider(): CryptoProvider {
  return {
    name: 'native',
    randomBytes: (length) => QuickCrypto.getRandomValues(new Uint8Array(length)),
    argon2id: async (password, salt, settings) => {
      const result = await argon2(password, hex(salt), {
        iterations: settings.t,
        memory: settings.m,
        parallelism: settings.p,
        hashLength: settings.hashLength,
        mode: 'argon2id',
        saltEncoding: 'hex',
      });
      return unhex(result.rawHash);
    },
    importAesGcmKey: async (raw) => raw.slice(),
    encrypt: async (key, iv, plaintext, aad) => {
      const cipher = QuickCrypto.createCipheriv('aes-256-gcm', key as Uint8Array, iv, {
        authTagLength: 16,
      });
      if (aad && aad.length > 0) cipher.setAAD(aad);
      const body = new Uint8Array([...cipher.update(plaintext), ...cipher.final()]);
      return new Uint8Array([...body, ...cipher.getAuthTag()]);
    },
    decrypt: async (key, iv, ciphertext, aad) => {
      const tag = ciphertext.slice(ciphertext.length - 16);
      const body = ciphertext.slice(0, ciphertext.length - 16);
      const decipher = QuickCrypto.createDecipheriv('aes-256-gcm', key as Uint8Array, iv, {
        authTagLength: 16,
      });
      if (aad && aad.length > 0) decipher.setAAD(aad);
      decipher.setAuthTag(tag);
      return new Uint8Array([...decipher.update(body), ...decipher.final()]);
    },
    hkdfSha256: async (ikm, salt, info, length) =>
      new Uint8Array(QuickCrypto.hkdfSync('sha256', ikm, salt, info, length)),
  };
}
