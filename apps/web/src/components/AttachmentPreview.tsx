import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Card } from './ui.js';
import { attachmentCategory, attachmentObjectUrl, downloadAttachment, formatBytes, uploadFile } from '../lib/attachments.js';
import { watchLockEvents } from '../lib/lock-events.js';
import type { AttachmentValue } from '@memoirly/vault';
import type { JournalSource } from '../lib/journal-source.js';

export interface AttachmentItem {
  id: string;
  value: AttachmentValue;
}

/** Photo grid with bounded, lazy previews. */
export function AttachmentGallery({
  items,
  onOpen,
  onRemove,
}: {
  items: AttachmentItem[];
  onOpen: (index: number) => void;
  onRemove: (item: AttachmentItem) => void;
}) {
  const photos = items.filter((item) => attachmentCategory(item.value.mimeType) === 'image');
  if (photos.length === 0) {
    return <p className="text-sm text-muted">No photos attached yet.</p>;
  }
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4" data-testid="photo-gallery">
      {photos.map((item, index) => (
        <li key={item.id} className="group relative overflow-hidden rounded-2xl border border-black/5 bg-surface">
          {item.value.thumbnailBase64 ? (
            <img
              src={item.value.thumbnailBase64}
              alt={item.value.name}
              loading="lazy"
              className="aspect-square w-full object-cover"
            />
          ) : (
            <div className="flex aspect-square items-center justify-center bg-lavender text-xs text-muted">Image</div>
          )}
          <div className="flex items-center justify-between gap-1 p-2 text-xs">
            <span className="truncate" title={item.value.name}>{item.value.name}</span>
            <div className="flex shrink-0 gap-1">
              <button type="button" className="text-brand hover:underline" onClick={() => onOpen(index)}>Preview</button>
              <button type="button" className="text-red-600 hover:underline" onClick={() => onRemove(item)}>Remove</button>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Accessible modal preview: images, PDFs and audio, with navigation and zoom. */
export function AttachmentPreviewDialog({
  source,
  items,
  index,
  onClose,
  onNavigate,
  onDelete,
}: {
  source: JournalSource;
  items: AttachmentItem[];
  index: number;
  onClose: () => void;
  onNavigate: (index: number) => void;
  onDelete: (item: AttachmentItem) => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [error, setError] = useState('');
  const current = items[index];
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  const release = useCallback(() => {
    setUrl((currentUrl) => {
      if (currentUrl) URL.revokeObjectURL(currentUrl);
      return null;
    });
  }, []);

  useEffect(() => {
    if (!current) return;
    let active = true;
    setError('');
    setZoom(1);
    release();
    void attachmentObjectUrl(source, current.id, current.value.mimeType)
      .then((next) => { if (active) setUrl(next); else URL.revokeObjectURL(next); })
      .catch((err) => { if (active) setError(String(err)); });
    return () => { active = false; };
  }, [current?.id, source, release]);

  useEffect(() => () => release(), [release]);
  useEffect(() => watchLockEvents(() => { release(); closeRef.current(); }), [release]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      else if (event.key === 'ArrowRight' && index < items.length - 1) onNavigate(index + 1);
      else if (event.key === 'ArrowLeft' && index > 0) onNavigate(index - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, items.length, onClose, onNavigate]);

  if (!current) return null;
  const category = attachmentCategory(current.value.mimeType);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label={`Preview ${current.value.name}`}>
      <Card className="max-h-full w-full max-w-4xl overflow-auto p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate font-semibold">{current.value.name}</p>
            <p className="text-xs text-muted">{formatBytes(current.value.sizeBytes)} · {current.value.mimeType}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {category === 'image' && (
              <>
                <Button className="px-3 py-1 text-xs" aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}>−</Button>
                <span className="text-xs text-muted">{Math.round(zoom * 100)}%</span>
                <Button className="px-3 py-1 text-xs" aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(3, z + 0.25))}>+</Button>
              </>
            )}
            <Button className="px-3 py-1 text-xs" onClick={() => void downloadAttachment(source, current.id, current.value.name, current.value.mimeType)}>Download</Button>
            <Button className="bg-lavender px-3 py-1 text-xs text-ink" onClick={() => { onDelete(current); onClose(); }}>Delete</Button>
            <Button className="px-3 py-1 text-xs" onClick={onClose} aria-label="Close preview">Close</Button>
          </div>
        </div>
        {error && <p role="alert" className="mb-2 text-sm text-red-600">{error}</p>}
        {!url && !error && <p className="p-8 text-center text-sm text-muted">Decrypting preview…</p>}
        {url && category === 'image' && (
          <div className="flex justify-center overflow-auto rounded-2xl bg-black/5 p-2">
            <img src={url} alt={current.value.name} style={{ transform: `scale(${zoom})` }} className="max-h-[70vh] max-w-full object-contain transition-transform" />
          </div>
        )}
        {url && category === 'pdf' && (
          <div className="rounded-2xl border p-2">
            <p className="mb-2 text-xs text-red-600">Local preview only. PDFs may contain links — do not open untrusted documents.</p>
            <iframe title={current.value.name} src={url} sandbox="" className="h-[70vh] w-full rounded-xl" />
          </div>
        )}
        {url && category === 'audio' && <AudioPlayer url={url} name={current.value.name} />}
        {url && category === 'document' && (
          <div className="rounded-2xl border p-4 text-sm">
            <p>No safe inline preview is available for this document type.</p>
            <Button className="mt-3 px-3 py-1 text-xs" onClick={() => void downloadAttachment(source, current.id, current.value.name, current.value.mimeType)}>Download to view</Button>
          </div>
        )}
        <div className="mt-3 flex items-center justify-between text-xs text-muted">
          <span>{index + 1} of {items.length}</span>
          <div className="flex gap-2">
            <Button className="px-3 py-1 text-xs" disabled={index === 0} onClick={() => onNavigate(index - 1)}>Previous</Button>
            <Button className="px-3 py-1 text-xs" disabled={index === items.length - 1} onClick={() => onNavigate(index + 1)}>Next</Button>
          </div>
        </div>
      </Card>
    </div>
  );
}

function AudioPlayer({ url, name }: { url: string; name: string }) {
  const ref = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  return (
    <div className="rounded-2xl border p-4" data-testid="audio-player">
      <p className="mb-2 text-sm font-medium">{name}</p>
      <audio
        ref={ref}
        src={url}
        onLoadedMetadata={(event) => setDuration(event.currentTarget.duration || 0)}
        onTimeUpdate={(event) => setPosition(event.currentTarget.currentTime)}
        onEnded={() => setPlaying(false)}
        controls
        className="w-full"
      />
      <div className="mt-2 flex items-center gap-2 text-xs text-muted">
        <Button className="px-3 py-1 text-xs" onClick={() => {
          const audio = ref.current;
          if (!audio) return;
          if (playing) audio.pause(); else void audio.play();
          setPlaying(!playing);
        }}>{playing ? 'Pause' : 'Play'}</Button>
        <input type="range" min={0} max={duration || 1} step={0.1} value={position} aria-label="Seek" onChange={(event) => { if (ref.current) ref.current.currentTime = Number(event.target.value); }} className="flex-1" />
        <span>{formatTime(position)} / {formatTime(duration)}</span>
      </div>
    </div>
  );
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds)) return '0:00';
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}

/** Local microphone recording with explicit permission, lifecycle cleanup and encrypted save. */
export function AudioRecorder({
  source,
  onSave,
  onCancel,
}: {
  source: JournalSource;
  onSave: (result: { id: string; value: AttachmentValue }) => void;
  onCancel: () => void;
}) {
  const [state, setState] = useState<'idle' | 'recording' | 'preview' | 'error'>('idle');
  const [seconds, setSeconds] = useState(0);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const timer = useRef<number | null>(null);
  const stream = useRef<MediaStream | null>(null);

  const stopResources = useCallback(() => {
    if (timer.current !== null) window.clearInterval(timer.current);
    timer.current = null;
    if (recorder.current?.state === 'recording') recorder.current.stop();
    recorder.current = null;
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
  }, []);

  useEffect(() => () => {
    stopResources();
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl, stopResources]);

  useEffect(() => watchLockEvents(() => {
    stopResources();
    setState('idle');
    setSeconds(0);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
  }), [previewUrl, stopResources]);

  const start = async () => {
    setState('error');
    setSeconds(0);
    try {
      const media = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.current = media;
      const rec = new MediaRecorder(media);
      recorder.current = rec;
      chunks.current = [];
      rec.ondataavailable = (event) => { if (event.data.size) chunks.current.push(event.data); };
      rec.onstop = () => {
        const blob = new Blob(chunks.current, { type: rec.mimeType || 'audio/webm' });
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setPreviewUrl(URL.createObjectURL(blob));
        setState('preview');
        stream.current?.getTracks().forEach((track) => track.stop());
        stream.current = null;
      };
      rec.start();
      setState('recording');
      timer.current = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    } catch {
      setState('error');
    }
  };

  const save = async () => {
    if (!previewUrl) return;
    try {
      const blob = await (await fetch(previewUrl)).blob();
      const file = new File([blob], `voice-${Date.now()}.webm`, { type: blob.type || 'audio/webm' });
      const result = await uploadFile(source, file, { date: '' });
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
      setState('idle');
      onSave(result);
    } catch {
      setState('error');
    }
  };

  return (
    <div data-testid="audio-recorder">
    <Card className="p-4">
      <h3 className="mb-2 text-sm font-semibold">Record voice note</h3>
      {state === 'error' && <p role="alert" className="mb-2 text-xs text-red-600">Microphone unavailable or permission denied.</p>}
      {state !== 'recording' && state !== 'preview' && (
        <Button className="px-3 py-1 text-xs" onClick={() => void start()}>Record</Button>
      )}
      {state === 'recording' && (
        <div className="flex items-center gap-2 text-sm">
          <span className="tabular-nums" data-testid="recording-timer">{formatTime(seconds)}</span>
          <Button className="px-3 py-1 text-xs" onClick={() => { stopResources(); setState('idle'); }}>Stop & discard</Button>
          <Button className="bg-lavender px-3 py-1 text-xs text-ink" onClick={stopResources}>Stop</Button>
        </div>
      )}
      {state === 'preview' && previewUrl && (
        <div className="space-y-2">
          <audio src={previewUrl} controls className="w-full" aria-label="Recording preview" />
          <div className="flex gap-2">
            <Button className="px-3 py-1 text-xs" onClick={() => void save()}>Save recording</Button>
            <Button className="bg-lavender px-3 py-1 text-xs text-ink" onClick={onCancel}>Cancel</Button>
          </div>
        </div>
      )}
    </Card>
    </div>
  );
}
