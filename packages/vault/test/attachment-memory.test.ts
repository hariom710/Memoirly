import { describe, expect, it } from 'vitest';
import {
  MAX_CHUNK_BYTES,
  MemoryVaultStore,
  createVault,
} from '../src/index.js';

interface MemorySample {
  heapUsed: number;
  external: number;
  arrayBuffers: number;
}
const proc = (globalThis as unknown as { process?: { memoryUsage(): MemorySample } }).process;
const MiB = 1024 * 1024;

function sample(): MemorySample | null {
  return proc ? proc.memoryUsage() : null;
}

/** Measures actual heap deltas while processing and reconstructing an attachment. */
async function measure(totalBytes: number) {
  const store = new MemoryVaultStore();
  const { vault } = await createVault(store, 'memory-measurement-password-123');
  const chunks = Math.ceil(totalBytes / MAX_CHUNK_BYTES);
  const attachment = await vault.createAttachment('2026-06-01', 'measure.bin', totalBytes, 'application/octet-stream');

  let peakDuringWrite = sample()?.heapUsed ?? 0;
  for (let index = 0; index < chunks; index += 1) {
    const size = Math.min(MAX_CHUNK_BYTES, totalBytes - index * MAX_CHUNK_BYTES);
    await vault.createChunk(attachment.id, index, chunks, new Uint8Array(size), `chunk-${index}`);
    const used = sample()?.heapUsed ?? 0;
    if (used > peakDuringWrite) peakDuringWrite = used;
  }
  await vault.bindAttachmentManifest(attachment.id, chunks);

  const beforeReconstruct = sample()?.heapUsed ?? 0;
  const output = await vault.reconstructAttachment(attachment.id);
  const afterReconstruct = sample()?.heapUsed ?? 0;
  const peak = Math.max(peakDuringWrite, beforeReconstruct, afterReconstruct);

  expect(output.byteLength).toBe(totalBytes);
  return {
    bytes: totalBytes,
    chunks,
    writeDeltaMiB: +((peakDuringWrite - beforeReconstruct) / MiB).toFixed(1),
    reconstructDeltaMiB: +((afterReconstruct - beforeReconstruct) / MiB).toFixed(1),
    peakObservedMiB: +(peak / MiB).toFixed(1),
  };
}

describe('Phase 4A: measured attachment memory', () => {
  it('1 MiB attachment heap deltas', async () => {
    const result = await measure(1 * MiB);
    console.log('MEMORY 1MiB', JSON.stringify(result));
    expect(Number.isFinite(result.peakObservedMiB)).toBe(true);
  }, 60_000);

  it('10 MiB attachment heap deltas', async () => {
    const result = await measure(10 * MiB);
    console.log('MEMORY 10MiB', JSON.stringify(result));
    expect(Number.isFinite(result.peakObservedMiB)).toBe(true);
  }, 120_000);

  it('50 MiB attachment heap deltas', async () => {
    const result = await measure(50 * MiB);
    console.log('MEMORY 50MiB', JSON.stringify(result));
    expect(Number.isFinite(result.peakObservedMiB)).toBe(true);
  }, 300_000);
});
