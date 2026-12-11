import { create } from 'zustand';
import type { SessionKeys } from '@memoirly/crypto';
import { todayKey } from './date.js';
import { beginNlpSession, clearNlpSession } from './nlp-settings.js';
import { setOutboxOwner } from './outbox.js';
import { announceSecurityReset } from './lock-events.js';

interface SessionState {
  username: string | null;
  keys: SessionKeys | null;
  selectedDate: string;
  setSession: (username: string, keys: SessionKeys) => void;
  replaceKeys: (keys: SessionKeys) => void;
  lock: () => void;
  selectDate: (date: string) => void;
}

/** Deliberately in-memory only: no key, cookie or localStorage persistence. */
export const useSession = create<SessionState>((set) => ({
  username: null,
  keys: null,
  selectedDate: todayKey(),
  setSession: (username, keys) => { beginNlpSession(username); setOutboxOwner(username); set({ username, keys }); },
  replaceKeys: (keys) => set({ keys }),
  lock: () => { clearNlpSession(); setOutboxOwner(null); set({ username: null, keys: null }); announceSecurityReset(); },
  selectDate: (selectedDate) => set({ selectedDate }),
}));
