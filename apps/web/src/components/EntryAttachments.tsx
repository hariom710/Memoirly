import { useCallback, useEffect, useRef, useState } from 'react';
import { AttachmentUpload } from './AttachmentUpload.js';
import { AttachmentGallery, AttachmentPreviewDialog, AudioRecorder, type AttachmentItem } from './AttachmentPreview.js';
import { AttachmentManager } from './AttachmentManager.js';
import { Button } from './ui.js';
import { attachmentCategory, downloadAttachment, formatBytes, type UploadResult } from '../lib/attachments.js';
import type { JournalSource } from '../lib/journal-source.js';
import { subscribeSecurityReset, watchLockEvents } from '../lib/lock-events.js';
import { recordAction } from '../lib/action-history.js';

/**
 * Shared, entry-scoped attachment UI. All persistence goes through JournalSource:
 * server mode stores ciphertext envelopes, local mode stores encrypted vault records.
 * Ownership is keyed by the owning entry date and enforced on every mutating action.
 */
export function EntryAttachments({ source, date, disabled = false }: {
  source: JournalSource;
  date: string;
  disabled?: boolean;
}) {
  const [items, setItems] = useState<AttachmentItem[]>([]);
  const [preview, setPreview] = useState<{ items: AttachmentItem[]; index: number } | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [error, setError] = useState('');
  const [showManager, setShowManager] = useState(false);
  const generation = useRef(0);

  const refresh = useCallback(async () => {
    const seq = ++generation.current;
    try {
      const all = await source.listAttachments(date);
      if (seq !== generation.current) return;
      // Ownership guard: only records explicitly bound to this entry's date.
      setItems(all.filter((item) => item.value.date === date));
    } catch (cause) {
      if (seq === generation.current) setError(String(cause));
    }
  }, [source, date]);

  useEffect(() => {
    void refresh();
    return () => { generation.current += 1; };
  }, [refresh]);

  // Lock, logout, vault switch and browser sleep clear decrypted UI state immediately.
  useEffect(() => {
    const clear = () => {
      generation.current += 1;
      setItems([]);
      setPreview(null);
      setRenaming(null);
      setShowManager(false);
      setError('');
    };
    const unsubscribe = subscribeSecurityReset(clear);
    const stopWatching = watchLockEvents(clear);
    return () => { unsubscribe(); stopWatching(); };
  }, []);

  const owns = (item: AttachmentItem) => item.value.date === date;

  const onAttach = (result: UploadResult) => {
    void refresh();
    let trashId = '';
    recordAction({
      label: 'Attachment added',
      undo: async () => { trashId = await source.moveAttachmentToTrash(result.id); await refresh(); },
      redo: async () => { if (trashId) await source.restoreAttachmentFromTrash(trashId); await refresh(); },
      toast: true,
    });
  };

  const remove = async (item: AttachmentItem) => {
    if (!owns(item)) { setError('This attachment belongs to another entry.'); return; }
    try {
      const trashId = await source.moveAttachmentToTrash(item.id);
      recordAction({
        label: 'Attachment removed',
        undo: async () => { await source.restoreAttachmentFromTrash(trashId); await refresh(); },
        redo: async () => { await source.moveAttachmentToTrash(item.id); await refresh(); },
        toast: true,
      });
      await refresh();
    } catch (cause) {
      setError(String(cause));
    }
  };

  const rename = async () => {
    if (!renaming) return;
    if (!items.some((item) => item.id === renaming.id && owns(item))) {
      setError('This attachment belongs to another entry.');
      return;
    }
    if (!renaming.name.trim()) { setError('Name cannot be empty.'); return; }
    try {
      await source.renameAttachment(renaming.id, renaming.name.trim());
      setRenaming(null);
      setError('');
      await refresh();
    } catch (cause) {
      setError(String(cause));
    }
  };

  const download = async (item: AttachmentItem) => {
    if (!owns(item)) { setError('This attachment belongs to another entry.'); return; }
    try {
      await downloadAttachment(source, item.id, item.value.name, item.value.mimeType);
    } catch (cause) {
      setError(String(cause));
    }
  };

  const nonImages = items.filter((item) => attachmentCategory(item.value.mimeType) !== 'image');

  return (
    <div className="mt-4 space-y-3" data-testid="entry-attachments">
      <div className="flex flex-wrap items-center gap-2">
        <Button className="bg-lavender text-ink" disabled={disabled} onClick={() => setShowManager((current) => !current)}>
          Manage attachments
        </Button>
      </div>
      {error && <p role="alert" aria-live="polite" className="m-notice px-3 py-2 text-xs text-danger">{error}</p>}
      {!disabled && (
        <>
          <AttachmentUpload
            source={source}
            date={date}
            onAttach={onAttach}
            onError={setError}
            existingNames={items.map((item) => item.value.name)}
          />
          <AudioRecorder source={source} onSave={onAttach} onCancel={() => setError('Recording discarded.')} />
        </>
      )}
      {items.length > 0 ? (
        <>
          <AttachmentGallery
            items={items}
            onOpen={(index) => setPreview({ items, index })}
            onRemove={(item) => void remove(item)}
          />
          <ul className="flex flex-wrap gap-2" data-testid="entry-attachment-cards">
            {nonImages.map((item) => {
              const category = attachmentCategory(item.value.mimeType);
              return (
                <li key={item.id} className="flex items-center gap-2 rounded-xl border border-black/5 bg-surface/60 px-3 py-2 text-xs">
                  <span className="font-medium">{category.toUpperCase()}</span>
                  <span className="max-w-32 truncate" title={item.value.name}>{item.value.name}</span>
                  <span className="text-muted">{formatBytes(item.value.sizeBytes)}</span>
                  <button type="button" className="text-brand hover:underline" onClick={() => {
                    if (category === 'pdf' || category === 'audio') setPreview({ items, index: items.indexOf(item) });
                    else void download(item);
                  }}>{category === 'document' ? 'Download' : 'Preview'}</button>
                  <button type="button" className="text-brand hover:underline" onClick={() => setRenaming({ id: item.id, name: item.value.name })}>Rename</button>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <p className="text-xs text-muted" data-testid="entry-attachments-empty">No attachments yet.</p>
      )}
      {renaming && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-black/5 bg-surface/60 p-3">
          <label className="text-xs text-muted" htmlFor="attachment-rename">New name</label>
          <input
            id="attachment-rename"
            className="rounded-xl border px-3 py-2 text-sm"
            value={renaming.name}
            onChange={(event) => setRenaming({ ...renaming, name: event.target.value })}
          />
          <Button onClick={() => void rename()}>Save</Button>
          <Button onClick={() => setRenaming(null)}>Cancel</Button>
        </div>
      )}
      {preview && (
        <AttachmentPreviewDialog
          source={source}
          items={preview.items}
          index={preview.index}
          onClose={() => setPreview(null)}
          onNavigate={(index) => setPreview({ ...preview, index })}
          onDelete={(item) => void remove(item)}
        />
      )}
      {showManager && <AttachmentManager source={source} />}
    </div>
  );
}
