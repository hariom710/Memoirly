import type { VaultHeader } from './constants.js';
import { parseHeader, validateHeader } from './format.js';

export type { VaultHeader } from './constants.js';

export type StoreOp =
  | { type: 'putRecord'; id: string; bytes: Uint8Array }
  | { type: 'deleteRecord'; id: string }
  | { type: 'putHeader'; header: VaultHeader };

/** Every implementation must pass the same contract suite in test/contract.ts. */
export interface VaultStore {
  getHeader(): Promise<VaultHeader | null>;
  putHeader(header: VaultHeader): Promise<void>;
  getRecord(id: string): Promise<Uint8Array | null>;
  putRecord(id: string, bytes: Uint8Array): Promise<void>;
  deleteRecord(id: string): Promise<void>;
  listRecordIds(): Promise<string[]>;
  /** All operations commit together or none do. */
  batch(ops: StoreOp[]): Promise<void>;
}

/** In-memory reference store, also used by the contract suite. */
export class MemoryVaultStore implements VaultStore {
  private header: string | null = null;
  private records = new Map<string, Uint8Array>();

  async getHeader(): Promise<VaultHeader | null> {
    return this.header ? parseHeader(this.header) : null;
  }

  async putHeader(header: VaultHeader): Promise<void> {
    validateHeader(header);
    this.header = JSON.stringify(header);
  }

  async getRecord(id: string): Promise<Uint8Array | null> {
    return this.records.get(id)?.slice() ?? null;
  }

  async putRecord(id: string, bytes: Uint8Array): Promise<void> {
    this.records.set(id, bytes.slice());
  }

  async deleteRecord(id: string): Promise<void> {
    this.records.delete(id);
  }

  async listRecordIds(): Promise<string[]> {
    return [...this.records.keys()].sort();
  }

  async batch(ops: StoreOp[]): Promise<void> {
    // Stage everything first; a failure leaves the committed state untouched.
    const nextHeader = this.header;
    const nextRecords = new Map(this.records);
    let stagedHeader = nextHeader;
    for (const op of ops) {
      if (op.type === 'putHeader') {
        validateHeader(op.header);
        stagedHeader = JSON.stringify(op.header);
      } else if (op.type === 'putRecord') {
        nextRecords.set(op.id, op.bytes.slice());
      } else {
        nextRecords.delete(op.id);
      }
    }
    this.header = stagedHeader;
    this.records = nextRecords;
  }

  /** Test helper: simulates account/vault deletion. */
  async wipe(): Promise<void> {
    this.header = null;
    this.records.clear();
  }

  /** Test helper: raw bytes for plaintext scans. */
  rawSnapshot(): { header: string | null; records: Map<string, Uint8Array> } {
    return { header: this.header, records: new Map([...this.records].map(([k, v]) => [k, v.slice()])) };
  }
}
