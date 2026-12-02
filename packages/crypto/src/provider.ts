import type { KdfSettings } from './kdf.js';

/** Opaque platform key: CryptoKey on web/Node, a quick-crypto key object on native. */
export type AesGcmKey = unknown;

export interface CryptoProvider {
  readonly name: string;
  randomBytes(length: number): Uint8Array;
  argon2id(password: string, salt: Uint8Array, settings: KdfSettings): Promise<Uint8Array>;
  importAesGcmKey(raw: Uint8Array, extractable?: boolean): Promise<AesGcmKey>;
  encrypt(
    key: AesGcmKey,
    iv: Uint8Array,
    plaintext: Uint8Array,
    aad?: Uint8Array,
  ): Promise<Uint8Array>;
  decrypt(
    key: AesGcmKey,
    iv: Uint8Array,
    ciphertext: Uint8Array,
    aad?: Uint8Array,
  ): Promise<Uint8Array>;
  hkdfSha256(ikm: Uint8Array, salt: Uint8Array, info: Uint8Array, length: number): Promise<Uint8Array>;
  /** SHA-256 digest, used for integrity hashes on private content. */
  sha256(data: Uint8Array): Promise<Uint8Array>;
}

let defaultProvider: CryptoProvider | undefined;

export function setDefaultCryptoProvider(provider: CryptoProvider): void {
  defaultProvider = provider;
}

export function getCryptoProvider(): CryptoProvider {
  if (!defaultProvider) throw new Error('No crypto provider configured');
  return defaultProvider;
}
