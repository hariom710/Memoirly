import { openDB, type IDBPDatabase } from 'idb';
import { parseHeader, validateHeader, type VaultHeader } from '@memoirly/vault';
import type { StoreOp, VaultStore } from '@memoirly/vault/store';

const DB_NAME = 'memoirly-local';
const HEADER_KEY = 'v';

/**
 * DEV/TEST ONLY. Lets the whole local mode run in a browser without Tauri.
 * Production server-mode builds never import this module.
 */
export class IndexedDbVaultStore implements VaultStore {
  constructor(private readonly db?: IDBPDatabase, private readonly namespace = '') {}

  private async open(): Promise<IDBPDatabase> {
    if (this.db) return this.db;
    return openDB(this.namespace ? `${DB_NAME}-${this.namespace}` : DB_NAME, 1, {
      upgrade(database) {
        if (!database.objectStoreNames.contains('header')) database.createObjectStore('header');
        if (!database.objectStoreNames.contains('records')) database.createObjectStore('records');
      },
    });
  }

  async getHeader(): Promise<VaultHeader | null> {
    const db = await this.open();
    const value = await db.get('header', HEADER_KEY);
    return typeof value === 'string' ? parseHeader(value) : null;
  }

  async putHeader(header: VaultHeader): Promise<void> {
    const db = await this.open();
    await db.put('header', JSON.stringify(validateHeader(header)), HEADER_KEY);
  }

  async getRecord(id: string): Promise<Uint8Array | null> {
    const db = await this.open();
    const value = await db.get('records', id);
    return value instanceof Uint8Array ? value.slice() : null;
  }

  async putRecord(id: string, bytes: Uint8Array): Promise<void> {
    const db = await this.open();
    await db.put('records', bytes.slice(), id);
  }

  async deleteRecord(id: string): Promise<void> {
    const db = await this.open();
    await db.delete('records', id);
  }

  async listRecordIds(): Promise<string[]> {
    const db = await this.open();
    const keys = await db.getAllKeys('records');
    return keys.map(String).sort();
  }

  async batch(ops: StoreOp[]): Promise<void> {
    // Validate everything before touching IndexedDB so a bad op cannot leave a partial batch.
    for (const op of ops) if (op.type === 'putHeader') validateHeader(op.header);
    const db = await this.open();
    const tx = db.transaction(['header', 'records'], 'readwrite');
    for (const op of ops) {
      if (op.type === 'putHeader') await tx.objectStore('header').put(JSON.stringify(op.header), HEADER_KEY);
      else if (op.type === 'putRecord') await tx.objectStore('records').put(op.bytes.slice(), op.id);
      else await tx.objectStore('records').delete(op.id);
    }
    await tx.done;
  }

  async wipe(): Promise<void> {
    const db = await this.open();
    const tx = db.transaction(['header', 'records'], 'readwrite');
    await tx.objectStore('header').clear();
    await tx.objectStore('records').clear();
    await tx.done;
  }
}
