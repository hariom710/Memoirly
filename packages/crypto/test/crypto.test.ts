import { describe, expect, it } from 'vitest';
import {
  createVault,
  decryptString,
  encodeRecoveryKey,
  encryptString,
  FORMAT_VERSION,
  fromBase64Url,
  rewrapFromRecovery,
  rewrapRecoveryKey,
  rewrapVault,
  toBase64Url,
  unlockVault,
  unlockWithRecovery,
} from '../src/index.js';

const password = 'correct horse battery staple';

describe('encoding', () => {
  it('round-trips arbitrary bytes', () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 251, 255]);
    expect(fromBase64Url(toBase64Url(bytes))).toEqual(bytes);
  });
});

describe('vault', () => {
  it('encrypts and decrypts with the right password', async () => {
    const { envelope, keys } = await createVault(password);
    const blob = await encryptString(keys.content, 'secret diary text 🗝️');
    expect(await decryptString((await unlockVault(password, envelope)).content, blob)).toBe(
      'secret diary text 🗝️',
    );
  });

  it('rejects the wrong password', async () => {
    const { envelope } = await createVault(password);
    await expect(unlockVault('wrong password', envelope)).rejects.toThrow();
  });

  it('recovers with the one-time recovery key', async () => {
    const { envelope, recoveryKey, keys } = await createVault(password);
    const blob = await encryptString(keys.food, 'pizza');
    expect(await decryptString((await unlockWithRecovery(recoveryKey, envelope)).food, blob)).toBe('pizza');
    expect(encodeRecoveryKey(fromBase64Url(toBase64Url(new Uint8Array(32))))).toHaveLength(62);
  });

  it('detects tampering', async () => {
    const { keys } = await createVault(password);
    const blob = await encryptString(keys.content, 'do not change me');
    const bytes = fromBase64Url(blob);
    bytes[bytes.length - 1]! ^= 1;
    await expect(decryptString(keys.content, toBase64Url(bytes))).rejects.toThrow();
  });

  it('keeps ciphertext readable after a password change', async () => {
    const { envelope, keys } = await createVault(password);
    const blob = await encryptString(keys.content, 'survives rewrap');
    const next = await rewrapVault(password, 'new password', envelope);
    expect(await decryptString(next.keys.content, blob)).toBe('survives rewrap');
    await expect(unlockVault(password, next.envelope)).rejects.toThrow();
    expect(await decryptString((await unlockVault('new password', next.envelope)).content, blob)).toBe(
      'survives rewrap',
    );
  });

  it('rewraps from a recovery key to a new password without losing records or recovery', async () => {
    const { envelope, recoveryKey, keys } = await createVault(password);
    const blob = await encryptString(keys.content, 'survives recovery reset');
    const next = await rewrapFromRecovery(recoveryKey, 'a-brand-new-password-123', envelope);
    expect(next.envelope.wrappedDekRecovery).toBe(envelope.wrappedDekRecovery);
    expect(await decryptString(next.keys.content, blob)).toBe('survives recovery reset');
    await expect(unlockVault(password, next.envelope)).rejects.toThrow();
    expect(await decryptString((await unlockVault('a-brand-new-password-123', next.envelope)).content, blob))
      .toBe('survives recovery reset');
    expect(await decryptString((await unlockWithRecovery(recoveryKey, next.envelope)).content, blob))
      .toBe('survives recovery reset');
  });

  it('rotates the recovery key without touching the password wrap', async () => {
    const { envelope, recoveryKey, keys } = await createVault(password);
    const rotated = await rewrapRecoveryKey(password, envelope);
    const blob = await encryptString(keys.metadata, 'meta');
    expect(await decryptString((await unlockWithRecovery(rotated.recoveryKey, rotated.envelope)).metadata, blob)).toBe('meta');
    expect(rotated.recoveryKey).not.toBe(recoveryKey);
  });

  it('uses purpose-bound subkeys and a versioned blob', async () => {
    const { keys } = await createVault(password);
    const blob = await encryptString(keys.content, 'content only');
    expect(fromBase64Url(blob)[0]).toBe(FORMAT_VERSION);
    await expect(decryptString(keys.food, blob)).rejects.toThrow();
  });
});
