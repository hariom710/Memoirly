import type { SessionKeys } from '@memoirly/crypto';
import type { NewEntryInput } from '@memoirly/vault';
import { api, put } from './api.js';
import { decryptString, encryptString } from './crypto-client.js';
import { filterAndSortJournal, type JournalFilters, type JournalRecord, type JournalRevision, type JournalSource } from './journal-source.js';
import type { JournalTemplate } from './templates.js';
import { CONTENT_FORMAT } from './markdown.js';

interface WireEntry {
  id: string;
  date: string;
  kind: 'entry' | 'draft';
  recordCt: string;
  formatVersion: number;
  version: number;
  updatedAt: string;
  deletedAt: string | null;
}

interface WireRevision {
  id: string;
  entryId: string;
  recordCt: string;
  formatVersion: number;
  savedAt: string;
}

interface WireTemplate {
  id: string;
  nameCt: string;
  bodyCt: string;
  formatVersion: number;
  version: number;
  createdAt: string;
  updatedAt: string;
}

const FORMAT_VERSION = 2;

/**
 * Server-mode journal. The API stores one opaque ciphertext blob per record;
 * every private field, including metadata, is encrypted with the account's
 * content subkey before it is sent. Versions are tracked in memory and sent as
 * If-Match so a stale client cannot overwrite newer content.
 */
export function serverJournalSource(keys: SessionKeys): JournalSource {
  const versions = new Map<string, number>();
  const cache = new Map<string, JournalRecord>();

  const decrypt = async (blob: string): Promise<JournalRecord> =>
    JSON.parse(await decryptString(keys.content, blob)) as JournalRecord;
  const encrypt = (record: unknown): Promise<string> => encryptString(keys.content, JSON.stringify(record));
  const remember = (record: JournalRecord, version?: number) => {
    cache.set(record.id, record);
    if (version !== undefined) versions.set(record.id, version);
    return record;
  };

  const list = async (query: string): Promise<JournalRecord[]> => {
    const { entries } = await api<{ entries: WireEntry[] }>(`/journal/entries${query}`);
    const result: JournalRecord[] = [];
    for (const entry of entries) {
      result.push(remember(await decrypt(entry.recordCt), entry.version));
    }
    return result.sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
  };

  const withVersion = async (id: string, patch: Partial<NewEntryInput>): Promise<JournalRecord> => {
    const base = cache.get(id) ?? (await decrypt((await api<WireEntry>(`/journal/entries/${id}`)).recordCt));
    const next: JournalRecord = {
      ...base,
      ...patch,
      id,
      title: patch.title ?? base.title ?? '',
      food: patch.food ?? base.food ?? '',
      tags: patch.tags ?? base.tags ?? [],
      kind: base.kind,
      updatedAt: new Date().toISOString(),
    };
    // Save the previous ciphertext as a revision, matching local vault behavior.
    await api(`/journal/entries/${id}/revisions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: crypto.randomUUID(),
        entryId: id,
        recordCt: await encrypt(base),
        formatVersion: FORMAT_VERSION,
      }),
    });
    const version = versions.get(id) ?? base.version ?? 1;
    const saved = await put<WireEntry>(`/journal/entries/${id}`, {
      recordCt: await encrypt(next),
      formatVersion: FORMAT_VERSION,
    }, String(version));
    return remember(await decrypt(saved.data.recordCt), saved.data.version);
  };

  const decryptTemplate = async (row: WireTemplate): Promise<JournalTemplate> => ({
    id: row.id,
    name: await decryptString(keys.content, row.nameCt),
    body: await decryptString(keys.content, row.bodyCt),
    builtIn: false,
    updatedAt: row.updatedAt,
    version: row.version,
  });

  return {
    templates: {
      list: async () => {
        const { templates } = await api<{ templates: WireTemplate[] }>('/journal/templates');
        const result: JournalTemplate[] = [];
        for (const row of templates) result.push(await decryptTemplate(row));
        return result;
      },
      save: async (template) => {
        const payload = {
          id: template.id ?? crypto.randomUUID(),
          nameCt: await encryptString(keys.content, template.name),
          bodyCt: await encryptString(keys.content, template.body),
          formatVersion: FORMAT_VERSION,
        };
        if (template.version !== undefined) {
          const row = await api<WireTemplate>(`/journal/templates/${template.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', 'If-Match': String(template.version) },
            body: JSON.stringify(payload),
          });
          return decryptTemplate(row);
        }
        const row = await api<WireTemplate>('/journal/templates', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        return decryptTemplate(row);
      },
      remove: async (id) => { await api(`/journal/templates/${id}`, { method: 'DELETE' }); },
    },
    listEntries: (date) => list(date ? `?from=${date}&to=${date}` : ''),
    listDrafts: async (date) =>
      (await list(`${date ? `?from=${date}&to=${date}&` : '?'}includeDrafts=true`)).filter((record) => record.kind === 'draft'),
    listTrash: async () => {
      const { entries } = await api<{ entries: WireEntry[] }>('/journal/entries?includeTrash=true');
      const result: JournalRecord[] = [];
      for (const entry of entries) {
        if (!entry.deletedAt) continue;
        result.push(remember(await decrypt(entry.recordCt), entry.version));
      }
      return result;
    },
    createEntry: async (date, input) => {
      const id = crypto.randomUUID();
      const record: JournalRecord = {
        id,
        kind: 'entry',
        date,
        title: input.title ?? '',
        content: input.content,
        contentFormat: input.contentFormat ?? CONTENT_FORMAT,
        food: input.food ?? '',
        tags: input.tags ?? [],
        category: input.category ?? '',
        mood: input.mood ?? '',
        favourite: input.favourite ?? false,
        pinned: input.pinned ?? false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      const saved = await api<WireEntry>('/journal/entries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, date, kind: 'entry', recordCt: await encrypt(record), formatVersion: FORMAT_VERSION }),
      });
      return remember(await decrypt(saved.recordCt), saved.version);
    },
    saveDraft: async (date, input) => {
      const id = crypto.randomUUID();
      const record: JournalRecord = {
        id,
        kind: 'draft',
        date,
        title: input.title ?? '',
        content: input.content,
        contentFormat: input.contentFormat ?? CONTENT_FORMAT,
        food: input.food ?? '',
        tags: input.tags ?? [],
        category: input.category ?? '',
        mood: input.mood ?? '',
        favourite: false,
        pinned: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      const saved = await api<WireEntry>('/journal/entries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, date, kind: 'draft', recordCt: await encrypt(record), formatVersion: FORMAT_VERSION }),
      });
      return remember(await decrypt(saved.recordCt), saved.version);
    },
    updateEntry: withVersion,
    searchEntries: async (query) => {
      const needle = query.trim().toLowerCase();
      if (!needle) return [];
      return (await list('')).filter((record) =>
        [record.title, record.content, record.food, ...(record.tags ?? [])].join(' ').toLowerCase().includes(needle),
      );
    },
    queryEntries: async (filters: JournalFilters) => {
      const records = filters.includeTrash ? await (async () => {
        const { entries } = await api<{ entries: WireEntry[] }>('/journal/entries?includeTrash=true');
        const result: JournalRecord[] = [];
        for (const entry of entries) {
          if (!entry.deletedAt) continue;
          result.push(remember(await decrypt(entry.recordCt), entry.version));
        }
        return result;
      })() : await list('');
      return filterAndSortJournal(records, filters, (entry) => (entry.content ?? '').trim().split(/\s+/).filter(Boolean).length);
    },
    listRevisions: async (entryId) => {
      const { revisions } = await api<{ revisions: WireRevision[] }>(`/journal/entries/${entryId}/revisions`);
      const result: JournalRevision[] = [];
      for (const revision of revisions) {
        result.push({
          id: revision.id,
          savedAt: revision.savedAt,
          entry: { ...(await decrypt(revision.recordCt)), id: entryId },
        });
      }
      return result;
    },
    restoreRevision: async (entryId, revisionId) => {
      const revisions = await api<{ revisions: WireRevision[] }>(`/journal/entries/${entryId}/revisions`);
      const target = revisions.revisions.find((revision) => revision.id === revisionId);
      if (!target) throw new Error('Revision not found');
      const version = versions.get(entryId) ?? 1;
      const saved = await put<WireEntry>(`/journal/entries/${entryId}`, {
        recordCt: target.recordCt,
        formatVersion: target.formatVersion,
      }, String(version));
      return remember(await decrypt(saved.data.recordCt), saved.data.version);
    },
    moveToTrash: async (id) => {
      await api(`/journal/entries/${id}/trash`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'If-Match': String(versions.get(id) ?? 1) },
        body: '{}',
      });
      cache.delete(id);
      versions.delete(id);
    },
    restoreFromTrash: async (id) => {
      await api(`/journal/entries/${id}/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'If-Match': String(versions.get(id) ?? 1) },
        body: '{}',
      });
      const entry = await api<WireEntry>(`/journal/entries/${id}`);
      return remember(await decrypt(entry.recordCt), entry.version);
    },
    permanentlyDeleteTrash: async (id) => {
      await api(`/journal/entries/${id}`, { method: 'DELETE' });
      cache.delete(id);
      versions.delete(id);
    },
    wordCount: (entry) => (entry.content ?? '').trim().split(/\s+/).filter(Boolean).length,
    /** Phase 4: attachment accessors - stubbed for server mode; actual implementation in LocalDataSource. */
    createAttachment: async (_date: string, _name: string, _sizeBytes: number, _mimeType: string, _thumbnailBase64?: string) => {
      throw new Error('Attachment not supported in server mode without vault integration');
    },
    listAttachments: async (_date?: string) => {
      return [];
    },
  };
}
