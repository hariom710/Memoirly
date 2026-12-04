import type { SessionKeys } from '@memoirly/crypto';
import type { Entry } from '@memoirly/vault';
import { api, post } from './api.js';
import { decryptString, encryptString } from './crypto-client.js';
import { filterAndSortJournal } from './journal-source.js';
import type { CollectionSource } from './collection-source.js';

interface Wire { id: string; date: string; kind: 'collection'; recordCt: string; formatVersion: number; version: number }
const FORMAT_VERSION = 2;

/** Server collections: membership + metadata inside client-encrypted value only. */
export function serverCollectionSource(keys: SessionKeys): CollectionSource {
  const enc = (v: unknown) => encryptString(keys.content, JSON.stringify(v));
  const dec = async (ct: string) => JSON.parse(await decryptString(keys.content, ct)) as Entry;
  const value = async (row: Wire) => ({ ...(await dec(row.recordCt)), id: row.id });
  const all = async () => (await api<{ records: Wire[] }>('/collections')).records;

  return {
    createCollection: async (date, input) => {
      const id = crypto.randomUUID();
      const entry: Entry = { id, kind: 'collection' as never, date, title: input.title, description: input.description, coverAttachmentId: input.coverAttachmentId, entryIds: input.entryIds ?? [], updatedAt: new Date().toISOString() };
      await post('/collections', { id, date, kind: 'collection', recordCt: await enc(entry), formatVersion: FORMAT_VERSION });
      return entry;
    },
    listCollections: async () => Promise.all((await all()).map(value)),
    listCollectionEntries: async (id) => {
      const row = (await all()).find((r) => r.id === id);
      if (!row) return [];
      const collection = await value(row);
      const ids = new Set(collection.entryIds ?? []);
      const { entries } = await api<{ entries: Array<{ id: string; recordCt: string; kind: string }> }>('/journal/entries');
      const out: Entry[] = [];
      for (const e of entries) {
        if (!ids.has(e.id)) continue;
        try { out.push(JSON.parse(await decryptString(keys.content, e.recordCt)) as Entry); } catch { /* skip */ }
      }
      return filterAndSortJournal(out as never, {}, () => 0) as unknown as Entry[];
    },
    addEntryToCollection: async (id, entryId) => {
      const rows = await all();
      const row = rows.find((r) => r.id === id);
      if (!row) throw new Error('Collection not found');
      const valueObj = await value(row);
      const entryIds = [...new Set([...(valueObj.entryIds ?? []), entryId])];
      await api(`/collections/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'If-Match': String(row.version) }, body: JSON.stringify({ recordCt: await enc({ ...valueObj, entryIds }), formatVersion: FORMAT_VERSION }) });
    },
    removeEntryFromCollection: async (id, entryId) => {
      const rows = await all();
      const row = rows.find((r) => r.id === id);
      if (!row) throw new Error('Collection not found');
      const valueObj = await value(row);
      const entryIds = (valueObj.entryIds ?? []).filter((x) => x !== entryId);
      await api(`/collections/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'If-Match': String(row.version) }, body: JSON.stringify({ recordCt: await enc({ ...valueObj, entryIds }), formatVersion: FORMAT_VERSION }) });
    },
    updateCollection: async (id, patch) => {
      const row = (await all()).find((r) => r.id === id);
      if (!row) throw new Error('Collection not found');
      const next = { ...(await value(row)), ...patch };
      await api(`/collections/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'If-Match': String(row.version) }, body: JSON.stringify({ recordCt: await enc(next), formatVersion: FORMAT_VERSION }) });
      return next;
    },
    deleteCollection: async (id) => { await post(`/collections/${id}/trash`, {}); },
    listTrash: async () => {
      const { records } = await api<{ records: Wire[] }>('/collections/trash');
      return Promise.all(records.map(async (r) => ({ id: r.id, deletedAt: new Date().toISOString(), entry: await value(r) })));
    },
    restoreFromTrash: async (id) => { await post(`/collections/${id}/restore`, {}); return { id } as Entry; },
    permanentlyDeleteTrash: async (id) => { await api(`/collections/${id}`, { method: 'DELETE' }); },
  };
}
