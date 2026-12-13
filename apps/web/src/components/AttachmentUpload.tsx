import { useCallback, useRef, useState } from 'react';
import { Card, Input } from './ui.js';
import { formatBytes, uploadFile, validateFile, type UploadResult } from '../lib/attachments.js';
import type { JournalSource } from '../lib/journal-source.js';

interface UploadState {
  id: string;
  file: File;
  progress: number;
  error?: string;
  controller: AbortController;
  done: boolean;
}

/** Drag-and-drop, multi-file encrypted upload with progress and cancellation. */
export function AttachmentUpload({
  source,
  onAttach,
  onError,
  existingNames = [],
  date = '',
}: {
  source: JournalSource;
  onAttach: (result: UploadResult) => void;
  onError: (message: string) => void;
  existingNames?: string[];
  /** Owning entry date; bound into the encrypted attachment manifest. */
  date?: string;
}) {
  const [uploads, setUploads] = useState<UploadState[]>([]);
  const [dragging, setDragging] = useState(false);
  const counter = useRef(0);

  const update = useCallback((id: string, patch: Partial<UploadState>) => {
    setUploads((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }, []);

  /** Shared upload runner so cancelled/failed files can be retried from the retained File. */
  const run = useCallback(async (state: UploadState) => {
    try {
      const result = await uploadFile(source, state.file, {
        date,
        signal: state.controller.signal,
        onProgress: (fraction) => update(state.id, { progress: fraction }),
      });
      update(state.id, { progress: 1, done: true });
      onAttach(result);
    } catch (error) {
      const cancelled = error instanceof DOMException && error.name === 'AbortError';
      update(state.id, { error: cancelled ? 'Cancelled' : String(error), done: true });
      if (!cancelled) onError(`${state.file.name}: ${String(error)}`);
    }
  }, [date, onAttach, onError, source, update]);

  const enqueue = useCallback((files: FileList | File[]) => {
    const incoming = Array.from(files);
    const acceptedNames = [...existingNames, ...uploads.map((u) => u.file.name)];
    const next: UploadState[] = [];
    for (const file of incoming) {
      const error = validateFile(file, acceptedNames);
      if (error) {
        onError(error);
        continue;
      }
      acceptedNames.push(file.name);
      next.push({
        id: `upload-${Date.now()}-${counter.current++}`,
        file,
        progress: 0,
        controller: new AbortController(),
        done: false,
      });
    }
    if (next.length === 0) return;
    setUploads((current) => [...current, ...next]);
    // Sequential processing keeps memory bounded to one file at a time.
    void (async () => {
      for (const state of next) await run(state);
    })();
  }, [existingNames, run, uploads]);

  const cancel = (id: string) => {
    const item = uploads.find((u) => u.id === id);
    if (item && !item.done) item.controller.abort();
  };

  /** Reuses the retained File with a fresh controller; no orphan chunks are left by a failed attempt. */
  const retry = (id: string) => {
    const item = uploads.find((u) => u.id === id);
    if (!item) return;
    const controller = new AbortController();
    update(id, { controller, progress: 0, error: undefined, done: false });
    void run({ ...item, controller, progress: 0, error: undefined, done: false });
  };

  return (
    <div className="space-y-3">
      <Card className="p-5">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Add attachments</h3>
          <span className="text-xs text-muted">Images, PDF, documents, audio · up to {formatBytes(50 * 1024 * 1024)} each</span>
        </div>
        <label htmlFor="attachment-input" className="sr-only">Choose files</label>
        <Input
          id="attachment-input"
          type="file"
          multiple
          accept="image/*,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/*,audio/*"
          className="text-sm"
          onChange={(event) => {
            if (event.target.files) enqueue(event.target.files);
            event.target.value = '';
          }}
        />
        <div
          onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            if (event.dataTransfer.files.length) enqueue(event.dataTransfer.files);
          }}
          className={`mt-3 rounded-2xl border-2 border-dashed p-4 text-center text-sm transition ${dragging ? 'border-brand bg-lavender text-brand' : 'border-black/10 text-muted'}`}
          data-testid="attachment-dropzone"
        >
          Drop files here or choose above
        </div>
      </Card>

      {uploads.length > 0 && (
        <ul className="space-y-2" data-testid="upload-list">
          {uploads.map((item) => (
            <li key={item.id} className="rounded-xl border border-black/5 bg-surface/60 p-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-medium">{item.file.name}</span>
                <span className="shrink-0 text-xs text-muted">{formatBytes(item.file.size)}</span>
                {!item.done && (
                  <button type="button" className="text-xs text-brand underline" onClick={() => cancel(item.id)}>Cancel</button>
                )}
              </div>
              {item.error ? (
                <p role="alert" className="mt-1 text-xs text-danger">
                  {item.error}
                  <button type="button" className="ml-2 text-brand underline" onClick={() => retry(item.id)}>Retry</button>
                </p>
              ) : (
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-lavender" role="progressbar" aria-valuenow={Math.round(item.progress * 100)} aria-valuemin={0} aria-valuemax={100}>
                  <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${Math.round(item.progress * 100)}%` }} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
