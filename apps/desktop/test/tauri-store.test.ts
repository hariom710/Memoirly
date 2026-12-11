import assert from 'node:assert/strict';
import test from 'node:test';
import { setDefaultCryptoProvider } from '@memoirly/crypto';
import { MemoryVaultStore, createVault } from '@memoirly/vault';
import { createWebProvider } from '../../web/src/lib/crypto/web-provider.js';
import { blobKey, decodeHeaderBytes } from '../src/tauri-store.js';

setDefaultCryptoProvider(createWebProvider());

test('Tauri header bytes decode to the existing vault header', async () => {
  const store = new MemoryVaultStore();
  const { vault } = await createVault(store, 'tauri-header-password-123');
  const headerText = store.rawSnapshot().header!;
  const raw = Array.from(new TextEncoder().encode(headerText));

  const decoded = decodeHeaderBytes(raw);
  assert.equal(decoded?.vaultId, vault.header.vaultId);
  assert.equal(decoded?.formatVersion, 1);
  assert.equal(decodeHeaderBytes(null), null);
});

test('base64url text is not mistaken for the byte array shape', () => {
  assert.throws(() => decodeHeaderBytes([...Buffer.from('not-json')]), /Vault header is not valid JSON|Invalid/);
});

test('namespaced blob names use only characters accepted by the Rust BlobStore', () => {
  const key = blobKey('3d812a3d-4437-4eab-ad00-ce7dc2136014', 'header');
  assert.match(key, /^[A-Za-z0-9_.-]+$/);
  assert.equal(blobKey('', 'header'), 'header');
});
