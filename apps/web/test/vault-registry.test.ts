import { beforeEach, describe, expect, it } from 'vitest';
import { addVaultId, listVaultIds, removeVaultId } from '../src/lib/vault-registry.js';

describe('vault registry', () => {
  beforeEach(() => localStorage.clear());

  it('stores opaque ids only and supports add/remove', () => {
    expect(listVaultIds()).toEqual([]);
    expect(addVaultId('vault-one')).toEqual(['vault-one']);
    expect(addVaultId('vault-two')).toEqual(['vault-one', 'vault-two']);
    expect(addVaultId('vault-two')).toEqual(['vault-one', 'vault-two']);
    expect(removeVaultId('vault-one')).toEqual(['vault-two']);
  });

  it('ignores malformed stored data', () => {
    localStorage.setItem('memoirly-vault-ids', '{bad json');
    expect(listVaultIds()).toEqual([]);
    localStorage.setItem('memoirly-vault-ids', JSON.stringify(['ok-id', 7, 'bad id']));
    expect(listVaultIds()).toEqual(['ok-id']);
  });
});
