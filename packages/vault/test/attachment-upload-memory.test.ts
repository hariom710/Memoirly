import { describe, expect, it } from 'vitest';
import { MAX_CHUNK_BYTES, MemoryVaultStore, createVault } from '../src/index.js';

const MiB = 1024 * 1024;
const proc = (globalThis as unknown as { process?: { memoryUsage(): { heapUsed: number } } }).process;

/** Measures actual peak heap for the sequential chunked upload path. */
async function measureUpload(totalBytes: number) {
  const store = new MemoryVaultStore();
  const { vault } = await createVault(store, 'upload-memory-password-123');
  const attachment = await vault.createAttachment('2026-06-01', 'measure.bin', totalBytes, 'application/octet-stream');
  const chunks = Math.ceil(totalBytes / MAX_CHUNK_BYTES);

  let peak = proc?.memoryUsage().heapUsed ?? 0;
  for (let i = 0; i < chunks; i += 1) {
    const size = Math.min(MAX_CHUNK_BYTES, totalBytes - i * MAX_CHUNK_BYTES);
    await vault.createChunk(attachment.id, i, chunks, new Uint8Array(size), `chunk-${i}`);
    peak = Math.max(peak, proc?.memoryUsage().heapUsed ?? 0);
  }
  await vault.bindAttachmentManifest(attachment.id, chunks);
  return { bytes: totalBytes, chunks, peakMiB: +(peak / MiB).toFixed(1) };
}

describe('Phase 4B: measured upload memory', () => {
  it('1 MiB upload peak heap', async () => {
    const r = await measureUpload(1 * MiB);
    console.log('UPLOAD MEMORY 1MiB', JSON.stringify(r));
    expect(Number.isFinite(r.peakMiB)).toBe(true);
  }, 60_000);
  it('10 MiB upload peak heap', async () => {
    const r = await measureUpload(10 * MiB);
    console.log('UPLOAD MEMORY 10MiB', JSON.stringify(r));
    expect(Number.isFinite(r.peakMiB)).toBe(true);
  }, 120_000);
  it('50 MiB upload peak heap', async () => {
    const r = await measureUpload(50 * MiB);
    console.log('UPLOAD MEMORY 50MiB', JSON.stringify(r));
    expect(Number.isFinite(r.peakMiB)).toBe(true);
  }, 300_000);
});
