import { describe, expect, it } from 'vitest';
import { MemoryVaultStore, createVault } from '../src/index.js';

/** Regression for allOfKind using the authenticated AAD kind instead of value.kind. */
describe('v2 record listing regression', () => {
  it('lists attachments after createAttachment', async () => {
    const store = new MemoryVaultStore();
    const { vault } = await createVault(store, 'a-strong-test-password-123');
    await vault.createAttachment('2026-06-01', 'a.bin', 3, 'application/octet-stream');
    expect(await vault.listAttachments()).toHaveLength(1);
  });

  it('lists moods after createMood', async () => {
    const store = new MemoryVaultStore();
    const { vault } = await createVault(store, 'a-strong-test-password-123');
    await vault.createMood('2026-06-01', 'happy');
    expect(await vault.listMoods()).toHaveLength(1);
  });
});
