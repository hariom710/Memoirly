import { beforeEach, describe, expect, it } from 'vitest';
import { addVaultId, listVaultAliases, listVaultIds, removeVaultId, setVaultAlias } from '../src/lib/vault-registry.js';

describe('vault registry', () => {
  beforeEach(() => localStorage.clear());

  it('stores opaque ids only and supports add/remove', () => {
    expect(listVaultIds()).toEqual([]);
    expect(addVaultId('vault-one')).toEqual(['vault-one']);
    expect(addVaultId('vault-two')).toEqual(['vault-one', 'vault-two']);
    expect(addVaultId('vault-two')).toEqual(['vault-one', 'vault-two']);
    expect(removeVaultId('vault-one')).toEqual(['vault-two']);
  });

  it('keeps optional aliases separate from vault ids and removes them with the vault', () => {
    addVaultId('vault-one');
    setVaultAlias('vault-one', '  My journal  ');
    expect(listVaultAliases()).toEqual({ 'vault-one': 'My journal' });
    expect(JSON.parse(localStorage.getItem('memoirly-vault-ids')!)).toEqual(['vault-one']);
    removeVaultId('vault-one');
    expect(listVaultAliases()).toEqual({});
  });

  it('ignores malformed stored data', () => {
    localStorage.setItem('memoirly-vault-ids', '{bad json');
    expect(listVaultIds()).toEqual([]);
    localStorage.setItem('memoirly-vault-ids', JSON.stringify(['ok-id', 7, 'bad id']));
    expect(listVaultIds()).toEqual(['ok-id']);
  });
});
