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

const ALIAS_KEY = 'memoirly-vault-aliases';

/** Optional, non-private labels shown before unlock. Never store profile data here. */
export function listVaultAliases(): Record<string, string> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(ALIAS_KEY) ?? '{}');
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    return Object.fromEntries(
      Object.entries(value).filter(([id, alias]) => typeof id === 'string' && typeof alias === 'string' && alias.length <= 32),
    );
  } catch { return {}; }
}

export function setVaultAlias(id: string, alias: string): void {
  const aliases = listVaultAliases();
  const clean = alias.trim().slice(0, 32);
  if (clean) aliases[id] = clean;
  else delete aliases[id];
  try { localStorage.setItem(ALIAS_KEY, JSON.stringify(aliases)); } catch { /* storage may be unavailable */ }
}

export function removeVaultId(id: string): string[] {
  const ids = listVaultIds().filter((entry) => entry !== id);
  localStorage.setItem(KEY, JSON.stringify(ids));
  const aliases = listVaultAliases();
  if (delete aliases[id]) localStorage.setItem(ALIAS_KEY, JSON.stringify(aliases));
  return ids;
}
