import type { SessionKeys } from '@memoirly/crypto';
import type { Entry } from '@memoirly/vault';
import { capsuleOpenedEntryId } from '@memoirly/shared';
import { api, post } from './api.js';
import { decryptString, encryptString } from './crypto-client.js';
import type { CapsuleSource } from './capsule-source.js';

interface Wire {
  id: string; date: string; kind: 'timecapsule'; recordCt: string; formatVersion: number; version: number;
}

const FORMAT_VERSION = 2;

/** Server capsules: values encrypted client-side; server stores only ciphertext + routing metadata. */
export function serverCapsuleSource(keys: SessionKeys): CapsuleSource {
  const enc = (v: unknown) => encryptString(keys.content, JSON.stringify(v));
  const dec = async <T,>(ct: string) => JSON.parse(await decryptString(keys.content, ct)) as T;
  const value = (row: Wire): Promise<Entry> => dec<Entry>(row.recordCt).then((v) => ({ ...v, id: row.id }));

  return {
    listTimeCapsules: async () => {
      const { records, openedIds } = await api<{ records: Wire[]; openedIds: string[] }>('/capsules');
      const opened = new Set(openedIds);
      return Promise.all(records.map(async (row) => {
        const v = await value(row);
        return opened.has(row.id) ? { ...v, openedAt: v.openedAt ?? new Date().toISOString(), openedEntryId: capsuleOpenedEntryId(row.id) } : v;
      }));
    },
    createTimeCapsule: async (date, input) => {
      const id = crypto.randomUUID();
      const entry: Entry = {
        id, kind: 'timecapsule' as never, date, title: input.title, content: input.content,
        openingDate: input.openingDate, attachments: input.attachments ?? [], updatedAt: new Date().toISOString(),
      };
      await post('/capsules', { id, date, kind: 'timecapsule', recordCt: await enc(entry), formatVersion: FORMAT_VERSION });
      return entry;
    },
    updateTimeCapsule: async (id, patch) => {
      const current = await api<Wire>(`/journal/entries/${id}`).catch(() => null);
      const { records } = await api<{ records: Wire[] }>('/capsules');
      const row = records.find((r) => r.id === id);
      if (!row) throw new Error('Capsule not found');
      const next: Entry = { ...(await value(row)), ...patch, updatedAt: new Date().toISOString() };
      await api(`/capsules/${id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json', 'If-Match': String(row.version) },
        body: JSON.stringify({ recordCt: await enc(next), formatVersion: FORMAT_VERSION }),
      });
      void current;
      return next;
    },
    openTimeCapsule: async (id) => {
      const { records } = await api<{ records: Wire[] }>('/capsules');
      const row = records.find((r) => r.id === id);
      if (!row) throw new Error('Capsule not found');
      const capsule = await value(row);
      const today = new Date().toISOString().slice(0, 10);
      if (capsule.openingDate && capsule.openingDate > today) throw new Error('This capsule is not ready to open yet');
      const openedEntryId = capsuleOpenedEntryId(id);
      const revealed: Entry = {
        id: openedEntryId, kind: 'entry' as never, date: capsule.date, title: capsule.title,
        content: capsule.content, attachments: capsule.attachments, updatedAt: new Date().toISOString(),
      };
      await post(`/capsules/${id}/open`, { entryCt: await enc(revealed), date: capsule.date ?? today, formatVersion: FORMAT_VERSION });
    },
    moveToTrash: async (id) => { await post(`/capsules/${id}/trash`, {}); return id; },
    listTrash: async () => {
      const { records } = await api<{ records: Wire[] }>('/capsules/trash');
      return Promise.all(records.map(async (row) => ({
        id: row.id, deletedAt: new Date().toISOString(), entry: await value(row),
      })));
    },
    restoreFromTrash: async (trashId) => {
      await post(`/capsules/${trashId}/restore`, {});
      return { id: trashId } as Entry;
    },
    permanentlyDeleteTrash: async (trashId) => { await api(`/capsules/${trashId}`, { method: 'DELETE' }); },
  };
}
