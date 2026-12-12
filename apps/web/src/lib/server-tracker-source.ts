import type { SessionKeys } from '@memoirly/crypto';
import { api, apiWithMeta, post } from './api.js';
import { decryptString, encryptString } from './crypto-client.js';
import type { TrackerSource } from './trackers.js';
import type { TrackerValue } from './trackers.js';

interface WireTracker {
  id: string;
  date: string;
  kind: string;
  recordCt: string;
  formatVersion: number;
  version: number;
}

const FORMAT_VERSION = 2;

/**
 * Server tracker source. All values are encrypted with the account content key
 * before transmission; the server stores ciphertext + kind/date routing only.
 * Versions are enforced with If-Match for conflict detection.
 */
export function serverTrackerSource(keys: SessionKeys): TrackerSource {
  const encrypt = (value: unknown): Promise<string> => encryptString(keys.content, JSON.stringify(value));
  const decrypt = async <T,>(blob: string): Promise<T> => JSON.parse(await decryptString(keys.content, blob)) as T;

  const list = async <T,>(kind: string): Promise<Array<{ id: string; value: T }>> => {
    const { records } = await api<{ records: WireTracker[] }>(`/trackers?kind=${encodeURIComponent(kind)}`);
    const out: Array<{ id: string; value: T }> = [];
    for (const row of records) {
      if (row.kind !== kind) throw new Error('Invalid record kind returned by server');
      out.push({ id: row.id, value: await decrypt<T>(row.recordCt) });
    }
    return out;
  };

  const createValue = async (kind: string, date: string, value: TrackerValue): Promise<never> => {
    const id = crypto.randomUUID();
    await post('/trackers', { id, date, kind, recordCt: await encrypt(value), formatVersion: FORMAT_VERSION });
    return { id, kind, value } as never;
  };

  return {
    listTrackerValues: <T,>(kind: string) => list<T>(kind),
    updateTrackerRecord: async <T,>(id: string, kind: string, value: T) => {
      const current = await api<WireTracker>(`/journal/entries/${id}`).catch(() => null);
      // Server tracker records live alongside journal entries; fetch version from tracker list
      const { records } = await api<{ records: WireTracker[] }>(`/trackers?kind=${encodeURIComponent(kind)}`);
      const row = records.find((r) => r.id === id);
      if (!row) throw new Error('Tracker record not found or kind mismatch');
      if (current && current.kind !== kind) throw new Error('Record identity mismatch');
      await apiWithMeta(`/trackers/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'If-Match': String(row.version) },
        body: JSON.stringify({ kind, recordCt: await encrypt(value), formatVersion: FORMAT_VERSION }),
      });
    },
    deleteTrackerRecord: async (id: string) => {
      // Delete requires kind; look it up across tracker kinds.
      const kinds = ['mood', 'habit', 'meal', 'sleep', 'goal', 'gratitude', 'dream', 'expense', 'task', 'milestone', 'timeline'];
      for (const kind of kinds) {
        const { records } = await api<{ records: WireTracker[] }>(`/trackers?kind=${kind}`);
        if (records.some((r) => r.id === id)) {
          await api(`/trackers/${id}?kind=${kind}`, { method: 'DELETE' });
          return;
        }
      }
      throw new Error('Tracker record not found');
    },
    moveTrackerToTrash: async (id: string, kind: string) => {
      // Tracker records are ciphertext journal rows; reuse the version-checked
      // soft-delete contract so no plaintext is written server-side.
      const current = await api<WireTracker>(`/journal/entries/${id}`);
      if (current.kind !== kind) throw new Error('Record identity mismatch');
      await api(`/journal/entries/${id}/trash`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'If-Match': String(current.version) },
        body: '{}',
      });
      return id;
    },
    restoreTrackerFromTrash: async (trashId: string) => {
      const current = await api<WireTracker>(`/journal/entries/${trashId}`);
      await api(`/journal/entries/${trashId}/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'If-Match': String(current.version) },
        body: '{}',
      });
      return { id: trashId, kind: current.kind, value: await decrypt<unknown>(current.recordCt) };
    },
    createMood: (date, mood, intensity, notes) => createValue('mood', date, { date, mood, intensity, notes, createdAt: new Date().toISOString() } as never),
    createHabit: (date, name, recurrence, completed) => createValue('habit', date, { date, name, recurrence, completed, createdAt: new Date().toISOString() } as never),
    createMeal: (date, name, category, timeOfDay, notes) => createValue('meal', date, { date, name, category, timeOfDay, notes, createdAt: new Date().toISOString() } as never),
    createSleep: (date, bedtime, wakeTime, durationMinutes, quality) => createValue('sleep', date, { date, bedtime, wakeTime, durationMinutes, quality, createdAt: new Date().toISOString() } as never),
    createGoal: (date, target, deadline, progress, milestones) => createValue('goal', date, { date, target, deadline, progress, milestones, createdAt: new Date().toISOString() } as never),
    createGratitude: (date, text) => createValue('gratitude', date, { date, text, createdAt: new Date().toISOString() } as never),
    createDream: (date, recall, fragments, lucid) => createValue('dream', date, { date, recall, fragments, lucid, createdAt: new Date().toISOString() } as never),
    createExpense: (date, amount, currency, category, vendor) => createValue('expense', date, { date, amount, currency, category, vendor, createdAt: new Date().toISOString() } as never),
    createTask: (date, priority, completed, deadline, recurrence) => createValue('task', date, { date, priority, completed, deadline, recurrence, createdAt: new Date().toISOString() } as never),
    createMilestone: (date, title, achieved, achievedAt) => createValue('milestone', date, { date, title, achieved, achievedAt, createdAt: new Date().toISOString() } as never),
    createTimeline: (date, event, description) => createValue('timeline', date, { date, event, description, createdAt: new Date().toISOString() } as never),
  };
}
