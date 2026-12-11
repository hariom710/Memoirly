import { invoke } from '@tauri-apps/api/core';
import { parseHeader, validateHeader } from '@memoirly/vault';
import type { LocalStore } from '../../web/src/lib/data-source.js';
import type { StoreOp, VaultHeader } from '@memoirly/vault/store';

/** BlobStore names only allow alphanumerics, '-', '_' and '.'. */
export function blobKey(namespace: string, name: string): string {
  return namespace ? `vault-${namespace}-${name}` : name;
}

/** Rust `Vec<u8>` crosses IPC as a number array, never as base64url text. */
export function decodeHeaderBytes(raw: number[] | null): VaultHeader | null {
  return raw ? parseHeader(new TextDecoder().decode(Uint8Array.from(raw))) : null;
}

/** Tauri-backed store. Rust sees opaque bytes only — never keys or plaintext. */
export class TauriVaultStore implements LocalStore {
  constructor(private readonly namespace = '') {}

  private key(name: string): string {
    return blobKey(this.namespace, name);
  }

  async getHeader(): Promise<VaultHeader | null> {
    const raw = await invoke<number[] | null>('blob_read', { name: this.key('header') });
    return decodeHeaderBytes(raw);
  }

  async putHeader(header: VaultHeader): Promise<void> {
    const bytes = new TextEncoder().encode(JSON.stringify(validateHeader(header)));
    await invoke('blob_write', { name: this.key('header'), bytes: [...bytes] });
  }

  async getRecord(id: string): Promise<Uint8Array | null> {
    const raw = await invoke<number[] | null>('blob_read', { name: this.key(`record-${id}`) });
    return raw ? Uint8Array.from(raw) : null;
  }

  async putRecord(id: string, bytes: Uint8Array): Promise<void> {
    await invoke('blob_write', { name: this.key(`record-${id}`), bytes: [...bytes] });
  }

  async deleteRecord(id: string): Promise<void> {
    await invoke('blob_delete', { name: this.key(`record-${id}`) });
  }

  async listRecordIds(): Promise<string[]> {
    const names = await invoke<string[]>('blob_list');
    const prefix = this.key('record-');
    return names.filter((name) => name.startsWith(prefix)).map((name) => name.slice(prefix.length)).sort();
  }

  async batch(ops: StoreOp[]): Promise<void> {
    const mapped = ops.map((op) => {
      if (op.type === 'putHeader') {
        return { op: 'put', name: this.key('header'), bytes: [...new TextEncoder().encode(JSON.stringify(validateHeader(op.header)))] };
      }
      if (op.type === 'putRecord') return { op: 'put', name: this.key(`record-${op.id}`), bytes: [...op.bytes] };
      return { op: 'delete', name: this.key(`record-${op.id}`), bytes: [] };
    });
    await invoke('blob_batch', { ops: mapped });
  }

  async wipe(): Promise<void> {
    if (!this.namespace) {
      await invoke('vault_clear');
      return;
    }
    const prefix = blobKey(this.namespace, '');
    const names = await invoke<string[]>('blob_list');
    for (const name of names.filter((entry) => entry.startsWith(prefix))) {
      await invoke('blob_delete', { name });
    }
  }

  async saveBackup(bytes: Uint8Array): Promise<void> {
    const { save } = await import('@tauri-apps/plugin-dialog');
    const path = await save({ title: 'Save encrypted backup', defaultPath: 'memoirly-backup.json' });
    if (path) await invoke('backup_save', { path, bytes: [...bytes] });
  }

  async autoBackup(bytes: Uint8Array, retention: number): Promise<void> {
    await invoke('backup_auto_save', { bytes: [...bytes], retention });
  }

  async openBackup(): Promise<Uint8Array | null> {
    const { open } = await import('@tauri-apps/plugin-dialog');
    const path = await open({ title: 'Open encrypted backup', multiple: false, filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (typeof path !== 'string') return null;
    return Uint8Array.from(await invoke<number[]>('backup_open', { path }));
  }
}
