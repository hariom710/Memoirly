const KEY = 'memoirly-vault-ids';

/** Only opaque random ids are stored (no labels): names are personal metadata. */
export function listVaultIds(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string' && /^[A-Za-z0-9_-]+$/.test(id)) : [];
  } catch {
    return [];
  }
}

export function addVaultId(id: string): string[] {
  const ids = listVaultIds();
  if (!ids.includes(id)) ids.push(id);
  localStorage.setItem(KEY, JSON.stringify(ids));
  return ids;
}

export function removeVaultId(id: string): string[] {
  const ids = listVaultIds().filter((entry) => entry !== id);
  localStorage.setItem(KEY, JSON.stringify(ids));
  return ids;
}
