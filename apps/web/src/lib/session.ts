import { create } from 'zustand';
import type { SessionKeys } from '@memoirly/crypto';
import { todayKey } from './date.js';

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
  setSession: (username, keys) => set({ username, keys }),
  replaceKeys: (keys) => set({ keys }),
  lock: () => set({ username: null, keys: null }),
  selectDate: (selectedDate) => set({ selectedDate }),
}));
