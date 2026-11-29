/// <reference types="nativewind/types" />

declare global {
  var __memoirlyTables: {
    entries: Map<string, Record<string, unknown>>;
    outbox: Map<string, Record<string, unknown>>;
  };
}

declare module 'react-native-libsodium' {
  export const crypto_pwhash_SALTBYTES: number;
  export const crypto_pwhash_ALG_ARGON2ID13: number;
  export function crypto_pwhash(
    keyLength: number,
    password: string | Uint8Array,
    salt: Uint8Array,
    opsLimit: number,
    memLimit: number,
    algorithm: number,
    outputFormat?: string,
  ): Uint8Array;
  export function randombytes_buf(length: number): Uint8Array;
}

declare module 'react-native-quick-crypto' {
  interface Cipher {
    setAAD(data: Uint8Array): void;
    update(data: Uint8Array): Uint8Array;
    final(): Uint8Array;
    getAuthTag(): Uint8Array;
  }
  interface Decipher {
    setAAD(data: Uint8Array): void;
    setAuthTag(tag: Uint8Array): void;
    update(data: Uint8Array): Uint8Array;
    final(): Uint8Array;
  }
  const QuickCrypto: {
    getRandomValues<T extends Uint8Array>(array: T): T;
    createCipheriv(
      algorithm: string,
      key: Uint8Array,
      iv: Uint8Array,
      options?: { authTagLength?: number },
    ): Cipher;
    createDecipheriv(
      algorithm: string,
      key: Uint8Array,
      iv: Uint8Array,
      options?: { authTagLength?: number },
    ): Decipher;
    hkdfSync(
      digest: string,
      ikm: Uint8Array,
      salt: Uint8Array,
      info: Uint8Array,
      length: number,
    ): ArrayBuffer;
  };
  export default QuickCrypto;
}
