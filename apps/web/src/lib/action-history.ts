/** Bounded, in-memory, vault-scoped undo/redo action history.
 *
 * Screens record a reversible action only after its durable write succeeded.
 * The engine never stores decrypted record bodies itself: closures capture only
 * the opaque ids and source functions needed to invert the write. Every action
 * is stamped with the security epoch in force when it was recorded; a lock,
 * logout or vault switch advances that epoch and clears all state.
 */
import { useSyncExternalStore } from 'react';
import { getSecurityEpoch, subscribeSecurityReset } from './lock-events.js';

export interface HistoryAction {
  /** Generic, non-sensitive label (e.g. "Entry deleted"). No private content. */
  label: string;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
  /** Show the shared Undo toast when this action is recorded. */
  toast?: boolean;
  /** Opaque record ids this action depends on; used for targeted invalidation. */
  targets?: string[];
}

interface StoredAction extends HistoryAction {
  id: number;
  generation: number;
}

export interface ActionHistoryState {
  canUndo: boolean;
  canRedo: boolean;
  busy: boolean;
  toast: { id: number; label: string } | null;
}

export interface ActionResult {
  ok: boolean;
  reason?: 'busy' | 'unavailable' | 'stale';
  error?: unknown;
}

const MAX_ACTIONS = 30;
const TOAST_MS = 5000;

let past: StoredAction[] = [];
let future: StoredAction[] = [];
let busy = false;
let nextId = 1;
let toast: { id: number; label: string } | null = null;
let toastTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();
let snapshot: ActionHistoryState = { canUndo: false, canRedo: false, busy: false, toast: null };

function computeSnapshot(): ActionHistoryState {
  const gen = getSecurityEpoch();
  return {
    canUndo: !busy && past.length > 0 && past[past.length - 1]!.generation === gen,
    canRedo: !busy && future.length > 0 && future[future.length - 1]!.generation === gen,
    busy,
    toast,
  };
}

function emit(): void {
  const next = computeSnapshot();
  if (
    next.canUndo !== snapshot.canUndo || next.canRedo !== snapshot.canRedo ||
    next.busy !== snapshot.busy || next.toast !== snapshot.toast
  ) {
    snapshot = next;
    listeners.forEach((listener) => listener());
  }
}

function clearToastTimer(): void {
  if (toastTimer !== null) { clearTimeout(toastTimer); toastTimer = null; }
}

function resetInternal(): void {
  past = [];
  future = [];
  busy = false;
  toast = null;
  clearToastTimer();
  emit();
}

// Lock, logout and vault switching all advance the shared security epoch.
subscribeSecurityReset(resetInternal);

function setToast(label: string): void {
  clearToastTimer();
  const id = nextId++;
  toast = { id, label };
  const gen = getSecurityEpoch();
  toastTimer = setTimeout(() => {
    if (getSecurityEpoch() === gen && toast?.id === id) {
      toast = null;
      toastTimer = null;
      emit();
    }
  }, TOAST_MS);
}

/** Record a reversible action after its durable write has succeeded. */
export function recordAction(action: HistoryAction): void {
  const generation = getSecurityEpoch();
  // A new action invalidates any redo branch.
  future = [];
  past.push({ ...action, id: nextId++, generation });
  if (past.length > MAX_ACTIONS) past.shift();
  if (action.toast) setToast(action.label);
  emit();
}

/** Undo the most recent action. Guarded against overlap and stale epochs. */
export async function undo(): Promise<ActionResult> {
  if (busy) return { ok: false, reason: 'busy' };
  const gen = getSecurityEpoch();
  const action = past[past.length - 1];
  if (!action || action.generation !== gen) return { ok: false, reason: 'unavailable' };
  busy = true;
  emit();
  try {
    await action.undo();
    if (getSecurityEpoch() !== gen) {
      resetInternal();
      return { ok: false, reason: 'stale' };
    }
    past.pop();
    future.push(action);
    toast = null;
    clearToastTimer();
    return { ok: true };
  } catch (error) {
    // Failed write: keep the action at the top so the user can retry; never advance.
    return { ok: false, error };
  } finally {
    busy = false;
    emit();
  }
}

/** Re-apply the most recently undone action. Guarded against overlap and stale epochs. */
export async function redo(): Promise<ActionResult> {
  if (busy) return { ok: false, reason: 'busy' };
  const gen = getSecurityEpoch();
  const action = future[future.length - 1];
  if (!action || action.generation !== gen) return { ok: false, reason: 'unavailable' };
  busy = true;
  emit();
  try {
    await action.redo();
    if (getSecurityEpoch() !== gen) {
      resetInternal();
      return { ok: false, reason: 'stale' };
    }
    future.pop();
    past.push(action);
    return { ok: true };
  } catch (error) {
    return { ok: false, error };
  } finally {
    busy = false;
    emit();
  }
}

/** Dismiss the undo toast without changing history. */
export function dismissToast(): void {
  toast = null;
  clearToastTimer();
  emit();
}

/** Explicitly clear all history (e.g. on unmount). */
export function clearActionHistory(): void { resetInternal(); }

/** Drop history entries whose targets intersect the permanently deleted ids.
 * Permanent deletion never enters history, but any pending undo/redo that would
 * resurrect a now-purged record must be invalidated. */
export function invalidateHistoryFor(ids: string[]): void {
  if (!ids.length || busy) return;
  const doomed = new Set(ids);
  const keep = (action: StoredAction) => !(action.targets ?? []).some((id) => doomed.has(id));
  const beforePast = past.length;
  const beforeFuture = future.length;
  past = past.filter(keep);
  future = future.filter(keep);
  if (past.length !== beforePast || future.length !== beforeFuture) emit();
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function getActionHistorySnapshot(): ActionHistoryState { return snapshot; }

export function useActionHistory(): ActionHistoryState {
  return useSyncExternalStore(subscribe, getActionHistorySnapshot, getActionHistorySnapshot);
}
