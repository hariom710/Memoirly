import { bufferSource, randomBytes } from './encoding.js';
import { decodeBlob, encodeBlob, IV_BYTES } from './format.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

export async function encryptString(key: CryptoKey, plaintext: string): Promise<string> {
  const iv = randomBytes(IV_BYTES);
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: bufferSource(iv) }, key, bufferSource(encoder.encode(plaintext)));
  return encodeBlob(iv, new Uint8Array(ciphertext));
}

export async function decryptString(key: CryptoKey, blob: string): Promise<string> {
  const { iv, ciphertext } = decodeBlob(blob);
  const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bufferSource(iv) }, key, bufferSource(ciphertext));
  return decoder.decode(plaintext);
}

export async function encryptJson(key: CryptoKey, value: unknown): Promise<string> {
  return encryptString(key, JSON.stringify(value));
}

export async function decryptJson<T>(key: CryptoKey, blob: string): Promise<T> {
  return JSON.parse(await decryptString(key, blob)) as T;
}
