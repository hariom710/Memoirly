import { describe, expect, it } from 'vitest';
import {
  MAX_BACKUP_BYTES,
  parseBackup,
  previewImport,
  type BackupEntry,
} from '../src/lib/backup.js';

const backup = {
  app: 'memoirly',
  kind: 'encrypted',
  formatVersion: 1,
  exportedAt: '2026-11-29T12:00:00.000Z',
  username: 'alice',
  envelope: {
    kdf: { m: 65536, t: 3, p: 1, hashLength: 32, salt: 'c2FsdA' },
    wrappedDek: 'ZGVr',
    wrappedDekRecovery: 'cmVjb3Zlcg',
  },
  entries: [
    {
      date: '2026-11-29',
      contentCt: 'Y2lwaGVydGV4dA',
      foodCt: null,
      formatVersion: 1,
      version: 1,
      updatedAt: '2026-11-29T10:00:00.000Z',
    },
  ],
};

const parse = (value: unknown) => parseBackup(JSON.stringify(value), JSON.stringify(value).length);

describe('encrypted backup validation', () => {
  it('accepts a format v1 encrypted backup', () => {
    expect(parse(backup).entries).toHaveLength(1);
  });

  it('rejects a readable (plaintext) export', () => {
    expect(() => parse({ date: '2026-11-29', content: 'readable text', food: '' })).toThrow(
      /Not a Memoirly encrypted backup/,
    );
    expect(() => parse({ ...backup, kind: 'readable' })).toThrow(/Not a Memoirly encrypted backup/);
  });

  it('rejects another format version', () => {
    expect(() => parse({ ...backup, formatVersion: 2 })).toThrow(/Not a Memoirly encrypted backup/);
  });

  it('rejects malformed ciphertext and envelope fields', () => {
    expect(() => parse({ ...backup, entries: [{ ...backup.entries[0], contentCt: 'not base64!!' }] })).toThrow();
    expect(() => parse({ ...backup, envelope: { ...backup.envelope, wrappedDek: '!!!' } })).toThrow();
  });

  it('rejects invalid JSON and oversized files', () => {
    expect(() => parseBackup('{oops', 5)).toThrow(/not a valid JSON/);
    expect(() => parseBackup('{}', MAX_BACKUP_BYTES + 1)).toThrow(/too large/);
  });
});

describe('import preview', () => {
  const entries: BackupEntry[] = [
    { ...backup.entries[0] },
    {
      date: '2026-11-28',
      contentCt: 'b3RoZXI',
      foodCt: null,
      formatVersion: 1,
      version: 2,
      updatedAt: '2026-11-28T10:00:00.000Z',
    },
  ];

  it('counts added, changed and newer skipped entries', () => {
    expect(
      previewImport(entries, [
        { date: '2026-11-29', version: 1, updatedAt: '2026-11-29T09:00:00.000Z' },
        { date: '2026-11-28', version: 4, updatedAt: '2026-11-28T12:00:00.000Z' },
      ]),
    ).toEqual({ added: 0, changed: 1, skippedNewer: 1 });

    expect(previewImport(entries, [])).toEqual({ added: 2, changed: 0, skippedNewer: 0 });
  });
});
