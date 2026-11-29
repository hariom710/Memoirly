/// <reference types="nativewind/types" />

declare global {
  var __memoirlyTables: {
    entries: Map<string, Record<string, unknown>>;
    outbox: Map<string, Record<string, unknown>>;
  };
}

declare module 'react-native-argon2' {
  interface Argon2Config {
    iterations?: number;
    memory?: number;
    parallelism?: number;
    hashLength?: number;
    mode?: string;
    saltEncoding?: 'hex' | 'utf8';
  }
  export default function argon2(
    password: string,
    salt: string,
    config: Argon2Config,
  ): Promise<{ rawHash: string; encodedHash: string }>;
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
