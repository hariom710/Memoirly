import {
  DEFAULT_KDF,
  decodeRecoveryKey,
  encodeRecoveryKey,
  generateRecoveryKey,
  getCryptoProvider,
  type CryptoProvider,
} from '@memoirly/crypto';
import { concatBytes, fromBase64Url, toBase64Url } from '@memoirly/crypto/encoding';
import {
  KEY_BYTES,
  SALT_BYTES,
  VAULT_ID_BYTES,
  type Entry,
  type UnlockedKeys,
  type VaultHeader,
} from './constants.js';
import {
  decodeRecord,
  decodeWrappedBlob,
  encodeRecord,
  recordAad,
  validateHeader,
} from './format.js';
import type { VaultStore } from './store.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const datePattern = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDate(date: string): boolean {
  if (!datePattern.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

async function wrap(provider: CryptoProvider, key: unknown, raw: Uint8Array): Promise<string> {
  const iv = provider.randomBytes(12);
  return toBase64Url(concatBytes(new Uint8Array([1]), iv, await provider.encrypt(key, iv, raw)));
}

async function unwrap(provider: CryptoProvider, key: unknown, blob: string): Promise<Uint8Array> {
  const { iv, ciphertext } = decodeWrappedBlob(blob);
  return provider.decrypt(key, iv, ciphertext);
}

async function deriveKeys(
  provider: CryptoProvider,
  dekRaw: Uint8Array,
  vaultId: Uint8Array,
): Promise<UnlockedKeys> {
  const deriveRaw = (label: string) =>
    provider.hkdfSha256(dekRaw, new Uint8Array(0), encoder.encode(`memoirly/vault/${label}/v1`), KEY_BYTES);
  const [contentRaw, foodRaw, metadataRaw, idSubkey] = await Promise.all([
    deriveRaw('content'),
    deriveRaw('food'),
    deriveRaw('metadata'),
    deriveRaw('ids'),
  ]);
  const [content, food, metadata] = await Promise.all([
    provider.importAesGcmKey(contentRaw, false),
    provider.importAesGcmKey(foodRaw, false),
    provider.importAesGcmKey(metadataRaw, false),
  ]);
  return { vaultId, content, food, metadata, idSubkey };
}

function strongPassword(password: string): void {
  if (typeof password !== 'string' || password.length < 12) {
    throw new Error('Password must be at least 12 characters');
  }
}

export class Vault {
  private keys: UnlockedKeys | null;
  private dekRaw: Uint8Array | null;
  private currentHeader: VaultHeader;

  constructor(
    readonly store: VaultStore,
    header: VaultHeader,
    keys: UnlockedKeys,
    dekRaw: Uint8Array,
    private readonly provider: CryptoProvider,
  ) {
    this.currentHeader = header;
    this.keys = keys;
    this.dekRaw = dekRaw.slice();
  }

  get header(): VaultHeader {
    return this.currentHeader;
  }

  private unlocked(): UnlockedKeys {
    if (!this.keys) throw new Error('Vault is locked');
    return this.keys;
  }

  lock(): void {
    this.keys = null;
    this.dekRaw = null;
  }

  async recordId(date: string): Promise<string> {
    if (!isValidDate(date)) throw new Error('Invalid date');
    const keys = this.unlocked();
    const raw = await this.provider.hkdfSha256(
      keys.idSubkey,
      keys.vaultId,
      encoder.encode(`memoirly/record/${date}/v1`),
      KEY_BYTES,
    );
    return toBase64Url(raw);
  }

  async readEntry(date: string): Promise<Entry | null> {
    const id = await this.recordId(date);
    const bytes = await this.store.getRecord(id);
    if (!bytes) return null;
    const keys = this.unlocked();
    const { iv, ciphertext } = decodeRecord(bytes);
    const plain = await this.provider.decrypt(keys.content, iv, ciphertext, recordAad(keys.vaultId, fromBase64Url(id)));
    return JSON.parse(decoder.decode(plain)) as Entry;
  }

  async writeEntry(date: string, content: string, food: string, updatedAt = new Date().toISOString()): Promise<void> {
    const keys = this.unlocked();
    const id = await this.recordId(date);
    const iv = this.provider.randomBytes(12);
    const plaintext = encoder.encode(JSON.stringify({ date, content, food, updatedAt } satisfies Entry));
    const ciphertext = await this.provider.encrypt(keys.content, iv, plaintext, recordAad(keys.vaultId, fromBase64Url(id)));
    await this.store.putRecord(id, encodeRecord(iv, ciphertext));
  }

  async deleteEntry(date: string): Promise<void> {
    await this.store.deleteRecord(await this.recordId(date));
  }

  async listDates(): Promise<string[]> {
    const ids = await this.store.listRecordIds();
    const dates: string[] = [];
    for (const id of ids) {
      const bytes = await this.store.getRecord(id);
      if (!bytes) continue;
      const keys = this.unlocked();
      const { iv, ciphertext } = decodeRecord(bytes);
      const plain = await this.provider.decrypt(keys.content, iv, ciphertext, recordAad(keys.vaultId, fromBase64Url(id)));
      dates.push((JSON.parse(decoder.decode(plain)) as Entry).date);
    }
    return dates.sort();
  }

  async changePassword(currentPassword: string, nextPassword: string): Promise<void> {
    strongPassword(nextPassword);
    const keys = this.unlocked();
    const dekRaw = this.dekRaw;
    if (!dekRaw) throw new Error('Vault is locked');
    const current = this.header.kdf;
    const currentKek = await this.provider.importAesGcmKey(
      await this.provider.argon2id(currentPassword, fromBase64Url(current.salt), current),
      false,
    );
    try {
      const { iv, ciphertext } = decodeWrappedBlob(this.currentHeader.wrappedDek);
      await this.provider.decrypt(currentKek, iv, ciphertext);
    } catch {
      throw new Error('Current password is incorrect');
    }
    const salt = toBase64Url(this.provider.randomBytes(SALT_BYTES));
    const nextKek = await this.provider.importAesGcmKey(
      await this.provider.argon2id(nextPassword, fromBase64Url(salt), current),
      false,
    );
    const header: VaultHeader = {
      ...this.header,
      kdf: { ...current, salt },
      wrappedDek: await wrap(this.provider, nextKek, dekRaw),
    };
    await this.store.putHeader(validateHeader(header));
    this.currentHeader = header;
    void keys;
  }

  /** Raw bytes for the backup format; still ciphertext, no keys involved. */
  async encryptedRecord(id: string): Promise<Uint8Array | null> {
    return this.store.getRecord(id);
  }

  async encryptEntryForStore(
    date: string,
    content: string,
    food: string,
    updatedAt: string,
  ): Promise<{ id: string; bytes: Uint8Array }> {
    const keys = this.unlocked();
    const id = await this.recordId(date);
    const iv = this.provider.randomBytes(12);
    const plaintext = encoder.encode(JSON.stringify({ date, content, food, updatedAt } satisfies Entry));
    const ciphertext = await this.provider.encrypt(keys.content, iv, plaintext, recordAad(keys.vaultId, fromBase64Url(id)));
    return { id, bytes: encodeRecord(iv, ciphertext) };
  }

  /** Manifest is sealed under the metadata key; AES-GCM authenticates the header. */
  async exportBackup(): Promise<string> {
    const keys = this.unlocked();
    const ids = (await this.store.listRecordIds()).sort();
    const records: Record<string, string> = {};
    for (const id of ids) {
      const bytes = await this.store.getRecord(id);
      if (bytes) records[id] = toBase64Url(bytes);
    }
    const iv = this.provider.randomBytes(12);
    const manifest = encoder.encode(
      JSON.stringify({ vaultId: this.currentHeader.vaultId, ids }),
    );
    const aad = concatBytes(new Uint8Array([1]), keys.vaultId);
    const sealed = await this.provider.encrypt(keys.metadata, iv, manifest, aad);
    return JSON.stringify({
      app: 'memoirly-desktop',
      kind: 'encrypted',
      formatVersion: 1,
      header: this.currentHeader,
      records,
      integrity: toBase64Url(concatBytes(new Uint8Array([1]), iv, sealed)),
    });
  }

  async regenerateRecoveryKey(): Promise<string> {
    const dekRaw = this.dekRaw;
    if (!dekRaw || !this.keys) throw new Error('Vault is locked');
    const raw = generateRecoveryKey(this.provider);
    const recoveryKek = await this.provider.importAesGcmKey(raw, false);
    const header: VaultHeader = {
      ...this.header,
      wrappedDekRecovery: await wrap(this.provider, recoveryKek, dekRaw),
    };
    await this.store.putHeader(validateHeader(header));
    this.currentHeader = header;
    return encodeRecoveryKey(raw);
  }
}

export async function createVault(
  store: VaultStore,
  password: string,
  provider: CryptoProvider = getCryptoProvider(),
): Promise<{ vault: Vault; recoveryKey: string }> {
  strongPassword(password);
  if (await store.getHeader()) throw new Error('A vault already exists in this store');
  const vaultId = provider.randomBytes(VAULT_ID_BYTES);
  const salt = provider.randomBytes(SALT_BYTES);
  const dekRaw = provider.randomBytes(KEY_BYTES);
  const recoveryRaw = generateRecoveryKey(provider);
  const [kek, recoveryKek] = await Promise.all([
    provider.importAesGcmKey(await provider.argon2id(password, salt, DEFAULT_KDF), false),
    provider.importAesGcmKey(recoveryRaw, false),
  ]);
  const header: VaultHeader = {
    formatVersion: 1,
    vaultId: toBase64Url(vaultId),
    kdf: { ...DEFAULT_KDF, salt: toBase64Url(salt) },
    wrappedDek: await wrap(provider, kek, dekRaw),
    wrappedDekRecovery: await wrap(provider, recoveryKek, dekRaw),
  };
  await store.putHeader(validateHeader(header));
  return {
    vault: new Vault(store, header, await deriveKeys(provider, dekRaw, vaultId), dekRaw, provider),
    recoveryKey: encodeRecoveryKey(recoveryRaw),
  };
}

export async function openHeader(
  header: VaultHeader,
  secret: string,
  kind: 'password' | 'recovery',
  provider: CryptoProvider,
): Promise<{ keys: UnlockedKeys; dekRaw: Uint8Array }> {
  validateHeader(header);
  const wrapped = kind === 'password' ? header.wrappedDek : header.wrappedDekRecovery;
  const key =
    kind === 'password'
      ? await provider.importAesGcmKey(
          await provider.argon2id(secret, fromBase64Url(header.kdf.salt), header.kdf),
          false,
        )
      : await provider.importAesGcmKey(decodeRecoveryKey(secret), false);
  const dekRaw = await unwrap(provider, key, wrapped);
  if (dekRaw.length !== KEY_BYTES) throw new Error('Invalid data key');
  return { keys: await deriveKeys(provider, dekRaw, fromBase64Url(header.vaultId)), dekRaw };
}

async function unlock(
  store: VaultStore,
  secret: string,
  provider: CryptoProvider,
  kind: 'password' | 'recovery',
): Promise<Vault> {
  const header = await store.getHeader();
  if (!header) throw new Error('No vault found');
  const { keys, dekRaw } = await openHeader(header, secret, kind, provider);
  return new Vault(store, header, keys, dekRaw, provider);
}

export const unlockWithPassword = (
  store: VaultStore,
  password: string,
  provider: CryptoProvider = getCryptoProvider(),
): Promise<Vault> => unlock(store, password, provider, 'password');

export const unlockWithRecoveryKey = (
  store: VaultStore,
  recoveryKey: string,
  provider: CryptoProvider = getCryptoProvider(),
): Promise<Vault> => unlock(store, recoveryKey, provider, 'recovery');
