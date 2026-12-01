/**
 * Browser-level approximation of sleep/session lock. A hidden document covers
 * OS sleep and most lock screens, but browsers expose no guaranteed signal for
 * every platform; this is not a cryptographic lock enforcement mechanism.
 */
export function watchLockEvents(onLock: () => void): () => void {
  const hidden = () => {
    if (document.visibilityState === 'hidden') onLock();
  };
  const pageHide = () => onLock();
  document.addEventListener('visibilitychange', hidden);
  window.addEventListener('pagehide', pageHide);
  return () => {
    document.removeEventListener('visibilitychange', hidden);
    window.removeEventListener('pagehide', pageHide);
  };
}

/** Best-effort clearing where the Clipboard API is available and permitted. */
export function clearSensitiveClipboard(): void {
  void navigator.clipboard?.writeText('').catch(() => { /* unsupported or denied */ });
}
