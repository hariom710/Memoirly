import { concatBytes, fromBase64Url, toBase64Url } from './encoding.js';

export const FORMAT_VERSION = 1;
export const IV_BYTES = 12;
export const TAG_BYTES = 16;

/** Wire format: version byte | IV | ciphertext + auth tag, encoded as base64url. */
export function encodeBlob(iv: Uint8Array, ciphertext: Uint8Array): string {
  if (iv.length !== IV_BYTES) throw new Error('Wrong IV length');
  return toBase64Url(concatBytes(new Uint8Array([FORMAT_VERSION]), iv, ciphertext));
}

export function decodeBlob(blob: string): { iv: Uint8Array; ciphertext: Uint8Array } {
  const bytes = fromBase64Url(blob);
  if (bytes[0] !== FORMAT_VERSION) throw new Error(`Unsupported ciphertext version: ${String(bytes[0])}`);
  if (bytes.length < 1 + IV_BYTES + TAG_BYTES) throw new Error('Truncated ciphertext');
  return {
    iv: bytes.slice(1, 1 + IV_BYTES),
    ciphertext: bytes.slice(1 + IV_BYTES),
  };
}
