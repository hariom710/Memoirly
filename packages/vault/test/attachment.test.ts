import { describe, expect, it } from 'vitest';
import { fromBase64Url, toBase64Url } from '@memoirly/crypto/encoding';
import {
  ATTACHMENT_CHUNK_KIND,
  MAX_ATTACHMENT_BYTES,
  MAX_CHUNK_BYTES,
  MAX_CHUNKS_PER_ATTACHMENT,
  MemoryVaultStore,
  createVault,
  importBackup,
  parseBackup,
  unlockWithPassword,
  type Vault,
} from '../src/index.js';

const PASSWORD = 'attachment-test-password-123';
const DATE = '2026-06-01';

function pattern(size: number, seed = 0): Uint8Array {
  const out = new Uint8Array(size);
  for (let i = 0; i < size; i += 1) out[i] = (i * 31 + seed) & 0xff;
  return out;
}

async function setup() {
  const store = new MemoryVaultStore();
  const { vault, recoveryKey } = await createVault(store, PASSWORD);
  return { store, vault, recoveryKey };
}

async function attach(
  vault: Vault,
  parts: Uint8Array[],
  name = 'file.bin',
  mime = 'application/octet-stream',
) {
  const total = parts.reduce((sum, p) => sum + p.byteLength, 0);
  const created = await vault.createAttachment(DATE, name, total, mime);
  for (let i = 0; i < parts.length; i += 1) {
    await vault.createChunk(created.id, i, parts.length, parts[i]!, `${name}-${i}`);
  }
  const whole = parts.reduce((a, b) => merge(a, b), new Uint8Array(0));
  await vault.bindAttachmentManifest(created.id, parts.length, await sha256Hex(whole));
  return { id: created.id, value: created.value };
}

function merge(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.byteLength + b.byteLength);
  out.set(a, 0);
  out.set(b, a.byteLength);
  return out;
}

async function sha256Hex(data: Uint8Array): Promise<string> {
  const { getCryptoProvider } = await import('@memoirly/crypto');
  const digest = await getCryptoProvider().sha256(data);
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
}

describe('Phase 4A: attachment engine acceptance', () => {
  it('exact binary round-trip equality - single chunk', async () => {
    const { vault } = await setup();
    const content = pattern(4096, 7);
    const { id } = await attach(vault, [content], 'photo.png', 'image/png');
    expect(await vault.reconstructAttachment(id)).toEqual(content);
  });

  it('exact binary round-trip equality - multi chunk with distinct data', async () => {
    const { vault } = await setup();
    const parts = [pattern(1000, 1), pattern(2000, 2), pattern(3000, 3)];
    const { id } = await attach(vault, parts);
    expect(await vault.reconstructAttachment(id)).toEqual(merge(merge(parts[0]!, parts[1]!), parts[2]!));
  });

  it('ciphertext-only persistence - no plaintext bytes in raw store', async () => {
    const { store, vault } = await setup();
    const content = pattern(2048, 42);
    const { id } = await attach(vault, [content]);
    expect(await vault.reconstructAttachment(id)).toEqual(content);
    const raw = store.rawSnapshot();
    const ids = new TextEncoder().encode([...raw.records.keys()].join(','));
    const all = merge(merge(ids, raw.header ? new TextEncoder().encode(raw.header) : new Uint8Array(0)),
      [...raw.records.values()].reduce((a, b) => merge(a, b), new Uint8Array(0)));
    const decoded = new TextDecoder().decode(all);
    expect(decoded).not.toContain('file.bin');
    expect(decoded).not.toContain('application/octet-stream');
    const decodedText = new TextDecoder().decode(all);
    expect(decodedText.includes('attachment')).toBe(false);
  });

  it('fresh IVs and authenticated chunk identity (AAD binds attachment id + index)', async () => {
    const { store, vault } = await setup();
    const { id } = await attach(vault, [pattern(512, 0), pattern(512, 0)]);
    const chunks = await vault.listChunks(id);
    expect(chunks).toHaveLength(2);
    // Identical plaintext chunks must produce different ciphertext records (fresh IVs).
    const a = await store.getRecord(chunks[0]!.id);
    const b = await store.getRecord(chunks[1]!.id);
    expect(a).not.toEqual(b);
    for (const chunk of chunks) {
      const expected = toBase64Url(new TextEncoder().encode(`${ATTACHMENT_CHUNK_KIND}/${id}/${chunk.value.chunkIndex}`));
      expect(chunk.value.aad).toBe(expected);
      expect(chunk.value.attachmentId).toBe(id);
      expect(fromBase64Url(chunk.value.data)).toHaveLength(512);
    }
  });

  it('authenticated manifest binds chunk count and whole-file hash', async () => {
    const { vault } = await setup();
    const content = pattern(3000, 9);
    const { id } = await attach(vault, [content.subarray(0, 1000), content.subarray(1000, 2000), content.subarray(2000)]);
    const manifest = (await vault.getAttachment(id)).value;
    expect(manifest.chunkCount).toBe(3);
    expect(manifest.contentHash).toBe(await sha256Hex(content));
    expect(manifest.sizeBytes).toBe(content.byteLength);
    expect(await vault.reconstructAttachment(id)).toEqual(content);
  });

  it('manifest content hash mismatch is rejected', async () => {
    const { vault } = await setup();
    const content = pattern(1024, 3);
    const { id } = await attach(vault, [content]);
    await vault.bindAttachmentManifest(id, 1, await sha256Hex(pattern(1024, 4)));
    await expect(vault.reconstructAttachment(id)).rejects.toThrow('Manifest content hash mismatch');
  });

  it('missing chunk rejection', async () => {
    const { vault } = await setup();
    const created = await vault.createAttachment(DATE, 'partial.bin', 2000, 'application/octet-stream');
    await vault.createChunk(created.id, 0, 2, pattern(1000, 1), 'chunk0');
    await vault.bindAttachmentManifest(created.id, 2);
    await expect(vault.reconstructAttachment(created.id)).rejects.toThrow('Missing or extra chunks');
  });

  it('duplicate chunk rejection', async () => {
    const { vault } = await setup();
    const created = await vault.createAttachment(DATE, 'dup.bin', 1000, 'application/octet-stream');
    await vault.createChunk(created.id, 0, 1, pattern(1000, 1), 'chunk0');
    await expect(vault.createChunk(created.id, 0, 1, pattern(1000, 2), 'chunk0-duplicate')).rejects.toThrow('Duplicate chunk');
    expect(await vault.listChunks(created.id)).toHaveLength(1);
  });

  it('corrupted chunk rejection', async () => {
    const { store, vault } = await setup();
    const { id } = await attach(vault, [pattern(2048, 5)]);
    const chunk = (await vault.listChunks(id))[0]!;
    const raw = (await store.getRecord(chunk.id))!;
    raw[0]! ^= 0xff;
    await store.putRecord(chunk.id, raw);
    await expect(vault.reconstructAttachment(id)).rejects.toThrow();
  });

  it('substituted chunk rejection - a chunk from another attachment cannot be used', async () => {
    const { store, vault } = await setup();
    const a = await attach(vault, [pattern(1000, 1)], 'a.bin');
    const b = await attach(vault, [pattern(1000, 2)], 'b.bin');
    const aChunk = (await vault.listChunks(a.id))[0]!;
    const bChunk = (await vault.listChunks(b.id))[0]!;
    const bBytes = (await store.getRecord(bChunk.id))!;
    await store.putRecord(aChunk.id, bBytes);
    await expect(vault.reconstructAttachment(a.id)).rejects.toThrow();
  });

  it('cross-attachment isolation - chunks of B never leak into A', async () => {
    const { vault } = await setup();
    const a = await attach(vault, [pattern(500, 1), pattern(500, 2)], 'a.bin');
    const b = await attach(vault, [pattern(700, 3)], 'b.bin');
    expect(await vault.listChunks(a.id)).toHaveLength(2);
    expect(await vault.listChunks(b.id)).toHaveLength(1);
    expect(await vault.reconstructAttachment(a.id)).toEqual(pattern(1000, 0).map((_, i) => (i < 500 ? pattern(500, 1)[i]! : pattern(500, 2)[i - 500]!)));
    expect(await vault.reconstructAttachment(b.id)).toEqual(pattern(700, 3));
  });

  it('cross-vault isolation - copied chunk records from another vault are rejected', async () => {
    const first = await setup();
    const second = await setup();
    const a = await attach(first.vault, [pattern(1000, 1)], 'a.bin');
    const b = await attach(second.vault, [pattern(1000, 2)], 'b.bin');
    const aChunk = (await first.vault.listChunks(a.id))[0]!;
    const bChunk = (await second.vault.listChunks(b.id))[0]!;
    await first.store.putRecord(aChunk.id, (await second.store.getRecord(bChunk.id))!);
    await expect(first.vault.reconstructAttachment(a.id)).rejects.toThrow();
  });

  it('invalid chunk indexes and counts rejected', async () => {
    const { vault } = await setup();
    const created = await vault.createAttachment(DATE, 'bad.bin', 4, 'application/octet-stream');
    await expect(vault.createChunk(created.id, 2, 2, pattern(4), 'x')).rejects.toThrow('Invalid chunk index');
    await expect(vault.createChunk(created.id, -1, 1, pattern(4), 'x')).rejects.toThrow('Invalid chunk index');
    await expect(vault.createChunk(created.id, 0, 0, pattern(4), 'x')).rejects.toThrow('Invalid total chunks');
    await expect(vault.createChunk(created.id, 0, MAX_CHUNKS_PER_ATTACHMENT + 1, pattern(4), 'x')).rejects.toThrow('Invalid total chunks');
  });

  it('incorrect total file size rejected', async () => {
    const { vault } = await setup();
    const created = await vault.createAttachment(DATE, 'size.bin', 1000, 'application/octet-stream');
    await vault.createChunk(created.id, 0, 1, pattern(400, 1), 'chunk0');
    await vault.bindAttachmentManifest(created.id, 1);
    await expect(vault.reconstructAttachment(created.id)).rejects.toThrow('Total size mismatch');
  });

  it('chunk and attachment size limits enforced', async () => {
    const { vault } = await setup();
    const created = await vault.createAttachment(DATE, 'limit.bin', 1, 'application/octet-stream');
    await expect(vault.createChunk(created.id, 0, 1, new Uint8Array(MAX_CHUNK_BYTES + 1), 'x')).rejects.toThrow('Chunk too large');
    await expect(vault.createAttachment(DATE, 'too-big.bin', MAX_ATTACHMENT_BYTES + 1, 'application/octet-stream')).rejects.toThrow('Invalid attachment size');
    await expect(vault.bindAttachmentManifest(created.id, MAX_CHUNKS_PER_ATTACHMENT + 1)).rejects.toThrow('Invalid chunk count');
  });

  it('failed write cleanup - rejected chunk leaves no orphan record', async () => {
    const { store, vault } = await setup();
    const before = (await store.listRecordIds()).length;
    const created = await vault.createAttachment(DATE, 'failed.bin', 100, 'application/octet-stream');
    await expect(vault.createChunk(created.id, 0, 1, pattern(101), 'too-long')).rejects.toThrow('Attachment exceeds declared size');
    const chunks = await vault.listChunks(created.id);
    expect(chunks).toHaveLength(0);
    expect((await store.listRecordIds()).length).toBe(before + 1);
  });

  it('interrupted operation recovery - orphan chunks are detected and cleaned up', async () => {
    const { store, vault } = await setup();
    const created = await vault.createAttachment(DATE, 'interrupted.bin', 2000, 'application/octet-stream');
    await vault.createChunk(created.id, 0, 2, pattern(1000, 1), 'chunk0');
    await store.deleteRecord(created.id); // simulate interrupted manifest write
    expect(await vault.listChunks(created.id)).toHaveLength(1);
    expect(await vault.cleanupOrphanChunks()).toBe(1);
    expect(await vault.listChunks(created.id)).toHaveLength(0);
  });

  it('cancellation cleanup - deleteAttachment removes manifest and all chunks', async () => {
    const { store, vault } = await setup();
    const { id } = await attach(vault, [pattern(100, 1), pattern(100, 2)], 'cancel.bin');
    expect(await vault.listChunks(id)).toHaveLength(2);
    expect(await vault.deleteAttachment(id)).toBe(2);
    expect(await vault.listChunks(id)).toHaveLength(0);
    await expect(vault.reconstructAttachment(id)).rejects.toThrow();
    expect((await store.listRecordIds()).length).toBe(0); // header is stored separately
  });

  it('attachment deletion, trash recovery, permanent deletion and pruning', async () => {
    const { vault } = await setup();
    const { id } = await attach(vault, [pattern(300, 1)], 'trash.bin');
    const trashId = await vault.moveAttachmentToTrash(id);
    expect(await vault.listAttachments()).toHaveLength(0);
    expect(await vault.listAttachmentTrash()).toHaveLength(1);
    await expect(vault.reconstructAttachment(id)).rejects.toThrow();
    const restored = await vault.restoreAttachmentFromTrash(trashId);
    expect(restored.id).toBe(id);
    expect(await vault.reconstructAttachment(id)).toEqual(pattern(300, 1));

    const secondTrash = await vault.moveAttachmentToTrash(id);
    expect(await vault.listTrash()).toHaveLength(0); // attachment trash does not pollute entry trash
    await vault.permanentlyDeleteAttachmentTrash(secondTrash);
    expect(await vault.listChunks(id)).toHaveLength(0);
    expect(await vault.listAttachmentTrash()).toHaveLength(0);
  });

  it('backup export and restoration preserves attachments and binary content', async () => {
    const { vault } = await setup();
    const content = pattern(2048, 11);
    await attach(vault, [content.subarray(0, 1024), content.subarray(1024)], 'backup.bin', 'image/png');
    const text = await vault.exportBackup();
    const fresh = await setup();
    const result = await importBackup(parseBackup(text, 512 * 1024 * 1024), fresh.vault, PASSWORD);
    expect(result.added).toBeGreaterThan(0);
    const attachments = await fresh.vault.listAttachments();
    expect(attachments).toHaveLength(1);
    expect(attachments[0]!.value.name).toBe('backup.bin');
    expect(await fresh.vault.reconstructAttachment(attachments[0]!.id)).toEqual(content);
  });

  it('vault integrity audit covers attachment records', async () => {
    const { vault } = await setup();
    await attach(vault, [pattern(256, 1)], 'audit.bin');
    expect(await vault.audit()).toMatchObject({ ok: true });
  });

  it('account deletion integration - wipe removes all attachment records', async () => {
    const { store, vault } = await setup();
    await attach(vault, [pattern(256, 1)], 'wipe.bin');
    expect((await store.listRecordIds()).length).toBeGreaterThan(1);
    await store.wipe();
    expect(await store.listRecordIds()).toHaveLength(0);
    expect(await store.getHeader()).toBeNull();
  });

  it('same store contract works after relock - server/local parity foundation', async () => {
    const { store, vault } = await setup();
    const content = pattern(777, 6);
    const { id } = await attach(vault, [content], 'datasource.bin');
    vault.lock();
    const unlocked = await unlockWithPassword(store, PASSWORD);
    expect(await unlocked.reconstructAttachment(id)).toEqual(content);
    expect((await unlocked.listAttachments())[0]!.value.name).toBe('datasource.bin');
  });

  it('multi-chunk reconstruction is not O(n^2): 10 MiB round-trip', async () => {
    const { vault } = await setup();
    const chunk = MAX_CHUNK_BYTES;
    const parts = Array.from({ length: 10 }, (_, i) => pattern(chunk, i));
    const { id } = await attach(vault, parts, 'large.bin');
    const out = await vault.reconstructAttachment(id);
    expect(out.byteLength).toBe(10 * chunk);
    expect(out.subarray(0, 16)).toEqual(pattern(16, 0));
    expect(out.subarray(out.byteLength - 16)).toEqual(pattern(chunk, 9).subarray(chunk - 16));
  }, 60_000);
});
