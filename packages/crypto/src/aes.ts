import { decodeBlob, encodeBlob, IV_BYTES } from './format.js';
import { getCryptoProvider, type AesGcmKey, type CryptoProvider } from './provider.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

export async function sealWith(
  provider: CryptoProvider,
  key: AesGcmKey,
  plaintext: Uint8Array,
): Promise<string> {
  const iv = provider.randomBytes(IV_BYTES);
  const ciphertext = await provider.encrypt(key, iv, plaintext);
  return encodeBlob(iv, ciphertext);
}

export async function openWith(
  provider: CryptoProvider,
  key: AesGcmKey,
  blob: string,
): Promise<Uint8Array> {
  const { iv, ciphertext } = decodeBlob(blob);
  return provider.decrypt(key, iv, ciphertext);
}

export async function encryptStringWith(
  provider: CryptoProvider,
  key: AesGcmKey,
  plaintext: string,
): Promise<string> {
  return sealWith(provider, key, encoder.encode(plaintext));
}

export async function decryptStringWith(
  provider: CryptoProvider,
  key: AesGcmKey,
  blob: string,
): Promise<string> {
  return decoder.decode(await openWith(provider, key, blob));
}

export const encryptString = (key: AesGcmKey, plaintext: string): Promise<string> =>
  encryptStringWith(getCryptoProvider(), key, plaintext);

export const decryptString = (key: AesGcmKey, blob: string): Promise<string> =>
  decryptStringWith(getCryptoProvider(), key, blob);

export async function encryptJsonWith(provider: CryptoProvider, key: AesGcmKey, value: unknown) {
  return encryptStringWith(provider, key, JSON.stringify(value));
}

export async function decryptJsonWith<T>(provider: CryptoProvider, key: AesGcmKey, blob: string): Promise<T> {
  return JSON.parse(await decryptStringWith(provider, key, blob)) as T;
}

export const encryptJson = (key: AesGcmKey, value: unknown): Promise<string> =>
  encryptJsonWith(getCryptoProvider(), key, value);

export const decryptJson = <T>(key: AesGcmKey, blob: string): Promise<T> =>
  decryptJsonWith<T>(getCryptoProvider(), key, blob);
