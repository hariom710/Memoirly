import { useEffect, useRef, useState } from 'react';
import { Button, Card, ErrorText, Input, Label } from './ui.js';
import type { JournalRecord } from '../lib/journal-source.js';
import { watchLockEvents } from '../lib/lock-events.js';
import { filterPrivateProfiles } from '../lib/profile.js';
import {
  applyImport, collectPortabilityData, exportPortability, parseImport, PORTABILITY_VERSION,
  type ExportFormat, type ImportFormat, type ImportOutcome, type ImportTarget, type PortableRecord, type Preview,
  parseDayOneArchive, parseObsidianArchive,
} from '../lib/portability.js';
import { generateMemoryBookPdf } from '../lib/memory-book-pdf.js';
import { uploadFile } from '../lib/attachments.js';
import type { JournalSource } from '../lib/journal-source.js';

const IMPORT_FORMATS: Array<[ImportFormat, string]> = [
  ['markdown', 'Markdown'], ['text', 'Plain text'], ['json', 'Readable JSON'],
  ['html', 'HTML'], ['dayone', 'Day One JSON'], ['obsidian', 'Obsidian Markdown'],
];
const EXPORT_FORMATS: Array<[ExportFormat, string]> = [
  ['markdown', 'Markdown'], ['text', 'Plain text'], ['json', 'Readable JSON'],
  ['html', 'HTML'], ['pdf', 'PDF'], ['obsidian', 'Obsidian Markdown'],
];

/** Shared local/server data portability screen. All conversion is client-side. */
export function DataPortabilityScreen({ source, extraRecords = [] }: {
  source: ImportTarget; extraRecords?: PortableRecord[];
}) {
  const [entries, setEntries] = useState<JournalRecord[]>([]);
  useEffect(() => { let active = true; source.listEntries().then((list) => { if (active) setEntries(filterPrivateProfiles(list as JournalRecord[])); }).catch(() => {}); return () => { active = false; }; }, [source]);
  const [importFormat, setImportFormat] = useState<ImportFormat>('markdown');
  const [exportFormat, setExportFormat] = useState<ExportFormat>('json');
  const [defaultDate, setDefaultDate] = useState(new Date().toISOString().slice(0, 10));
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [outcome, setOutcome] = useState<ImportOutcome | null>(null);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState<[number, number] | null>(null);
  const [dragging, setDragging] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const controller = useRef<AbortController | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const clear = () => { setPreview(null); setOutcome(null); setError(''); setProgress(null); };
  useEffect(() => watchLockEvents(() => {
    setText(''); setPreview(null); setProgress(null); controller.current?.abort();
  }), []);

  const readFile = async (file: File) => {
    try {
      setError(''); setPreview(null); setOutcome(null); setFileName(file.name);
      if (/\.zip$/i.test(file.name)) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        setPreview(importFormat === 'dayone' ? await parseDayOneArchive(bytes, defaultDate) : await parseObsidianArchive(bytes, defaultDate));
      } else setText(await file.text());
    } catch (e) { setError(String(e)); }
  };

  const runPreview = () => {
    try { clear(); setPreview(parseImport(text, importFormat, defaultDate)); }
    catch (e) { setError(String(e)); }
  };

  const runImport = async () => {
    if (!preview) return;
    controller.current = new AbortController();
    try {
      setError('');
      const js = source as unknown as JournalSource;
      const target = {
        ...source,
        importAttachment: async (name: string, mimeType: string, dataUrl: string) => {
          const res = await fetch(dataUrl);
          const blob = await res.blob();
          const file = new File([blob], name, { type: mimeType });
          return (await uploadFile(js, file, { date: defaultDate })).id;
        },
      };
      setOutcome(await applyImport(preview, target, {
        defaultDate, signal: controller.current.signal,
        onProgress: (done, total) => setProgress([done, total]),
      }));
    } catch (e) { setError(String(e)); }
    finally { setProgress(null); controller.current = null; }
  };

  const runExport = () => {
    try {
      setError('');
      const records = [...collectPortabilityData({ entries }), ...extraRecords];
      if (exportFormat === 'pdf') {
        const blob = generateMemoryBookPdf(entries, { title: 'Journal export', pageNumbers: true, selectedEntryIds: entries.map((e) => e.id) });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a'); a.href = url; a.download = 'memoirly-journal.pdf'; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        return;
      }
      const result = exportPortability(records, exportFormat, { from: from || undefined, to: to || undefined });
      const url = URL.createObjectURL(new Blob([result.text], { type: result.mime }));
      const a = document.createElement('a'); a.href = url; a.download = result.filename; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { setError(String(e)); }
  };

  return (
    <div className="space-y-6" data-testid="data-portability">
      <p className="rounded-xl bg-lavender p-3 text-xs text-ink" role="note">
        Readable exports (Markdown, text, JSON, HTML, PDF, Obsidian) are NOT encrypted. Anyone with the file can read it. Encrypted Memoirly backups remain available in Settings.
      </p>

      <Card className="p-5">
        <h2 className="m-title mb-2">Import</h2>
        <p className="mb-4 text-sm text-muted">Files are parsed on this device. Nothing is uploaded.</p>
        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <Label htmlFor="import-format">Format</Label>
            <select id="import-format" aria-label="Import format" value={importFormat} onChange={(e) => { setImportFormat(e.target.value as ImportFormat); clear(); }} className="w-full rounded-xl border border-black/10 bg-surface px-3 py-2">
              {IMPORT_FORMATS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </div>
          <div>
            <Label htmlFor="import-date">Default date when missing</Label>
            <Input id="import-date" type="date" value={defaultDate} onChange={(e) => setDefaultDate(e.target.value)} />
          </div>
        </div>
        <div
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); void readFile(e.dataTransfer.files[0]!); }}
          className={`mt-4 rounded-2xl border-2 border-dashed p-6 text-center text-sm ${dragging ? 'border-brand bg-lavender' : 'border-black/10'}`}
          data-testid="import-drop"
        >
          <p>{fileName ? `Selected: ${fileName}` : 'Drop a file here or choose one below'}</p>
          <input ref={fileRef} type="file" aria-label="Import file" className="mx-auto mt-2 block text-sm" onChange={(e) => { const file = e.target.files?.[0]; if (file) void readFile(file); }} />
        </div>
        <textarea aria-label="Import text" value={text} onChange={(e) => setText(e.target.value)} placeholder="Or paste import content" className="mt-3 h-32 w-full rounded-xl border border-black/10 bg-surface p-3 text-sm" />
        <div className="mt-3 flex flex-wrap gap-2">
          <Button onClick={runPreview}>Preview</Button>
          <Button onClick={() => void runImport()} disabled={!preview || !!progress}>Import</Button>
          <Button className="bg-lavender text-ink" onClick={() => controller.current?.abort()} disabled={!progress}>Cancel</Button>
        </div>
        <ErrorText>{error}</ErrorText>
        {progress && <p role="status" className="mt-2 text-sm text-muted">Imported {progress[0]} of {progress[1]}</p>}
        {preview && (
          <div className="mt-4 rounded-xl border border-black/10 p-3 text-sm" data-testid="import-preview">
            <p>{preview.records.length} records · {preview.invalid.length} invalid · {preview.duplicates.length} duplicates · {preview.totalBytes} bytes</p>
            {preview.invalid.slice(0, 5).map((issue) => <p key={issue.index} className="text-danger">Record {issue.index + 1}: {issue.reason}</p>)}
          </div>
        )}
        {outcome && <p role="status" className="mt-2 text-sm" data-testid="import-summary">Imported {outcome.imported} · skipped {outcome.skipped} · failed {outcome.failed}{outcome.message ? ` · ${outcome.message}` : ''}</p>}
      </Card>

      <Card className="p-5">
        <h2 className="m-title mb-2">Export</h2>
        <div className="grid gap-3 md:grid-cols-3">
          <div>
            <Label htmlFor="export-format">Format</Label>
            <select id="export-format" aria-label="Export format" value={exportFormat} onChange={(e) => setExportFormat(e.target.value as ExportFormat)} className="w-full rounded-xl border border-black/10 bg-surface px-3 py-2">
              {EXPORT_FORMATS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </div>
          <div><Label htmlFor="export-from">From</Label><Input id="export-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
          <div><Label htmlFor="export-to">To</Label><Input id="export-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
        </div>
        <p className="mt-3 text-xs text-muted">Readable interchange version {PORTABILITY_VERSION}. Encrypted backups are separate and remain in Settings.</p>
        <Button className="mt-3" onClick={runExport}>Download {exportFormat.toUpperCase()}</Button>
      </Card>
    </div>
  );
}
