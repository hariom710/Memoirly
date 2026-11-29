import { create } from 'zustand';
import type { SessionKeys } from '@memoirly/crypto';
import { todayKey } from './date.js';

export interface SessionState {
  username: string | null;
  accessToken: string | null;
  keys: SessionKeys | null;
  selectedDate: string;
  autoLockMs: number;
  warning: string | null;
  setSession: (username: string, accessToken: string, keys: SessionKeys) => void;
  setAccessToken: (token: string) => void;
  setKeys: (keys: SessionKeys) => void;
  selectDate: (date: string) => void;
  setAutoLockMs: (ms: number) => void;
  setWarning: (warning: string | null) => void;
  lock: () => void;
}

/** Tokens and keys live in memory only; the refresh token lives in SecureStore. */
export const useSession = create<SessionState>((set) => ({
  username: null,
  accessToken: null,
  keys: null,
  selectedDate: todayKey(),
  autoLockMs: 5 * 60 * 1000,
  warning: null,
  setSession: (username, accessToken, keys) => set({ username, accessToken, keys }),
  setAccessToken: (accessToken) => set({ accessToken }),
  setKeys: (keys) => set({ keys }),
  selectDate: (selectedDate) => set({ selectedDate }),
  setAutoLockMs: (autoLockMs) => set({ autoLockMs }),
  setWarning: (warning) => set({ warning }),
  lock: () => set({ username: null, accessToken: null, keys: null }),
}));
