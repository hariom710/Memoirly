import { describe, expect, it } from 'vitest';
import { createNodeProvider } from '../src/node-provider.js';
import { argon2Kat, fromHex, toHex, vector } from './vectors.js';

describe('fixed cross-platform vector (Node reference provider)', () => {
  const provider = createNodeProvider();

  it('matches the real-parameter Argon2id known-answer vector', async () => {
    const output = await provider.argon2id(
      argon2Kat.password,
      fromHex(argon2Kat.salt),
      argon2Kat.kdf,
    );
    expect(toHex(output)).toBe(argon2Kat.expected);
  });

  it('derives the exact KEK and wrapped DEK', async () => {
    const kekRaw = await provider.argon2id(
      vector.password,
      fromHex(vector.salt),
      vector.kdf,
    );
    expect(toHex(kekRaw)).toBe(vector.kek);
    const kek = await provider.importAesGcmKey(kekRaw, false);
    expect(toHex(await provider.encrypt(kek, fromHex(vector.iv), fromHex(vector.dek)))).toBe(
      vector.wrappedDek,
    );
  });

  it('derives the exact content subkey and ciphertext, with empty AAD', async () => {
    const contentRaw = await provider.hkdfSha256(
      fromHex(vector.dek),
      new Uint8Array(0),
      new TextEncoder().encode('memoirly/content/v1'),
      32,
    );
    expect(toHex(contentRaw)).toBe(vector.contentKey);
    const key = await provider.importAesGcmKey(contentRaw, false);
    const ciphertext = await provider.encrypt(key, fromHex(vector.iv), fromHex(vector.plaintext), new Uint8Array(0));
    expect(toHex(ciphertext)).toBe(vector.ciphertext);
    expect(toHex(await provider.decrypt(key, fromHex(vector.iv), ciphertext, new Uint8Array(0)))).toBe(
      vector.plaintext,
    );
  });

  it('rejects tampered ciphertext', async () => {
    const key = await provider.importAesGcmKey(fromHex(vector.contentKey), false);
    const bytes = fromHex(vector.ciphertext);
    bytes[bytes.length - 1]! ^= 1;
    await expect(provider.decrypt(key, fromHex(vector.iv), bytes)).rejects.toThrow();
  });
});
