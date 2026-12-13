import type { SessionKeys } from '@memoirly/crypto';
import type { NewEntryInput } from '@memoirly/vault';
import { api, put } from './api.js';
import { decryptString, encryptString } from './crypto-client.js';
import { filterAndSortJournal, TRACKER_KINDS, type JournalFilters, type JournalRecord, type JournalRevision, type JournalSource, type UnifiedTrashItem } from './journal-source.js';
import type { JournalTemplate } from './templates.js';
import { CONTENT_FORMAT } from './markdown.js';
import { filterPrivateProfiles, isPrivateProfileRecord } from './profile.js';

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

const toBase64Url = (bytes: Uint8Array): string => {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromBase64Url = (value: string): Uint8Array => {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
};

const ATTACHMENT_INNER_KIND = 'attachment';
const CHUNK_INNER_KIND = 'attachment-chunk';
const MAX_CHUNK_BYTES = 1_048_576;
const MAX_ATTACHMENT_BYTES = 52_428_800;
const MAX_CHUNKS_PER_ATTACHMENT = 50;

function serverTrashKind(kind: string | undefined): UnifiedTrashItem['kind'] {
  if (kind === 'collection') return 'collection';
  if (kind === 'timecapsule') return 'capsule';
  if (kind === 'draft') return 'draft';
  if (kind === ATTACHMENT_INNER_KIND) return 'attachment';
  if (kind && (TRACKER_KINDS as readonly string[]).includes(kind)) return 'tracker';
  return 'entry';
}

function serverTrashTitle(kind: UnifiedTrashItem['kind'], date?: string, trackerKind?: string): string {
  const label = kind === 'collection' ? 'Collection'
    : kind === 'capsule' ? 'Time Capsule'
    : kind === 'attachment' ? 'Attachment'
    : kind === 'draft' ? 'Draft entry'
    : kind === 'tracker' ? `${trackerKind || 'Tracker'} entry` : 'Journal entry';
  return date ? `${label} · ${date}` : label;
}

interface ServerAttachmentValue {
  kind: 'attachment';
  date: string;
  name: string;
  sizeBytes: number;
  mimeType: string;
  thumbnailBase64?: string;
  createdAt: string;
  chunkCount?: number;
  contentHash?: string;
}

interface ServerChunkValue {
  kind: 'attachment-chunk';
  attachmentId: string;
  chunkIndex: number;
  totalChunks: number;
  contentHash: string;
  data: string;
  aad: string;
  name: string;
  sizeBytes: number;
}

type AttachmentEnvelope = ServerAttachmentValue | ServerChunkValue;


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
      const plain = JSON.parse(await decryptString(keys.content, entry.recordCt)) as Omit<JournalRecord, 'kind'> & { kind?: string };
      if (plain.kind === ATTACHMENT_INNER_KIND || plain.kind === CHUNK_INNER_KIND) continue;
      result.push(remember(plain as JournalRecord, entry.version));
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

  // Attachments are stored as ordinary encrypted journal records: the API only
  // ever sees ciphertext, and the inner kind distinguishes them after decryption.
  const sha256Hex = async (data: Uint8Array): Promise<string> => {
    const digest = await crypto.subtle.digest('SHA-256', data as BufferSource);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  };

  const writeEnvelope = async (id: string, date: string, envelope: AttachmentEnvelope): Promise<void> => {
    const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : new Date().toISOString().slice(0, 10);
    await api('/journal/entries', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id,
        date: safeDate,
        kind: 'entry',
        recordCt: await encrypt(envelope),
        formatVersion: FORMAT_VERSION,
      }),
    });
  };

  const listEnvelopes = async <T extends AttachmentEnvelope>(kind: string): Promise<Array<{ id: string; value: T }>> => {
    const { entries } = await api<{ entries: WireEntry[] }>('/journal/entries');
    const out: Array<{ id: string; value: T }> = [];
    for (const row of entries) {
      try {
        const value = JSON.parse(await decryptString(keys.content, row.recordCt)) as T;
        if (value.kind === kind) out.push({ id: row.id, value });
      } catch { /* unrelated encrypted record */ }
    }
    return out;
  };

  const chunkIdentity = (attachmentId: string, index: number): string =>
    toBase64Url(new TextEncoder().encode(`${CHUNK_INNER_KIND}/${attachmentId}/${index}`));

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
    listAllEntries: () => list(''),
    listEntries: async (date) => filterPrivateProfiles(await list(date ? `?from=${date}&to=${date}` : '')),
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
    listUnifiedTrash: async () => {
      const { entries } = await api<{ entries: WireEntry[] }>('/journal/entries?includeTrash=true');
      const items: UnifiedTrashItem[] = [];
      for (const wire of entries) {
        if (!wire.deletedAt) continue;
        let record: JournalRecord;
        try { record = await decrypt(wire.recordCt); }
        catch { continue; /* ciphertext-only: skip unreadable envelope */ }
        const plainKind = (record as { kind?: string }).kind;
        if (plainKind === CHUNK_INNER_KIND || isPrivateProfileRecord(record)) continue;
        const kind = serverTrashKind(plainKind);
        const trackerKind = kind === 'tracker' ? plainKind : undefined;
        items.push({
          id: wire.id,
          kind,
          trackerKind,
          title: record.title || serverTrashTitle(kind, record.date, trackerKind),
          date: record.date,
          deletedAt: wire.deletedAt,
          sealed: kind === 'capsule' && !(record as { openedAt?: string }).openedAt,
        });
      }
      return items;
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
        attachments: input.attachments ?? [],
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
      return filterPrivateProfiles(await list('')).filter((record) =>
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
      return filterAndSortJournal(filterPrivateProfiles(records), filters, (entry) => (entry.content ?? '').trim().split(/\s+/).filter(Boolean).length);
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
      // Snapshot the newer current record before overwriting it so restore is reversible.
      const currentRow = await api<WireEntry>(`/journal/entries/${entryId}`);
      await api(`/journal/entries/${entryId}/revisions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: crypto.randomUUID(),
          entryId,
          recordCt: currentRow.recordCt,
          formatVersion: currentRow.formatVersion,
        }),
      });
      const version = currentRow.version;
      const saved = await put<WireEntry>(`/journal/entries/${entryId}`, {
        recordCt: target.recordCt,
        formatVersion: target.formatVersion,
      }, String(version));
      return remember(await decrypt(saved.data.recordCt), saved.data.version);
    },
    moveToTrash: async (id) => {
      // Read the current version from the server: a fresh source instance (e.g.
      // the Recently Deleted page) has an empty in-memory version map.
      const current = await api<WireEntry>(`/journal/entries/${id}`);
      await api(`/journal/entries/${id}/trash`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'If-Match': String(current.version) },
        body: '{}',
      });
      cache.delete(id);
      versions.delete(id);
      return id;
    },
    restoreFromTrash: async (id) => {
      // If-Match against the current server version prevents restoring over a
      // newer record; a version change between read and write is rejected.
      const current = await api<WireEntry>(`/journal/entries/${id}`);
      await api(`/journal/entries/${id}/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'If-Match': String(current.version) },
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
    /** Phase 4D: tracker soft-delete reuses the same version-checked journal
     * trash contract; tracker rows are ciphertext with a tracker kind. */
    moveTrackerToTrash: async (id, kind) => {
      const current = await api<WireEntry>(`/journal/entries/${id}`);
      if ((current.kind as string) !== kind) throw new Error('Record identity mismatch');
      await api(`/journal/entries/${id}/trash`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'If-Match': String(current.version) },
        body: '{}',
      });
      cache.delete(id);
      versions.delete(id);
      return id;
    },
    restoreTrackerFromTrash: async (trashId) => {
      const current = await api<WireEntry>(`/journal/entries/${trashId}`);
      await api(`/journal/entries/${trashId}/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'If-Match': String(current.version) },
        body: '{}',
      });
      return { id: trashId, kind: current.kind as string, value: await decrypt(current.recordCt) };
    },
    permanentlyDeleteTrackerTrash: async (trashId) => {
      await api(`/journal/entries/${trashId}`, { method: 'DELETE' });
      cache.delete(trashId);
      versions.delete(trashId);
    },
    wordCount: (entry) => (entry.content ?? '').trim().split(/\s+/).filter(Boolean).length,
    /** Phase 4: attachment accessors. Values are ciphertext at rest on the server. */
    createAttachment: async (date, name, sizeBytes, mimeType, thumbnailBase64?) => {
      if (!Number.isFinite(sizeBytes) || sizeBytes < 0 || sizeBytes > MAX_ATTACHMENT_BYTES) {
        throw new Error('Invalid attachment size');
      }
      const id = crypto.randomUUID();
      const value: ServerAttachmentValue = {
        kind: ATTACHMENT_INNER_KIND,
        date, name, sizeBytes, mimeType, thumbnailBase64,
        createdAt: new Date().toISOString(),
      };
      await writeEnvelope(id, date, value);
      return { id, kind: 'attachment' as const, value };
    },
    listAttachments: async (date?) => {
      const rows = await listEnvelopes<ServerAttachmentValue>(ATTACHMENT_INNER_KIND);
      return rows
        .filter((row) => !date || row.value.date === date)
        .map((row) => ({ id: row.id, value: row.value }));
    },
    createChunk: async (attachmentId, chunkIndex, totalChunks, plaintext, chunkName) => {
      const attachments = await listEnvelopes<ServerAttachmentValue>(ATTACHMENT_INNER_KIND);
      const manifest = attachments.find((row) => row.id === attachmentId);
      if (!manifest) throw new Error('Attachment not found');
      if (!Number.isInteger(totalChunks) || totalChunks < 1 || totalChunks > MAX_CHUNKS_PER_ATTACHMENT) {
        throw new Error('Invalid total chunks');
      }
      if (!Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex >= totalChunks) {
        throw new Error('Invalid chunk index');
      }
      if (manifest.value.chunkCount !== undefined && manifest.value.chunkCount !== totalChunks) {
        throw new Error('Chunk count mismatch');
      }
      if (plaintext.byteLength > MAX_CHUNK_BYTES) throw new Error('Chunk too large');
      const existing = (await listEnvelopes<ServerChunkValue>(CHUNK_INNER_KIND)).filter(
        (row) => row.value.attachmentId === attachmentId,
      );
      if (existing.some((row) => row.value.chunkIndex === chunkIndex)) throw new Error('Duplicate chunk');
      const written = existing.reduce((sum, row) => sum + row.value.sizeBytes, 0);
      if (written + plaintext.byteLength > manifest.value.sizeBytes) throw new Error('Attachment exceeds declared size');

      const id = crypto.randomUUID();
      const value: ServerChunkValue = {
        kind: CHUNK_INNER_KIND,
        attachmentId,
        chunkIndex,
        totalChunks,
        contentHash: await sha256Hex(plaintext),
        data: toBase64Url(plaintext),
        aad: chunkIdentity(attachmentId, chunkIndex),
        name: chunkName,
        sizeBytes: plaintext.byteLength,
      };
      await writeEnvelope(id, manifest.value.date, value);
      return { id, value };
    },
    listChunks: async (attachmentId) => {
      const rows = await listEnvelopes<ServerChunkValue>(CHUNK_INNER_KIND);
      return rows
        .filter((row) => row.value.attachmentId === attachmentId)
        .map((row) => ({ id: row.id, value: row.value }));
    },
    reconstructAttachment: async (attachmentId) => {
      const attachments = await listEnvelopes<ServerAttachmentValue>(ATTACHMENT_INNER_KIND);
      const manifest = attachments.find((row) => row.id === attachmentId);
      if (!manifest) throw new Error('Attachment not found');
      const chunks = (await listEnvelopes<ServerChunkValue>(CHUNK_INNER_KIND))
        .filter((row) => row.value.attachmentId === attachmentId);
      if (chunks.length === 0) throw new Error('No chunks found for attachment');
      const expected = manifest.value.chunkCount ?? chunks[0]!.value.totalChunks;
      if (chunks.length !== expected) throw new Error('Missing or extra chunks');
      chunks.sort((a, b) => a.value.chunkIndex - b.value.chunkIndex);
      for (let index = 0; index < chunks.length; index += 1) {
        if (chunks[index]!.value.chunkIndex !== index) throw new Error('Invalid chunk ordering');
        if (chunks[index]!.value.totalChunks !== expected) throw new Error('Chunk count mismatch');
      }
      const totalSize = chunks.reduce((sum, row) => sum + row.value.sizeBytes, 0);
      if (totalSize !== manifest.value.sizeBytes) throw new Error('Total size mismatch');
      const output = new Uint8Array(totalSize);
      let offset = 0;
      for (const chunk of chunks) {
        if (chunk.value.aad !== chunkIdentity(attachmentId, chunk.value.chunkIndex)) throw new Error('AAD mismatch');
        const data = fromBase64Url(chunk.value.data);
        if (data.byteLength !== chunk.value.sizeBytes) throw new Error('Chunk size mismatch');
        if (await sha256Hex(data) !== chunk.value.contentHash) throw new Error('Content hash mismatch');
        output.set(data, offset);
        offset += data.byteLength;
      }
      if (manifest.value.contentHash !== undefined && await sha256Hex(output) !== manifest.value.contentHash) {
        throw new Error('Manifest content hash mismatch');
      }
      return output;
    },
    bindAttachmentManifest: async (attachmentId, chunkCount, contentHash?) => {
      const row = (await listEnvelopes<ServerAttachmentValue>(ATTACHMENT_INNER_KIND)).find((item) => item.id === attachmentId);
      if (!row) throw new Error('Attachment not found');
      if (!Number.isInteger(chunkCount) || chunkCount < 1 || chunkCount > MAX_CHUNKS_PER_ATTACHMENT) {
        throw new Error('Invalid chunk count');
      }
      const bound: ServerAttachmentValue = { ...row.value, chunkCount, contentHash };
      const current = await api<WireEntry>(`/journal/entries/${attachmentId}`);
      await put(`/journal/entries/${attachmentId}`, {
        recordCt: await encrypt(bound), formatVersion: FORMAT_VERSION,
      }, String(current.version));
      return bound;
    },
    /** Phase 5D.3: rename the encrypted manifest in place with If-Match concurrency. */
    renameAttachment: async (attachmentId, name) => {
      if (typeof name !== 'string' || !name.trim()) throw new Error('Invalid attachment name');
      const row = (await listEnvelopes<ServerAttachmentValue>(ATTACHMENT_INNER_KIND)).find((item) => item.id === attachmentId);
      if (!row) throw new Error('Attachment not found');
      const renamed: ServerAttachmentValue = { ...row.value, name: name.trim() };
      const current = await api<WireEntry>(`/journal/entries/${attachmentId}`);
      await put(`/journal/entries/${attachmentId}`, {
        recordCt: await encrypt(renamed), formatVersion: FORMAT_VERSION,
      }, String(current.version));
      return { id: attachmentId, value: renamed };
    },
    moveAttachmentToTrash: async (attachmentId) => {
      // Server-mode trash is entry-level; mark the encrypted envelope as deleted
      // by moving it to the same journal trash flow (no plaintext is written).
      const row = (await listEnvelopes<ServerAttachmentValue>(ATTACHMENT_INNER_KIND)).find((item) => item.id === attachmentId);
      if (!row) throw new Error('Attachment not found');
      const current = await api<WireEntry>(`/journal/entries/${attachmentId}`);
      await api(`/journal/entries/${attachmentId}/trash`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'If-Match': String(current.version) },
        body: '{}',
      });
      return attachmentId;
    },
    deleteAttachment: async (attachmentId) => {
      // Reference-safe: never delete an attachment still used by an ordinary entry/capsule.
      const records = (await list('')) as unknown as Array<{ kind: string; attachments?: string[]; deletedAt?: string }>;
      const active = records.filter((r) => !r.deletedAt && r.kind === 'entry');
      for (const record of active) {
        if ((record.attachments ?? []).includes(attachmentId)) throw new Error('Attachment is still referenced by a journal entry');
      }
      const chunks = (await listEnvelopes<ServerChunkValue>(CHUNK_INNER_KIND)).filter((item) => item.value.attachmentId === attachmentId);
      for (const chunk of chunks) await api(`/journal/entries/${chunk.id}`, { method: 'DELETE' });
      await api(`/journal/entries/${attachmentId}`, { method: 'DELETE' });
      return chunks.length;
    },
    listAttachmentTrash: async () => {
      const { entries } = await api<{ entries: WireEntry[] }>('/journal/entries?includeTrash=true');
      const out: Array<{ id: string; deletedAt: string; attachmentId: string; attachment: import('@memoirly/vault').AttachmentValue }> = [];
      for (const row of entries) {
        if (!row.deletedAt) continue;
        try {
          const value = JSON.parse(await decryptString(keys.content, row.recordCt)) as { kind?: string };
          if (value.kind !== ATTACHMENT_INNER_KIND) continue;
          out.push({ id: row.id, deletedAt: row.deletedAt, attachmentId: row.id, attachment: value as import('@memoirly/vault').AttachmentValue });
        } catch { /* unrelated */ }
      }
      return out;
    },
    restoreAttachmentFromTrash: async (trashId) => {
      const current = await api<WireEntry>(`/journal/entries/${trashId}`);
      await api(`/journal/entries/${trashId}/restore`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'If-Match': String(current.version) }, body: '{}' });
      const value = JSON.parse(await decryptString(keys.content, current.recordCt)) as import('@memoirly/vault').AttachmentValue;
      return { id: trashId, value };
    },
    permanentlyDeleteAttachmentTrash: async (trashId) => {
      const chunks = (await listEnvelopes<ServerChunkValue>(CHUNK_INNER_KIND)).filter((item) => item.value.attachmentId === trashId);
      for (const chunk of chunks) await api(`/journal/entries/${chunk.id}`, { method: 'DELETE' });
      await api(`/journal/entries/${trashId}`, { method: 'DELETE' });
    },
  };
}
