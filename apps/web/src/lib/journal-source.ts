import type { Entry, NewEntryInput } from '@memoirly/vault';
import type { LocalDataSource } from './data-source.js';
import { isPrivateProfileRecord } from './profile.js';
import type { JournalTemplate } from './templates.js';

/** One logical entry, regardless of whether it lives in the local vault or the server API. */
export interface JournalRecord extends Entry {
  id: string;
  kind: 'entry' | 'draft' | 'timecapsule' | 'collection';
  /** Server-mode optimistic concurrency value; local vault records leave it unset. */
  version?: number;
}

export interface JournalRevision {
  id: string;
  savedAt: string;
  entry: JournalRecord;
}

/** A record in Recently Deleted, normalized across server and local modes. */
export interface UnifiedTrashItem {
  /** Opaque key accepted by the matching restore/permanent-delete operation. */
  id: string;
  kind: 'entry' | 'draft' | 'attachment' | 'collection' | 'capsule' | 'tracker';
  /** Specific tracker kind (mood, habit, …) when kind is 'tracker'. */
  trackerKind?: string;
  /** Safe generic description derived from encrypted record metadata. */
  title: string;
  /** Original record date when available. */
  date?: string;
  deletedAt: string;
  /** True when a Time Capsule has not been opened; its content is never exposed. */
  sealed?: boolean;
}

/** The eleven tracker kinds, shared by filters and labels. */
export const TRACKER_KINDS = [
  'mood', 'habit', 'meal', 'sleep', 'goal', 'gratitude',
  'dream', 'expense', 'task', 'milestone', 'timeline',
] as const;

export interface JournalFilters {
  query?: string;
  tag?: string;
  category?: string;
  mood?: string;
  from?: string;
  to?: string;
  favouritesOnly?: boolean;
  pinnedOnly?: boolean;
  includeTrash?: boolean;
  sortBy?: 'created' | 'updated' | 'title' | 'words';
  sortDir?: 'asc' | 'desc';
}

const EMPTY_FILTERS: JournalFilters = {};

/** All filtering happens on decrypted records in memory; no plaintext index is written. */
export function filterAndSortJournal(
  records: JournalRecord[],
  filters: JournalFilters,
  wordCount: (entry: Entry) => number,
): JournalRecord[] {
  const f = { ...EMPTY_FILTERS, ...filters };
  const needle = f.query?.trim().toLowerCase();
  const result = records.filter((record) => {
    // Unopened Time Capsules, Collections and the private profile record are not ordinary entries
    if (record.kind === 'timecapsule' || record.kind === 'collection') return false;
    if (isPrivateProfileRecord(record)) return false;
    if (needle && ![record.title, record.content, record.food, ...(record.tags ?? [])].join(' ').toLowerCase().includes(needle)) return false;
    if (f.tag && !(record.tags ?? []).some((tag) => tag.toLowerCase() === f.tag!.toLowerCase())) return false;
    if (f.category && (record.category ?? '').toLowerCase() !== f.category.toLowerCase()) return false;
    if (f.mood && (record.mood ?? '').toLowerCase() !== f.mood.toLowerCase()) return false;
    if (f.from && record.date && record.date < f.from) return false;
    if (f.to && record.date && record.date > f.to) return false;
    if (f.favouritesOnly && !record.favourite) return false;
    if (f.pinnedOnly && !record.pinned) return false;
    return true;
  });
  const value = (record: JournalRecord): string | number => {
    switch (f.sortBy) {
      case 'title': return (record.title ?? '').toLowerCase();
      case 'words': return wordCount(record);
      case 'created': return record.createdAt ?? record.updatedAt ?? '';
      default: return record.updatedAt ?? '';
    }
  };
  result.sort((a, b) => {
    const left = value(a);
    const right = value(b);
    const order = left < right ? -1 : left > right ? 1 : 0;
    return f.sortDir === 'asc' ? order : -order;
  });
  return result;
}

export interface TemplateSource {
  list(): Promise<JournalTemplate[]>;
  save(template: { id?: string; name: string; body: string; version?: number }): Promise<JournalTemplate>;
  remove(id: string): Promise<void>;
}

export interface JournalSource {
  templates: TemplateSource;
  /** Includes hidden internal records such as the private profile. Use only for internal profile access. */
  listAllEntries?(): Promise<JournalRecord[]>;
  listEntries(date?: string): Promise<JournalRecord[]>;
  listDrafts(date?: string): Promise<JournalRecord[]>;
  listTrash(): Promise<JournalRecord[]>;
  /** All supported recoverable records in one normalized, encrypted-safe view. */
  listUnifiedTrash(): Promise<UnifiedTrashItem[]>;
  createEntry(date: string, input: NewEntryInput): Promise<JournalRecord>;
  saveDraft(date: string, input: NewEntryInput): Promise<JournalRecord>;
  updateEntry(id: string, patch: Partial<NewEntryInput>): Promise<JournalRecord>;
  searchEntries(query: string): Promise<JournalRecord[]>;
  queryEntries(filters: JournalFilters): Promise<JournalRecord[]>;
  listRevisions(entryId: string): Promise<JournalRevision[]>;
  restoreRevision(entryId: string, revisionId: string): Promise<JournalRecord>;
  /** Returns the opaque key accepted by restoreFromTrash in this mode. */
  moveToTrash(id: string): Promise<string>;
  restoreFromTrash(id: string): Promise<JournalRecord>;
  permanentlyDeleteTrash(id: string): Promise<void>;
  wordCount(entry: Entry): number;
  /** Phase 4: attachment accessors. */
  createAttachment(date: string, name: string, sizeBytes: number, mimeType: string, thumbnailBase64?: string): Promise<{ id: string; kind: 'attachment'; value: import('@memoirly/vault').AttachmentValue }>;
  listAttachments(date?: string): Promise<Array<{ id: string; value: import('@memoirly/vault').AttachmentValue }>>;
  createChunk(attachmentId: string, chunkIndex: number, totalChunks: number, plaintext: Uint8Array, chunkName: string): Promise<{ id: string; value: import('@memoirly/vault').AttachmentChunkValue }>;
  listChunks(attachmentId: string): Promise<Array<{ id: string; value: import('@memoirly/vault').AttachmentChunkValue }>>;
  reconstructAttachment(attachmentId: string): Promise<Uint8Array>;
  bindAttachmentManifest(attachmentId: string, chunkCount: number, contentHash?: string): Promise<import('@memoirly/vault').AttachmentValue>;
  deleteAttachment(attachmentId: string): Promise<number>;
  renameAttachment(attachmentId: string, name: string): Promise<{ id: string; value: import('@memoirly/vault').AttachmentValue }>;
  moveAttachmentToTrash(attachmentId: string): Promise<string>;
  listAttachmentTrash(): Promise<Array<{ id: string; deletedAt: string; attachmentId: string; attachment: import('@memoirly/vault').AttachmentValue }>>;
  restoreAttachmentFromTrash(trashId: string): Promise<{ id: string; value: import('@memoirly/vault').AttachmentValue }>;
  permanentlyDeleteAttachmentTrash(trashId: string): Promise<void>;
  /** Encrypted tracker soft-delete/restore (one shared mechanism for all kinds). */
  moveTrackerToTrash(id: string, kind: string): Promise<string>;
  restoreTrackerFromTrash(trashId: string): Promise<{ id: string; kind: string; value: unknown }>;
  permanentlyDeleteTrackerTrash(trashId: string): Promise<void>;
}

function asRecord(entry: Entry, fallbackId?: string): JournalRecord {
  const id = entry.id ?? fallbackId;
  if (!id) throw new Error('Legacy entries are only available in the Diary');
  return { ...entry, id, kind: entry.kind === 'draft' ? 'draft' : 'entry' };
}

/** Map a stored entry's kind to a normalized trash kind. Never reads content. */
function entryTrashKind(kind: string | undefined): UnifiedTrashItem['kind'] {
  if (kind === 'collection') return 'collection';
  if (kind === 'timecapsule') return 'capsule';
  if (kind === 'draft') return 'draft';
  return 'entry';
}

/** Build a safe, generic description from encrypted record metadata only. */
function safeTrashTitle(kind: UnifiedTrashItem['kind'], date?: string, trackerKind?: string): string {
  const label = kind === 'collection' ? 'Collection'
    : kind === 'capsule' ? 'Time Capsule'
    : kind === 'attachment' ? 'Attachment'
    : kind === 'draft' ? 'Draft entry'
    : kind === 'tracker' ? `${trackerKind || 'Tracker'} entry` : 'Journal entry';
  return date ? `${label} · ${date}` : label;
}

export function localJournalSource(ds: LocalDataSource): JournalSource {
  return {
    templates: {
      list: async () => (await ds.listTemplates()).map((template) => ({ ...template, builtIn: false })),
      save: async (template) => ({ ...(await ds.saveTemplate(template)), builtIn: false }),
      remove: (id) => ds.deleteTemplate(id),
    },
    listAllEntries: async () => (await ds.listEntries()).filter((entry) => entry.id).map((entry) => asRecord(entry)),
    listEntries: async (date) => (await ds.listEntries(date)).filter((entry) => entry.id).map((entry) => asRecord(entry)),
    listDrafts: async (date) => (await ds.listDrafts(date)).map((entry) => asRecord(entry)),
    listTrash: async () => (await ds.listTrash()).map((item) => asRecord(item.entry, item.id)),
    listUnifiedTrash: async () => {
      const [entries, attachments, trackers] = await Promise.all([
        ds.listTrash(), ds.listAttachmentTrash(), ds.listTrackerTrash(),
      ]);
      const items: UnifiedTrashItem[] = [];
      for (const row of entries) {
        const kind = entryTrashKind(row.entry?.kind);
        const sealed = kind === 'capsule' && !row.entry?.openedAt;
        items.push({
          id: row.id,
          kind,
          title: row.entry?.title || safeTrashTitle(kind, row.entry?.date),
          date: row.entry?.date,
          deletedAt: row.deletedAt,
          sealed,
        });
      }
      for (const row of attachments) {
        items.push({
          id: row.id,
          kind: 'attachment',
          title: row.attachment.name || safeTrashTitle('attachment'),
          date: row.attachment.date,
          deletedAt: row.deletedAt,
        });
      }
      for (const row of trackers) {
        const value = row.value as { date?: string } | undefined;
        items.push({
          id: row.id,
          kind: 'tracker',
          trackerKind: row.trackerKind,
          title: safeTrashTitle('tracker', value?.date, row.trackerKind),
          date: value?.date,
          deletedAt: row.deletedAt,
        });
      }
      return items;
    },
    createEntry: async (date, input) => asRecord(await ds.createEntry(date, input)),
    saveDraft: async (date, input) => asRecord(await ds.saveDraft(date, input)),
    updateEntry: async (id, patch) => asRecord(await ds.updateEntry(id, patch)),
    searchEntries: async (query) => (await ds.searchEntries(query)).map((entry) => asRecord(entry)),
    queryEntries: async (filters) => {
      const records = filters.includeTrash
        ? (await ds.listTrash()).map((item) => asRecord(item.entry, item.id))
        : (await ds.listEntries()).filter((entry) => entry.id).map((entry) => asRecord(entry));
      return filterAndSortJournal(records, filters, (entry) => ds.wordCount(entry));
    },
    listRevisions: async (id) =>
      (await ds.listRevisions(id)).map((revision) => ({
        id: revision.id,
        savedAt: revision.savedAt,
        entry: asRecord(revision.entry),
      })),
    restoreRevision: async (entryId, revisionId) => asRecord(await ds.restoreRevision(entryId, revisionId)),
    moveToTrash: async (id) => ds.moveToTrash(id),
    restoreFromTrash: async (id) => asRecord(await ds.restoreFromTrash(id)),
    permanentlyDeleteTrash: async (id) => ds.permanentlyDeleteTrash(id),
    wordCount: (entry) => ds.wordCount(entry),
    /** Phase 4: attachment accessors. */
    createAttachment: async (date, name, sizeBytes, mimeType, thumbnailBase64?) => {
      return await ds.createAttachment(date, name, sizeBytes, mimeType, thumbnailBase64);
    },
    listAttachments: async (date?) => {
      return await ds.listAttachments(date);
    },
    createChunk: async (attachmentId, chunkIndex, totalChunks, plaintext, chunkName) =>
      ds.createChunk(attachmentId, chunkIndex, totalChunks, plaintext, chunkName),
    listChunks: async (attachmentId) => ds.listChunks(attachmentId),
    reconstructAttachment: async (attachmentId) => ds.reconstructAttachment(attachmentId),
    bindAttachmentManifest: async (attachmentId, chunkCount, contentHash?) => ds.bindAttachmentManifest(attachmentId, chunkCount, contentHash),
    deleteAttachment: async (attachmentId) => ds.deleteAttachment(attachmentId),
    renameAttachment: async (attachmentId, name) => ds.renameAttachment(attachmentId, name),
    moveAttachmentToTrash: async (attachmentId) => ds.moveAttachmentToTrash(attachmentId),
    listAttachmentTrash: async () => ds.listAttachmentTrash(),
    restoreAttachmentFromTrash: async (trashId) => ds.restoreAttachmentFromTrash(trashId),
    permanentlyDeleteAttachmentTrash: async (trashId) => ds.permanentlyDeleteAttachmentTrash(trashId),
    /** Phase 4D: shared encrypted tracker trash. */
    moveTrackerToTrash: async (id, kind) => ds.moveTrackerToTrash(id, kind),
    restoreTrackerFromTrash: async (trashId) => ds.restoreTrackerFromTrash(trashId),
    permanentlyDeleteTrackerTrash: async (trashId) => ds.permanentlyDeleteTrackerTrash(trashId),
  };
}
