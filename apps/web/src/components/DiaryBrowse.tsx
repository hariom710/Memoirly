import { useCallback, useEffect, useState } from 'react';
import type { JournalFilters, JournalRecord, JournalSource } from '../lib/journal-source.js';
import { useSecurityEpoch } from '../lib/lock-events.js';
import { recordAction } from '../lib/action-history.js';
import { duplicateJournalEntry } from '../lib/attachments.js';
import { JournalBrowser } from './JournalBrowser.js';

/**
 * Self-contained all-entries browser for the Diary screens (server and local).
 * Decrypted records and filters live only in memory and are cleared on any
 * security reset. Opening an entry hands its date back to the Diary editor.
 */
export function DiaryBrowse({ source, onOpenDate }: {
  source: JournalSource;
  onOpenDate: (date: string) => void;
}) {
  const [filters, setFilters] = useState<JournalFilters>({});
  const [entries, setEntries] = useState<JournalRecord[]>([]);
  const [hasAttachments, setHasAttachments] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const epoch = useSecurityEpoch();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setEntries(await source.queryEntries({ ...filters, includeTrash: false }));
    } catch (cause) {
      setMessage(String(cause));
    } finally {
      setLoading(false);
    }
  }, [source, filters]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    setEntries([]);
    setFilters({});
    setHasAttachments(false);
    setMessage('');
  }, [epoch]);

  const mutate = async (label: string, action: () => Promise<void>, undo: () => Promise<void>, redo: () => Promise<void>) => {
    try {
      await action();
      recordAction({ label, undo, redo, toast: true });
      await load();
    } catch (cause) {
      setMessage(String(cause));
    }
  };

  return (
    <div>
      {message && <p role="alert" aria-live="polite" className="m-notice mb-2 px-3 py-2 text-danger">{message}</p>}
      <JournalBrowser
        source={source}
        entries={entries}
        loading={loading}
        filters={filters}
        onFiltersChange={setFilters}
        onSearch={() => void load()}
        onClearFilters={() => { setFilters({}); setHasAttachments(false); }}
        hasAttachments={hasAttachments}
        onHasAttachmentsChange={setHasAttachments}
        handlers={{
          onOpen: (entry) => { if (entry.date) onOpenDate(entry.date); },
          onTrash: (entry) => void mutate('Entry moved to trash', async () => { await source.moveToTrash(entry.id); }, async () => { await source.restoreFromTrash(entry.id); }, async () => { await source.moveToTrash(entry.id); }),
          onFavourite: (entry, next) => void mutate(next ? 'Favourited entry' : 'Unfavourited entry', async () => { await source.updateEntry(entry.id, { favourite: next }); }, async () => { await source.updateEntry(entry.id, { favourite: !next }); }, async () => { await source.updateEntry(entry.id, { favourite: next }); }),
          onPin: (entry, next) => void mutate(next ? 'Pinned entry' : 'Unpinned entry', async () => { await source.updateEntry(entry.id, { pinned: next }); }, async () => { await source.updateEntry(entry.id, { pinned: !next }); }, async () => { await source.updateEntry(entry.id, { pinned: next }); }),
          onDuplicate: (entry) => {
            let copyId = '';
            void mutate(
              'Duplicated entry',
              async () => { const copy = await duplicateJournalEntry(source, entry, entry.date ?? ''); copyId = copy.id; },
              async () => { await source.moveToTrash(copyId); },
              async () => { await source.restoreFromTrash(copyId); },
            );
          },
        }}
      />
    </div>
  );
}
