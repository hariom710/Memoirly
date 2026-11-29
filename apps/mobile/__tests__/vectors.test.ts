import { createNodeProvider } from '@memoirly/crypto/node-provider';
import { fromHex, toHex, vector } from '../../../packages/crypto/test/vectors';

describe('shared vectors in the mobile toolchain', () => {
  it('derives the same bytes and decrypts Node-produced ciphertext', async () => {
    const provider = createNodeProvider();
    const keyRaw = await provider.hkdfSha256(
      fromHex(vector.dek),
      new Uint8Array(0),
      new TextEncoder().encode('memoirly/content/v1'),
      32,
    );
    expect(toHex(keyRaw)).toBe(vector.contentKey);
    const key = await provider.importAesGcmKey(keyRaw, false);
    const plain = await provider.decrypt(key, fromHex(vector.iv), fromHex(vector.ciphertext));
    expect(new TextDecoder().decode(plain)).toBe('cross-platform vector');
  });
});
