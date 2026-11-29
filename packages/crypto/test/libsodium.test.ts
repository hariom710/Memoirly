import { argon2id } from 'hash-wasm';
import sodium from 'libsodium-wrappers-sumo';
import { describe, expect, it } from 'vitest';
import { createNodeProvider } from '../src/node-provider.js';
import { argon2Kat, fromHex, toHex } from './vectors.js';

describe('Argon2id parameter mapping: libsodium vs hash-wasm', () => {
  it('produces byte-identical output at the server parameters', async () => {
    await sodium.ready;
    const salt = fromHex(argon2Kat.salt);
    const hashWasm = await argon2id({
      password: argon2Kat.password,
      salt,
      parallelism: argon2Kat.kdf.p,
      iterations: argon2Kat.kdf.t,
      memorySize: argon2Kat.kdf.m,
      hashLength: argon2Kat.kdf.hashLength,
      outputType: 'binary',
    });
    const libsodium = sodium.crypto_pwhash(
      argon2Kat.kdf.hashLength,
      argon2Kat.password,
      salt,
      argon2Kat.kdf.t, // opslimit
      argon2Kat.kdf.m * 1024, // memlimit in bytes
      sodium.crypto_pwhash_ALG_ARGON2ID13, // Argon2 v0x13
    );
    expect(toHex(hashWasm)).toBe(argon2Kat.expected);
    expect(sodium.to_hex(libsodium)).toBe(argon2Kat.expected);
  });

  it('the node provider agrees too', async () => {
    const provider = createNodeProvider();
    const output = await provider.argon2id(
      argon2Kat.password,
      fromHex(argon2Kat.salt),
      argon2Kat.kdf,
    );
    expect(toHex(output)).toBe(argon2Kat.expected);
  });
});
