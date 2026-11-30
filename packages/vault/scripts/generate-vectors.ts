import type { CryptoProvider } from '@memoirly/crypto';
import { createNodeProvider } from '@memoirly/crypto/node-provider';
import { toBase64Url } from '@memoirly/crypto/encoding';
import { MemoryVaultStore, createVault } from '../src/index.js';

const base = createNodeProvider();
let counter = 0;
const deterministic: CryptoProvider = {
  ...base,
  name: 'deterministic-test',
  randomBytes(length: number) {
    const out = new Uint8Array(length);
    for (let i = 0; i < length; i += 1) out[i] = (counter++ % 251) + 1;
    return out;
  },
};

const store = new MemoryVaultStore();
const { vault, recoveryKey } = await createVault(store, 'vector-password-123', deterministic);
await vault.writeEntry('2026-01-15', 'vector diary text', 'vector food', '2026-01-15T10:00:00.000Z');
const header = (await store.getHeader())!;
const id = (await store.listRecordIds())[0]!;
const record = await vault.encryptedRecord(id);
const backupText = await vault.exportBackup();
const backup = JSON.parse(backupText) as { integrity: string; records: Record<string, string> };

const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
console.log('VAULT_ID=' + header.vaultId);
console.log('SALT=' + header.kdf.salt);
console.log('WRAPPED_DEK=' + header.wrappedDek);
console.log('WRAPPED_DEK_RECOVERY=' + header.wrappedDekRecovery);
console.log('RECOVERY_KEY=' + recoveryKey);
console.log('RECORD_ID=' + id);
console.log('RECORD_HEX=' + hex(record!));
console.log('BACKUP_RECORD_B64URL=' + backup.records[id]);
console.log('BACKUP_INTEGRITY=' + backup.integrity);
console.log('BACKUP_HEADER_B64URL=' + toBase64Url(new TextEncoder().encode(JSON.stringify(header))));
