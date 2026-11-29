import { crypto_pwhash, crypto_pwhash_ALG_ARGON2ID13 } from 'react-native-libsodium';
import QuickCrypto from 'react-native-quick-crypto';
import type { CryptoProvider } from '@memoirly/crypto';

/** Native modules only. KDF parameters always come from the server envelope. */
export function createNativeProvider(): CryptoProvider {
  return {
    name: 'native',
    randomBytes: (length) => QuickCrypto.getRandomValues(new Uint8Array(length)),
    argon2id: async (password, salt, settings) => {
      // libsodium fixes parallelism at 1; the server's p is 1. m is KiB -> bytes.
      if (settings.p !== 1) throw new Error('libsodium supports parallelism=1 only');
      if (salt.length !== 16) throw new Error('libsodium requires a 16-byte Argon2 salt');
      const result = crypto_pwhash(
        settings.hashLength,
        password,
        salt,
        settings.t,
        settings.m * 1024,
        crypto_pwhash_ALG_ARGON2ID13, // Argon2 version 0x13
      );
      return new Uint8Array(result);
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
