import JSZip from 'jszip';
import DOMPurify from 'dompurify';
import type { Entry, NewEntryInput } from '@memoirly/vault';
import type { JournalRecord } from './journal-source.js';
import { sanitizeMarkdown, CONTENT_FORMAT } from './markdown.js';
import { getBackupLimitBytes } from './backup-limit.js';

/** Versioned readable interchange format. Never encrypted — always warn before export. */
export const PORTABILITY_FORMAT = 'memoirly-portability';
export const PORTABILITY_VERSION = 1;
export type ImportFormat = 'markdown' | 'text' | 'json' | 'html' | 'dayone' | 'obsidian';
export type ExportFormat = 'markdown' | 'text' | 'json' | 'html' | 'pdf' | 'obsidian';

export interface PortableEntry {
  id?: string;
  date?: string;
  title?: string;
  content: string;
  tags?: string[];
  category?: string;
  mood?: string;
  favourite?: boolean;
  pinned?: boolean;
  attachments?: string[];
  /** Optional embedded binary attachments (data URLs) for archive imports. */
  embedded?: Array<{ name: string; mimeType: string; dataUrl: string }>;
  /** Original folder/path for Obsidian-compatible exports. */
  path?: string;
  format?: string;
  source?: string;
}
export interface PortableRecord {
  kind: 'entry' | 'tracker' | 'collection' | 'milestone';
  kindName?: string;
  entry?: PortableEntry;
  value?: Record<string, unknown>;
  fingerprint: string;
}
export interface Preview {
  format: ImportFormat;
  records: PortableRecord[];
  invalid: Array<{ index: number; reason: string }>;
  duplicates: string[];
  totalBytes: number;
}
export interface ImportOutcome {
  imported: number;
  skipped: number;
  failed: number;
  message?: string;
}

const MAX_RECORDS = 20_000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const RECORD_SEPARATOR = '\n\n<!-- memoirly-record -->\n\n';

function safeDate(value: unknown, fallback: string): string {
  const s = typeof value === 'string' ? value : '';
  return DATE_RE.test(s) ? s : fallback;
}
function safeString(value: unknown): string {
  return typeof value === 'string' ? value : value == null ? '' : String(value);
}
function safeArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string').slice(0, 100) : [];
}
/** Stable fingerprint for duplicate detection across retries. */
export function fingerprint(record: PortableRecord): string {
  const base = record.entry
    ? [safeDate(record.entry.date, ''), safeString(record.entry.title), record.entry.content].join('\u0000')
    : JSON.stringify(record.value ?? {});
  let h = 2166136261;
  for (let i = 0; i < base.length; i++) { h ^= base.charCodeAt(i); h = Math.imul(h, 16777619); }
  return `${record.kind}:${(h >>> 0).toString(16)}`;
}
function makeRecord(kind: PortableRecord['kind'], data: Partial<PortableRecord>, kindName?: string): PortableRecord {
  const base: PortableRecord = { kind, kindName, entry: data.entry, value: data.value, fingerprint: '' };
  base.fingerprint = fingerprint(base);
  return base;
}

/** Frontmatter parser: only plain scalar keys, no executable content. */
function parseFrontmatter(text: string): { meta: Record<string, unknown>; body: string } {
  if (!text.startsWith('---\n')) return { meta: {}, body: text };
  const end = text.indexOf('\n---', 4);
  if (end < 0) return { meta: {}, body: text };
  const head = text.slice(4, end);
  const meta: Record<string, unknown> = {};
  for (const line of head.split('\n')) {
    const m = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
    if (!m) continue;
    const key = m[1]!;
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    let value: unknown = m[2]!;
    if (typeof value !== 'string') continue;
    if (value.startsWith('[') && value.endsWith(']')) value = safeArray(value.slice(1, -1).split(',').map((s: string) => s.trim()));
    else if (value === 'true') value = true;
    else if (value === 'false') value = false;
    meta[key] = value;
  }
  return { meta, body: text.slice(end + 4).replace(/^\n/, '') };
}

function frontmatter(entry: PortableEntry): string {
  const lines = ['---'];
  if (entry.date) lines.push(`date: ${entry.date}`);
  if (entry.title) lines.push(`title: ${JSON.stringify(entry.title)}`);
  if (entry.tags?.length) lines.push(`tags: [${entry.tags.join(', ')}]`);
  if (entry.category) lines.push(`category: ${JSON.stringify(entry.category)}`);
  if (entry.mood) lines.push(`mood: ${JSON.stringify(entry.mood)}`);
  if (entry.favourite) lines.push('favourite: true');
  if (entry.pinned) lines.push('pinned: true');
  lines.push('---', '');
  return lines.join('\n');
}

/** Reusable data collection from already-decrypted in-memory records. */
export interface PortabilityInput {
  entries: JournalRecord[];
  trackers?: Record<string, Array<Record<string, unknown>>>;
  collections?: Array<Entry>;
  milestones?: Array<Record<string, unknown>>;
}
export function collectPortabilityData(input: PortabilityInput): PortableRecord[] {
  const out: PortableRecord[] = [];
  for (const e of input.entries) {
    if (e.kind === 'timecapsule' || e.kind === 'collection') continue;
    out.push(makeRecord('entry', {
      entry: {
        id: e.id, date: e.date, title: e.title, content: e.content ?? '',
        tags: e.tags, category: e.category, mood: e.mood, favourite: e.favourite,
        pinned: e.pinned, attachments: e.attachments, format: e.contentFormat,
      },
    }));
  }
  for (const [kindName, rows] of Object.entries(input.trackers ?? {})) {
    for (const value of rows) out.push(makeRecord('tracker', { value }, kindName));
  }
  for (const c of input.collections ?? []) {
    out.push(makeRecord('collection', { value: { ...c } }));
  }
  for (const value of input.milestones ?? []) out.push(makeRecord('milestone', { value }));
  return out.slice(0, MAX_RECORDS);
}

/** Export a readable format. Files are created locally; no network calls. */
export function exportPortability(records: PortableRecord[], format: ExportFormat, options: { title?: string; from?: string; to?: string } = {}): { filename: string; mime: string; text: string } {
  const scoped = records.filter((r) => {
    if (r.kind !== 'entry' || !r.entry) return true;
    const date = safeDate(r.entry.date, '');
    if (options.from && date && date < options.from) return false;
    if (options.to && date && date > options.to) return false;
    return true;
  });
  switch (format) {
    case 'json':
      return {
        filename: 'memoirly-export.json', mime: 'application/json',
        text: JSON.stringify({ format: PORTABILITY_FORMAT, version: PORTABILITY_VERSION, exportedAt: new Date().toISOString(), records: scoped.map(({ fingerprint: _f, ...r }) => r) }, null, 2),
      };
    case 'markdown':
      return {
        filename: 'memoirly-export.md', mime: 'text/markdown',
        text: scoped.map((r) => r.entry ? `${frontmatter(r.entry)}${sanitizeMarkdown(r.entry.content)}` : `[${r.kind}] ${JSON.stringify(r.value ?? {})}`).join(RECORD_SEPARATOR),
      };
    case 'text':
      return {
        filename: 'memoirly-export.txt', mime: 'text/plain',
        text: scoped.map((r) => r.entry ? `${safeDate(r.entry.date, 'Undated')} ${safeString(r.entry.title)}\n${r.entry.content}` : `[${r.kind}] ${JSON.stringify(r.value ?? {})}`).join('\n\n'),
      };
    case 'html': {
      const body = scoped.map((r) => r.entry
        ? `<article><time datetime="${safeDate(r.entry.date, '')}">${escapeHtml(safeDate(r.entry.date, 'Undated'))}</time><h2>${escapeHtml(safeString(r.entry.title))}</h2><pre>${escapeHtml(r.entry.content)}</pre></article>`
        : `<article><h2>${escapeHtml(r.kind)}</h2><pre>${escapeHtml(JSON.stringify(r.value ?? {}))}</pre></article>`).join('\n');
      return {
        filename: 'memoirly-export.html', mime: 'text/html;charset=utf-8',
        text: `<!doctype html><html lang="en"><meta charset="utf-8"><title>${escapeHtml(options.title ?? 'Memoirly export')}</title><body>${body}</body></html>`,
      };
    }
    case 'obsidian':
      return {
        filename: 'memoirly-obsidian.md', mime: 'text/markdown',
        text: scoped.filter((r) => r.entry).map((r) => {
          const e = r.entry!;
          return `${frontmatter(e)}${e.tags?.length ? `\n${e.tags.map((t) => `#${t}`).join(' ')}\n` : ''}${sanitizeMarkdown(e.content)}`;
        }).join(RECORD_SEPARATOR),
      };
    case 'pdf':
      throw new Error('PDF export uses the Memory Book PDF utility');
  }
}
function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** Parse + validate an import file into normalized records. All local. */
export function parseImport(text: string, format: ImportFormat, defaultDate: string): Preview {
  const bytes = new TextEncoder().encode(text).byteLength;
  const limit = getBackupLimitBytes();
  if (bytes > limit) throw new Error('Import file exceeds the configured size limit');
  const records: PortableRecord[] = [];
  const invalid: Preview['invalid'] = [];
  const pushEntry = (entry: PortableEntry, index: number) => {
    if (!entry.date && !DATE_RE.test(defaultDate)) { invalid.push({ index, reason: 'Missing date and invalid default date' }); return; }
    entry.date = safeDate(entry.date, defaultDate);
    entry.content = sanitizeMarkdown(safeString(entry.content));
    if (entry.content.length > 5_000_000) { invalid.push({ index, reason: 'Entry too large' }); return; }
    records.push(makeRecord('entry', { entry }));
  };

  if (format === 'json') {
    let parsed: unknown;
    try { parsed = JSON.parse(text); } catch { throw new Error('Malformed JSON'); }
    if (!parsed || typeof parsed !== 'object') throw new Error('Invalid JSON payload');
    const doc = parsed as Record<string, unknown>;
    if (doc.format !== PORTABILITY_FORMAT || doc.version !== PORTABILITY_VERSION) throw new Error('Unsupported JSON format or version');
    if (!Array.isArray(doc.records)) throw new Error('Missing records array');
    if (doc.records.length > MAX_RECORDS) throw new Error('Too many records');
    doc.records.forEach((raw, i) => {
      if (!raw || typeof raw !== 'object') { invalid.push({ index: i, reason: 'Invalid record' }); return; }
      const row = raw as Record<string, unknown>;
      if (!['entry', 'tracker', 'collection', 'milestone'].includes(safeString(row.kind))) { invalid.push({ index: i, reason: 'Unsupported record kind' }); return; }
      if (row.value && typeof row.value === 'object' && Object.keys(row.value as object).some((k) => ['__proto__', 'constructor', 'prototype'].includes(k))) {
        invalid.push({ index: i, reason: 'Unsafe metadata key' }); return;
      }
      if (row.kind === 'entry' && row.entry && typeof row.entry === 'object') {
        const e = row.entry as Record<string, unknown>;
        pushEntry({
          date: safeString(e.date), title: safeString(e.title), content: safeString(e.content),
          tags: safeArray(e.tags), category: safeString(e.category), mood: safeString(e.mood),
          favourite: e.favourite === true, pinned: e.pinned === true, attachments: safeArray(e.attachments),
          format: safeString(e.format) || CONTENT_FORMAT,
        }, i);
      } else records.push(makeRecord(row.kind as PortableRecord['kind'], {
        value: row.value && typeof row.value === 'object' ? { ...(row.value as Record<string, unknown>) } : {},
      }, safeString(row.kindName)));
    });
  } else if (format === 'dayone') {
    let parsed: unknown;
    try { parsed = JSON.parse(text); } catch { throw new Error('Malformed Day One JSON'); }
    const rows = Array.isArray(parsed) ? parsed : (parsed as Record<string, unknown>)?.entries;
    if (!Array.isArray(rows)) throw new Error('Day One JSON has no entries array');
    rows.slice(0, MAX_RECORDS).forEach((raw, i) => {
      if (!raw || typeof raw !== 'object') { invalid.push({ index: i, reason: 'Invalid Day One entry' }); return; }
      const row = raw as Record<string, unknown>;
      const body = row.text ?? row.body ?? row.content ?? '';
      const created = row.creationDate ?? row.created ?? row.date ?? '';
      pushEntry({
        date: safeString(created).slice(0, 10), title: safeString(row.title),
        content: safeString(body), tags: safeArray(row.tags), favourite: row.starred === true || row.favorite === true,
      }, i);
    });
  } else {
    // Markdown, text, HTML and Obsidian notes: split on frontmatter boundaries.
    const parts = (text.includes(RECORD_SEPARATOR) ? text.split(RECORD_SEPARATOR) : text.split(/\n\n---\n\n/)).filter((p) => p.trim());
    parts.slice(0, MAX_RECORDS).forEach((part, i) => {
      const { meta, body } = (format === 'markdown' || format === 'obsidian') ? parseFrontmatter(part) : { meta: {}, body: part };
      const content = format === 'html'
        ? DOMPurify.sanitize(body, { ALLOWED_TAGS: [], ALLOWED_ATTR: [], FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed'] })
        : sanitizeMarkdown(body);
      let date = safeString(meta.date);
      let title = safeString(meta.title);
      let textBody = content;
      if (format === 'text') {
        const first = content.split('\n')[0] ?? '';
        const m = /^(\d{4}-\d{2}-\d{2})\s+(.*)$/.exec(first);
        if (m) { date = m[1]!; title = m[2]!; textBody = content.slice(first.length).replace(/^\n/, ''); }
      }
      pushEntry({
        date, title, content: textBody,
        tags: safeArray(meta.tags), category: safeString(meta.category), mood: safeString(meta.mood),
        favourite: meta.favourite === true, pinned: meta.pinned === true,
      }, i);
    });
  }

  const seen = new Set<string>();
  const duplicates = records.map((r) => r.fingerprint).filter((fp) => { if (seen.has(fp)) return true; seen.add(fp); return false; });
  return { format, records, invalid, duplicates, totalBytes: bytes };
}

export interface ImportTarget {
  listEntries(): Promise<JournalRecord[]>;
  createEntry(date: string, input: NewEntryInput): Promise<unknown>;
  /** Optional hooks for full-fidelity restoration. */
  importAttachment?(name: string, mimeType: string, dataUrl: string): Promise<string>;
  createTracker?(kindName: string, value: Record<string, unknown>): Promise<unknown>;
  createCollection?(value: Record<string, unknown>, memberIds: string[]): Promise<unknown>;
}

/** Apply preview records through the active DataSource (client-encrypted in server mode). */
export async function applyImport(
  preview: Preview,
  target: ImportTarget,
  options: { skipDuplicates?: boolean; defaultDate: string; signal?: AbortSignal; onProgress?: (done: number, total: number) => void },
): Promise<ImportOutcome> {
  const existing = await target.listEntries();
  const seen = new Set(existing.map((e) => fingerprint(makeRecord('entry', {
    entry: { date: e.date, title: e.title, content: e.content ?? '', tags: e.tags, category: e.category, mood: e.mood, favourite: e.favourite, pinned: e.pinned, attachments: e.attachments },
  }))));
  let imported = 0; let skipped = 0; let failed = 0;
  const idMap = new Map<string, string>();
  const entriesOnly = preview.records.filter((r) => r.kind === 'entry' && r.entry);
  for (let i = 0; i < entriesOnly.length; i++) {
    if (options.signal?.aborted) throw new DOMException('Import cancelled', 'AbortError');
    const record = entriesOnly[i]!;
    if (seen.has(record.fingerprint)) {
      if (options.skipDuplicates !== false) { skipped++; options.onProgress?.(i + 1, entriesOnly.length); continue; }
    }
    try {
      const e = record.entry!;
      const attachmentIds = [...(e.attachments ?? [])];
      if (e.embedded?.length && target.importAttachment) {
        for (const att of e.embedded.slice(0, 20)) {
          try { attachmentIds.push(await target.importAttachment(att.name, att.mimeType, att.dataUrl)); }
          catch { failed++; }
        }
      }
      const created = await target.createEntry(safeDate(e.date, options.defaultDate), {
        title: safeString(e.title), content: e.content, contentFormat: e.format ?? CONTENT_FORMAT,
        food: '', tags: e.tags ?? [], category: e.category ?? '', mood: e.mood ?? '',
        favourite: e.favourite ?? false, pinned: e.pinned ?? false, attachments: attachmentIds,
      });
      const createdId = (created as { id?: string } | null)?.id;
      if (createdId) idMap.set(record.fingerprint, createdId);
      seen.add(record.fingerprint);
      imported++;
    } catch { failed++; /* fingerprint not added to seen on failure — caller may retry */ }
    options.onProgress?.(i + 1, entriesOnly.length);
  }
  let unsupported = 0;
  for (const record of preview.records.filter((r) => r.kind !== 'entry')) {
    if (options.signal?.aborted) throw new DOMException('Import cancelled', 'AbortError');
    try {
      if (record.kind === 'tracker' && target.createTracker) {
        await target.createTracker(record.kindName ?? 'mood', record.value ?? {});
        imported++;
      } else if (record.kind === 'collection' && target.createCollection) {
        const value = { ...(record.value ?? {}) };
        const refs = safeArray(value.entryIds as unknown).map((ref) => idMap.get(ref) ?? ref);
        delete value.entryIds;
        await target.createCollection(value, refs);
        imported++;
      } else if (record.kind === 'milestone' && target.createTracker) {
        await target.createTracker('milestone', record.value ?? {});
        imported++;
      } else { unsupported++; skipped++; }
    } catch { failed++; }
  }
  return { imported, skipped, failed, message: unsupported ? `${unsupported} record(s) skipped: use the encrypted backup format for full fidelity.` : undefined };
}

/** Duplicate-safe record ids derived from content and date. */
export function deterministicId(record: PortableRecord): string {
  const base = `${record.fingerprint}-${safeDate(record.entry?.date, '')}`;
  let h = 2166136261;
  for (let i = 0; i < base.length; i++) { h ^= base.charCodeAt(i); h = Math.imul(h, 16777619); }
  const hex = (h >>> 0).toString(16).padStart(8, '0');
  return `${hex.slice(0, 8)}-${hex.slice(0, 4)}-4${hex.slice(1, 4)}-8${hex.slice(0, 3)}-${hex}${hex}`.slice(0, 36);
}

/* ---- Archive import (M0) ------------------------------------------------ */

const MAX_ARCHIVE_COMPRESSED = 64 * 1024 * 1024;
const MAX_ARCHIVE_UNCOMPRESSED = 512 * 1024 * 1024;
const MAX_ARCHIVE_ENTRIES = 2000;
const MAX_ARCHIVE_FILE = 25 * 1024 * 1024;

export interface ArchiveFile { path: string; text?: string; bytes?: Uint8Array }

/** Decode a zip with decompression-bomb, traversal and symlink protection. */
export async function readArchive(data: Uint8Array): Promise<ArchiveFile[]> {
  if (data.byteLength > MAX_ARCHIVE_COMPRESSED) throw new Error('Archive exceeds compressed size limit');
  let zip: JSZip;
  try { zip = await JSZip.loadAsync(data); }
  catch { throw new Error('Malformed archive'); }
  const entries = Object.values(zip.files);
  if (entries.length > MAX_ARCHIVE_ENTRIES) throw new Error('Too many archive entries');
  let total = 0;
  const out: ArchiveFile[] = [];
  for (const entry of entries) {
    const name = entry.name;
    if (!name || name.includes('\0') || name.startsWith('/') || name.includes('\\') || name.split('/').some((p) => p === '..' || p === '.')) {
      throw new Error('Unsafe archive path');
    }
    const mode = Number(entry.unixPermissions ?? 0) & 0o170000;
    if (mode === 0o120000) throw new Error('Symlink entries are not allowed');
    const bytes = await entry.async('uint8array');
    total += bytes.byteLength;
    if (total > MAX_ARCHIVE_UNCOMPRESSED) throw new Error('Archive exceeds uncompressed size limit');
    if (bytes.byteLength > MAX_ARCHIVE_FILE) throw new Error('Archive file exceeds size limit');
    const isText = /\.(md|markdown|txt|json|html?|yaml|yml)$/i.test(name);
    out.push({ path: name, bytes, text: isText ? new TextDecoder().decode(bytes) : undefined });
  }
  return out;
}

/** Day One archive: JSON entries plus referenced photos as embedded data URLs. */
export async function parseDayOneArchive(data: Uint8Array, defaultDate: string): Promise<Preview> {
  const files = await readArchive(data);
  const toBase64 = (bytes: Uint8Array): string => {
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return btoa(binary);
  };
  const images = new Map(files.filter((f) => /\.(png|jpe?g|gif|webp)$/i.test(f.path) && f.bytes).map((f) => [f.path, `data:${f.path.endsWith('.png') ? 'image/png' : 'image/jpeg'};base64,${toBase64(f.bytes!)}`]));
  const records: PortableRecord[] = [];
  const invalid: Preview['invalid'] = [];
  let index = 0;
  for (const file of files.filter((f) => f.text && f.path.endsWith('.json'))) {
    let parsed: unknown;
    try { parsed = JSON.parse(file.text!); } catch { invalid.push({ index, reason: 'Malformed Day One JSON' }); continue; }
    const rows = Array.isArray(parsed) ? parsed : (parsed as Record<string, unknown>)?.entries;
    if (!Array.isArray(rows)) { invalid.push({ index, reason: 'No Day One entries' }); continue; }
    for (const raw of rows) {
      if (!raw || typeof raw !== 'object') { invalid.push({ index, reason: 'Invalid Day One entry' }); continue; }
      const row = raw as Record<string, unknown>;
      const embedded = safeArray(row.photos).map((p) => images.get(String(p)) ?? images.get(`photos/${p}`)).filter((v): v is string => !!v)
        .map((dataUrl, i) => ({ name: `photo-${i}`, mimeType: dataUrl.startsWith('data:image/png') ? 'image/png' : 'image/jpeg', dataUrl }));
      records.push(makeRecord('entry', { entry: {
        date: safeString(row.creationDate ?? row.created ?? row.date).slice(0, 10) || defaultDate,
        title: safeString(row.title), content: sanitizeMarkdown(safeString(row.text ?? row.body ?? row.content)),
        tags: safeArray(row.tags), favourite: row.starred === true || row.favorite === true, embedded,
      } }));
      index++;
      if (index > MAX_RECORDS) throw new Error('Too many imported records');
    }
  }
  return { format: 'dayone', records, invalid, duplicates: [], totalBytes: data.byteLength };
}

/** Obsidian vault: nested Markdown notes with frontmatter, wiki links and relative images. */
export async function parseObsidianArchive(data: Uint8Array, defaultDate: string): Promise<Preview> {
  const files = await readArchive(data);
  const records: PortableRecord[] = [];
  const invalid: Preview['invalid'] = [];
  const imagePaths = new Set(files.filter((f) => /\.(png|jpe?g|gif|webp)$/i.test(f.path)).map((f) => f.path));
  for (const file of files.filter((f) => f.text && /\.(md|markdown)$/i.test(f.path))) {
    const { meta, body } = parseFrontmatter(file.text!);
    let content = sanitizeMarkdown(body);
    content = content.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (whole, alt: string, ref: string) => {
      const clean = ref.replace(/^\.\//, '');
      const resolved = imagePaths.has(clean) ? clean : [...imagePaths].find((p) => p.endsWith(`/${clean}`));
      return resolved ? `![${alt}](${resolved})` : whole;
    });
    records.push(makeRecord('entry', { entry: {
      date: safeString(meta.date) || defaultDate, title: safeString(meta.title) || (file.path.replace(/\.md$/i, '').split('/').pop() ?? ''),
      content, tags: safeArray(meta.tags), category: safeString(meta.category), path: file.path,
    } }));
    if (records.length > MAX_RECORDS) throw new Error('Too many imported records');
  }
  return { format: 'obsidian', records, invalid, duplicates: [], totalBytes: data.byteLength };
}
