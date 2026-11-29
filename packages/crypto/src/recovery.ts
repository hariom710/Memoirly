import type { CryptoProvider } from './provider.js';

/** Crockford base32: unambiguous, case-insensitive, easy to dictate over the phone. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export function generateRecoveryKey(provider: CryptoProvider): Uint8Array {
  return provider.randomBytes(32);
}

export function encodeRecoveryKey(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let encoded = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      encoded += ALPHABET[(value >>> bits) & 31];
    }
  }
  if (bits > 0) encoded += ALPHABET[(value << (5 - bits)) & 31];
  return encoded.match(/.{1,5}/g)?.join('-') ?? '';
}

export function decodeRecoveryKey(key: string): Uint8Array {
  const cleaned = key
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
  if (cleaned.length < 52) throw new Error('Recovery key is too short');

  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of cleaned) {
    const index = ALPHABET.indexOf(char);
    if (index < 0) throw new Error('Invalid recovery key character');
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((value >>> bits) & 0xff);
    }
  }
  if (bytes.length !== 32) throw new Error('Invalid recovery key length');
  return Uint8Array.from(bytes);
}
