import { subscribeSecurityReset } from './lock-events.js';

/** In-memory, unlocked-only copy of the private preferred name for greetings/menus. */
let name = '';
const listeners = new Set<() => void>();

export function setProfileName(value: string): void {
  name = value;
  listeners.forEach((listener) => listener());
}

subscribeSecurityReset(() => setProfileName(''));

export function subscribeProfileName(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export const getProfileName = () => name;
