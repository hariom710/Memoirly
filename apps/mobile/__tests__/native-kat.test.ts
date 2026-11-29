import { crypto_pwhash } from 'react-native-libsodium';
import { argon2Kat, fromHex } from '../../../packages/crypto/test/vectors';
import { createNativeProvider } from '../src/lib/crypto/native-provider.js';

describe('native provider Argon2id parameter mapping', () => {
  it('calls libsodium with the exact server parameters and returns the KAT bytes', async () => {
    (crypto_pwhash as jest.Mock).mockReturnValueOnce(fromHex(argon2Kat.expected));
    const output = await createNativeProvider().argon2id(
      argon2Kat.password,
      fromHex(argon2Kat.salt),
      argon2Kat.kdf,
    );
    expect(output).toEqual(fromHex(argon2Kat.expected));
    expect(crypto_pwhash).toHaveBeenCalledWith(
      32,
      argon2Kat.password,
      fromHex(argon2Kat.salt),
      3,
      65536 * 1024,
      expect.any(Number), // crypto_pwhash_ALG_ARGON2ID13
    );
  });

  it('refuses parameters libsodium cannot express', async () => {
    const provider = createNativeProvider();
    await expect(
      provider.argon2id('pw', fromHex(argon2Kat.salt), { ...argon2Kat.kdf, p: 2 }),
    ).rejects.toThrow('parallelism=1');
    await expect(
      provider.argon2id('pw', new Uint8Array(8), argon2Kat.kdf),
    ).rejects.toThrow('16-byte');
  });
});
