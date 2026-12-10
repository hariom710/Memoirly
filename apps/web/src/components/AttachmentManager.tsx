import { useEffect, useState } from 'react';
import { Button, Card } from './ui.js';
import { formatBytes } from '../lib/attachments.js';
import type { JournalSource } from '../lib/journal-source.js';
import type { AttachmentValue } from '@memoirly/vault';

type TrashItem = { id: string; attachmentId: string; attachment: AttachmentValue };

/** Storage summary plus encrypted attachment trash with recovery and permanent deletion. */
export function AttachmentManager({ source }: { source: JournalSource }) {
  const [attachments, setAttachments] = useState<Array<{ id: string; value: AttachmentValue }>>([]);
  const [trash, setTrash] = useState<TrashItem[]>([]);
  const [confirm, setConfirm] = useState<TrashItem | null>(null);
  const [message, setMessage] = useState('');

  const refresh = () => {
    void source.listAttachments().then(setAttachments).catch((error) => setMessage(String(error)));
    void source.listAttachmentTrash().then((items) => setTrash(items)).catch(() => setTrash([]));
  };
  useEffect(refresh, [source]);

  const used = attachments.reduce((sum, item) => sum + item.value.sizeBytes, 0);

  return (
    <Card className="p-5">
      <h2 className="mb-2 text-lg font-semibold">Attachment storage</h2>
      <p className="text-sm text-muted" data-testid="storage-summary">
        {attachments.length} attachment{attachments.length === 1 ? '' : 's'} · {formatBytes(used)} used · encrypted locally
      </p>
      {attachments.length > 0 && (
        <ul className="mt-4 space-y-2" data-testid="attachment-list">
          {attachments.map((item) => (
            <li key={item.id} className="flex items-center gap-2 rounded-xl border p-2 text-sm">
              <span className="truncate">{item.value.name}</span>
              <span className="ml-auto text-xs text-muted">{formatBytes(item.value.sizeBytes)}</span>
              <Button className="px-3 py-1 text-xs" onClick={() => {
                void source.moveAttachmentToTrash(item.id).then(() => { setMessage('Attachment moved to trash.'); refresh(); }).catch((e) => setMessage(String(e)));
              }}>Move to trash</Button>
            </li>
          ))}
        </ul>
      )}
      {trash.length > 0 && (
        <div className="mt-4 space-y-2">
          <h3 className="text-sm font-semibold">Attachment trash</h3>
          {trash.map((item) => (
            <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-2 text-sm">
              <span className="truncate">{item.attachment.name}</span>
              <div className="flex gap-2">
                <Button className="px-3 py-1 text-xs" onClick={() => {
                  void source.restoreAttachmentFromTrash(item.id).then(() => { setMessage('Attachment restored.'); refresh(); }).catch((e) => setMessage(String(e)));
                }}>Restore</Button>
                <Button className="bg-lavender px-3 py-1 text-xs text-ink" onClick={() => setConfirm(item)}>Delete forever</Button>
              </div>
            </div>
          ))}
        </div>
      )}
      {confirm && (
        <div className="mt-3 rounded-xl border border-[color:var(--m-danger)] bg-[color:var(--m-danger-soft)] p-3 text-sm" role="alertdialog" aria-label="Confirm permanent deletion">
          <p>Permanently delete “{confirm.attachment.name}”? This cannot be undone.</p>
          <div className="mt-2 flex gap-2">
            <Button className="bg-danger px-3 py-1 text-xs text-on-accent" onClick={() => {
              void source.permanentlyDeleteAttachmentTrash(confirm.id).then(() => { setConfirm(null); setMessage('Deleted permanently.'); refresh(); }).catch((e) => setMessage(String(e)));
            }}>Confirm delete</Button>
            <Button className="bg-lavender px-3 py-1 text-xs text-ink" onClick={() => setConfirm(null)}>Cancel</Button>
          </div>
        </div>
      )}
      {message && <p role="status" className="mt-3 text-xs text-muted">{message}</p>}
    </Card>
  );
}
