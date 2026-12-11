import { useSyncExternalStore } from 'react';

/**
 * Browser-level approximation of sleep/session lock. A hidden document covers
 * OS sleep and most lock screens, but browsers expose no guaranteed signal for
 * every platform; this is not a cryptographic lock enforcement mechanism.
 */

/**
 * One signal for lock, logout and vault switching. Screens key their transient
 * state to this epoch so decrypted forms, previews and editor history cannot
 * outlive the vault they belonged to.
 */
let securityEpoch = 0;
const securityListeners = new Set<() => void>();

export function announceSecurityReset(): void {
  securityEpoch += 1;
  securityListeners.forEach((listener) => listener());
}

export function subscribeSecurityReset(listener: () => void): () => void {
  securityListeners.add(listener);
  return () => { securityListeners.delete(listener); };
}

export const getSecurityEpoch = () => securityEpoch;

export function useSecurityEpoch(): number {
  return useSyncExternalStore(subscribeSecurityReset, getSecurityEpoch, () => 0);
}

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
