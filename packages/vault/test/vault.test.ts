import { getCryptoProvider, type CryptoProvider } from '@memoirly/crypto';
import { concatBytes, fromBase64Url, toBase64Url } from '@memoirly/crypto/encoding';
import { describe, expect, it } from 'vitest';
import {
  MAX_BACKUP_BYTES,
  MemoryVaultStore,
  createVault,
  exportReadable,
  importBackup,
  parseBackup,
  previewBackup,
  unlockWithPassword,
  unlockWithRecoveryKey,
  type VaultHeader,
} from '../src/index.js';
import { storeContract } from './contract.js';

const password = 'a-strong-test-password-123';
const nextPassword = 'another-strong-password-456';
const date = '2026-01-15';

async function seeded() {
  const store = new MemoryVaultStore();
  const made = await createVault(store, password);
  await made.vault.writeEntry(date, 'secret diary text', 'secret food');
  return { store, ...made };
}

const blankBlob = toBase64Url(concatBytes(new Uint8Array([1]), new Uint8Array(28)));
const fixtureHeader: VaultHeader = {
  formatVersion: 1,
  vaultId: toBase64Url(new Uint8Array(16)),
  kdf: { m: 65536, t: 3, p: 1, hashLength: 32, salt: toBase64Url(new Uint8Array(16)) },
  wrappedDek: blankBlob,
  wrappedDekRecovery: blankBlob,
};

describe('vault', () => {
  storeContract('memory', () => new MemoryVaultStore(), async () => fixtureHeader);

  it('creates, unlocks and rejects a wrong password', async () => {
    const { store, recoveryKey } = await seeded();
    expect((await store.getHeader())?.vaultId).toBeTruthy();
    expect(recoveryKey.length).toBeGreaterThan(50);
    await expect((await unlockWithPassword(store, password)).readEntry(date)).resolves.toMatchObject({ content: 'secret diary text' });
    await expect(unlockWithPassword(store, 'wrong-password-12345')).rejects.toThrow();
  });

  it('unlocks with the recovery key', async () => {
    const { store, recoveryKey } = await seeded();
    await expect((await unlockWithRecoveryKey(store, recoveryKey)).readEntry(date)).resolves.toMatchObject({
      food: 'secret food',
    });
  });

  it('changes password by rewrapping only, keeping every entry readable', async () => {
    const { store, vault } = await seeded();
    const before = await vault.store.listRecordIds();
    await vault.changePassword(password, nextPassword);
    expect(await vault.store.listRecordIds()).toEqual(before);
    await expect(unlockWithPassword(store, password)).rejects.toThrow();
    await expect((await unlockWithPassword(store, nextPassword)).readEntry(date)).resolves.toMatchObject({ content: 'secret diary text' });
  });

  it('resets the password from a verified recovery key without losing records', async () => {
    const { store, recoveryKey } = await seeded();
    const unlocked = await unlockWithRecoveryKey(store, recoveryKey);
    await unlocked.resetPasswordWithRecoveryKey(recoveryKey, nextPassword);
    unlocked.lock();
    await expect(unlockWithPassword(store, password)).rejects.toThrow();
    const fresh = await unlockWithPassword(store, nextPassword);
    await expect(fresh.readEntry(date)).resolves.toMatchObject({ content: 'secret diary text' });
    await expect((await unlockWithRecoveryKey(store, recoveryKey)).readEntry(date)).resolves.toBeTruthy();
  });

  it('stores the private profile encrypted and scoped to the vault', async () => {
    const { store, vault } = await seeded();
    expect(await vault.readProfile()).toBeNull();
    await vault.saveProfile({ preferredName: 'Asha', interests: ['journal'], onboardingDone: true });
    expect(await vault.readProfile()).toMatchObject({ preferredName: 'Asha', interests: ['journal'] });
    const other = (await createVault(new MemoryVaultStore(), 'another-strong-password-456')).vault;
    expect(await other.readProfile()).toBeNull();
    vault.lock();
    await expect(vault.readProfile()).rejects.toThrow(/locked/i);
    other.lock();
    expect(store.rawSnapshot().header).toBeTruthy();
  });

  it('regenerates the recovery key after unlock', async () => {
    const { store, vault, recoveryKey } = await seeded();
    const fresh = await vault.regenerateRecoveryKey();
    expect(fresh).not.toBe(recoveryKey);
    await expect(unlockWithRecoveryKey(store, recoveryKey)).rejects.toThrow();
    await expect((await unlockWithRecoveryKey(store, fresh)).readEntry(date)).resolves.toBeTruthy();
  });

  it('rejects a tampered header and swapped records', async () => {
    const { store, vault } = await seeded();
    const id = await vault.recordId(date);
    const other = await vault.recordId('2026-01-16');
    const bytes = (await store.getRecord(id))!;
    await store.putRecord(other, bytes);
    await expect(vault.readEntry('2026-01-16')).rejects.toThrow();
    const h = (await store.getHeader())!;
    // Flip a decoded byte in the IV, not the final base64url character: the last
    // character can change without changing the decoded bytes (unused bits).
    const wrapped = fromBase64Url(h.wrappedDek);
    wrapped[1] = wrapped[1]! ^ 1;
    const tampered = { ...h, wrappedDek: toBase64Url(wrapped) };
    await store.putHeader(tampered);
    await expect(unlockWithPassword(store, password)).rejects.toThrow();
  });

  it('stores no plaintext date, text, food or password in raw bytes', async () => {
    const { store } = await seeded();
    const raw = store.rawSnapshot();
    const dump = `${raw.header ?? ''}${[...raw.records.values()].map((v) => new TextDecoder().decode(v)).join('')}`;
    for (const secret of [date, 'secret diary text', 'secret food', password]) {
      expect(dump).not.toContain(secret);
    }
  });

  it('a failed rewrap leaves the header usable', async () => {
    const { store, vault } = await seeded();
    const before = await store.getHeader();
    await expect(vault.changePassword('wrong-password-12345', nextPassword)).rejects.toThrow();
    expect(await store.getHeader()).toEqual(before);
    await expect((await unlockWithPassword(store, password)).readEntry(date)).resolves.toBeTruthy();
  });

  it('locks and clears keys', async () => {
    const { vault } = await seeded();
    vault.lock();
    await expect(vault.listDates()).rejects.toThrow(/locked/);
  });

  it('validates KDF parameters read from the header', async () => {
    const { store } = await seeded();
    const h = (await store.getHeader())!;
    await expect(
      store.putHeader({ ...h, kdf: { ...h.kdf, m: 1024 } }),
    ).rejects.toThrow(/KDF m out of range/);
  });
});

describe('backup', () => {
  it('round-trips into a fresh store with unchanged plaintext', async () => {
    const { vault } = await seeded();
    const backup = parseBackup(await vault.exportBackup(), MAX_BACKUP_BYTES);
    const fresh = new MemoryVaultStore();
    const freshVault = await createVault(fresh, nextPassword);
    expect(await previewBackup(backup, freshVault.vault, password)).toEqual({ added: 1, changed: 0, skippedNewer: 0 });
    expect(await importBackup(backup, freshVault.vault, password)).toEqual({ added: 1, changed: 0, skippedNewer: 0 });
    await expect(freshVault.vault.readEntry(date)).resolves.toMatchObject({ content: 'secret diary text', food: 'secret food' });
    expect(await exportReadable(freshVault.vault)).toHaveLength(1);
  });

  it('rejects tampered, oversized and wrong-version backups', async () => {
    const { vault } = await seeded();
    const text = await vault.exportBackup();
    const parsed = JSON.parse(text) as { records: Record<string, string>; formatVersion: number };
    const ids = Object.keys(parsed.records);
    const recordBytes = fromBase64Url(parsed.records[ids[0]!]!);
    recordBytes[1] = recordBytes[1]! ^ 1;
    const tampered = {
      ...parsed,
      records: { ...parsed.records, [ids[0]!]: toBase64Url(recordBytes) },
    };
    const fresh = (await createVault(new MemoryVaultStore(), nextPassword)).vault;
    await expect(importBackup(parseBackup(JSON.stringify(tampered), MAX_BACKUP_BYTES), fresh, password)).rejects.toThrow();
    expect(() => parseBackup(text, MAX_BACKUP_BYTES + 1)).toThrow(/too large/);
    expect(() => parseBackup(JSON.stringify({ ...parsed, formatVersion: 2 }), MAX_BACKUP_BYTES)).toThrow(/format v1/);
    expect(() => parseBackup('{}', MAX_BACKUP_BYTES)).toThrow(/Not a Memoirly desktop/);
  });

  it('never overwrites a newer saved record', async () => {
    const { vault } = await seeded();
    const backup = parseBackup(await vault.exportBackup(), MAX_BACKUP_BYTES);
    const target = (await createVault(new MemoryVaultStore(), nextPassword)).vault;
    await target.writeEntry(date, 'newer', 'newer', new Date(Date.now() + 10_000).toISOString());
    expect(await previewBackup(backup, target, password)).toMatchObject({ skippedNewer: 1 });
    await importBackup(backup, target, password);
    await expect(target.readEntry(date)).resolves.toMatchObject({ content: 'newer' });
  });
});

describe('provider', () => {
  it('has the expected host primitive surface', () => {
    const provider: CryptoProvider = getCryptoProvider();
    expect(provider.name).toBeTruthy();
    expect(typeof provider.argon2id).toBe('function');
    expect(typeof provider.hkdfSha256).toBe('function');
    expect(typeof provider.encrypt).toBe('function');
  });
});
