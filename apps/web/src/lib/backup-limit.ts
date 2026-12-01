/** Shared by web import UI and local data source; no vite/browser-only imports. */
export const MAX_BACKUP_BYTES = 512 * 1024 * 1024;

/** Configurable cap, bounded by MAX_BACKUP_BYTES; useful for constrained devices and tests. */
export function getBackupLimitBytes(): number {
  const raw = localStorage.getItem('memoirly-max-backup-bytes');
  const value = raw ? Number(raw) : MAX_BACKUP_BYTES;
  return Number.isFinite(value) && value > 0 ? Math.min(value, MAX_BACKUP_BYTES) : MAX_BACKUP_BYTES;
}
