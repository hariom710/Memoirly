import { invoke } from '@tauri-apps/api/core';
import { fromBase64Url } from '@memoirly/crypto/encoding';
import { parseHeader, validateHeader } from '@memoirly/vault';
import type { LocalStore } from '../../web/src/lib/data-source.js';
import type { StoreOp, VaultHeader } from '@memoirly/vault/store';

/** Tauri-backed store. Rust sees opaque bytes only — never keys or plaintext. */
export class TauriVaultStore implements LocalStore {
  async getHeader(): Promise<VaultHeader | null> {
    const raw = await invoke<string | null>('blob_read', { name: 'header' });
    return raw ? parseHeader(new TextDecoder().decode(fromBase64Url(raw))) : null;
  }

  async putHeader(header: VaultHeader): Promise<void> {
    const bytes = new TextEncoder().encode(JSON.stringify(validateHeader(header)));
    await invoke('blob_write', { name: 'header', bytes: [...bytes] });
  }

  async getRecord(id: string): Promise<Uint8Array | null> {
    const raw = await invoke<number[] | null>('blob_read', { name: `record-${id}` });
    return raw ? Uint8Array.from(raw) : null;
  }

  async putRecord(id: string, bytes: Uint8Array): Promise<void> {
    await invoke('blob_write', { name: `record-${id}`, bytes: [...bytes] });
  }

  async deleteRecord(id: string): Promise<void> {
    await invoke('blob_delete', { name: `record-${id}` });
  }

  async listRecordIds(): Promise<string[]> {
    const names = await invoke<string[]>('blob_list');
    return names.filter((n: string) => n.startsWith('record-')).map((n) => n.slice(7)).sort();
  }

  async batch(ops: StoreOp[]): Promise<void> {
    const mapped = ops.map((op) => {
      if (op.type === 'putHeader') {
        return { op: 'put', name: 'header', bytes: [...new TextEncoder().encode(JSON.stringify(validateHeader(op.header)))] };
      }
      if (op.type === 'putRecord') return { op: 'put', name: `record-${op.id}`, bytes: [...op.bytes] };
      return { op: 'delete', name: `record-${op.id}`, bytes: [] };
    });
    await invoke('blob_batch', { ops: mapped });
  }

  async wipe(): Promise<void> {
    await invoke('vault_clear');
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
