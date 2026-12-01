import type { Entry, NewEntryInput } from '@memoirly/vault';
import type { LocalDataSource } from './data-source.js';
import type { JournalTemplate } from './templates.js';

/** One logical entry, regardless of whether it lives in the local vault or the server API. */
export interface JournalRecord extends Entry {
  id: string;
  kind: 'entry' | 'draft';
  /** Server-mode optimistic concurrency value; local vault records leave it unset. */
  version?: number;
}

export interface JournalRevision {
  id: string;
  savedAt: string;
  entry: JournalRecord;
}

export interface TemplateSource {
  list(): Promise<JournalTemplate[]>;
  save(template: { id?: string; name: string; body: string; updatedAt?: string }): Promise<JournalTemplate>;
  remove(id: string): Promise<void>;
}

export interface JournalSource {
  templates: TemplateSource;
  listEntries(date?: string): Promise<JournalRecord[]>;
  listDrafts(date?: string): Promise<JournalRecord[]>;
  listTrash(): Promise<JournalRecord[]>;
  createEntry(date: string, input: NewEntryInput): Promise<JournalRecord>;
  saveDraft(date: string, input: NewEntryInput): Promise<JournalRecord>;
  updateEntry(id: string, patch: Partial<NewEntryInput>): Promise<JournalRecord>;
  searchEntries(query: string): Promise<JournalRecord[]>;
  listRevisions(entryId: string): Promise<JournalRevision[]>;
  restoreRevision(entryId: string, revisionId: string): Promise<JournalRecord>;
  moveToTrash(id: string): Promise<void>;
  restoreFromTrash(id: string): Promise<JournalRecord>;
  permanentlyDeleteTrash(id: string): Promise<void>;
  wordCount(entry: Entry): number;
}

function asRecord(entry: Entry, fallbackId?: string): JournalRecord {
  const id = entry.id ?? fallbackId;
  if (!id) throw new Error('Legacy entries are only available in the Diary');
  return { ...entry, id, kind: entry.kind === 'draft' ? 'draft' : 'entry' };
}

export function localJournalSource(ds: LocalDataSource): JournalSource {
  return {
    templates: {
      list: async () => (await ds.listTemplates()).map((template) => ({ ...template, builtIn: false })),
      save: async (template) => ({ ...(await ds.saveTemplate(template)), builtIn: false }),
      remove: (id) => ds.deleteTemplate(id),
    },
    listEntries: async (date) => (await ds.listEntries(date)).filter((entry) => entry.id).map((entry) => asRecord(entry)),
    listDrafts: async (date) => (await ds.listDrafts(date)).map((entry) => asRecord(entry)),
    listTrash: async () => (await ds.listTrash()).map((item) => asRecord(item.entry, item.id)),
    createEntry: async (date, input) => asRecord(await ds.createEntry(date, input)),
    saveDraft: async (date, input) => asRecord(await ds.saveDraft(date, input)),
    updateEntry: async (id, patch) => asRecord(await ds.updateEntry(id, patch)),
    searchEntries: async (query) => (await ds.searchEntries(query)).map((entry) => asRecord(entry)),
    listRevisions: async (id) =>
      (await ds.listRevisions(id)).map((revision) => ({
        id: revision.id,
        savedAt: revision.savedAt,
        entry: asRecord(revision.entry),
      })),
    restoreRevision: async (entryId, revisionId) => asRecord(await ds.restoreRevision(entryId, revisionId)),
    moveToTrash: async (id) => { await ds.moveToTrash(id); },
    restoreFromTrash: async (id) => asRecord(await ds.restoreFromTrash(id)),
    permanentlyDeleteTrash: async (id) => ds.permanentlyDeleteTrash(id),
    wordCount: (entry) => ds.wordCount(entry),
  };
}
