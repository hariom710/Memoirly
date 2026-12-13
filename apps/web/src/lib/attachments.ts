import type { AttachmentValue } from '@memoirly/vault';
import type { JournalRecord, JournalSource } from './journal-source.js';

export const MAX_ATTACHMENT_BYTES = 50 * 1024 * 1024;
export const MAX_CHUNK_BYTES = 1_048_576;
export const MAX_CHUNKS = 50;

/** Accepted MIME types per category. SVG is excluded from thumbnails (script/external-resource risk). */
export const FILE_CATEGORIES = {
  image: ['image/avif', 'image/gif', 'image/jpeg', 'image/pjpeg', 'image/png', 'image/webp', 'image/svg+xml', 'image/tiff'],
  pdf: ['application/pdf'],
  document: [
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.oasis.opendocument.text',
    'text/plain',
    'text/html',
    'application/rtf',
  ],
  audio: ['audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/mp4', 'audio/x-m4a', 'audio/webm'],
} as const;

export const ACCEPTED_MIME_TYPES = Object.values(FILE_CATEGORIES).flat().join(',');

export type AttachmentCategory = 'image' | 'pdf' | 'document' | 'audio' | 'other';

export function attachmentCategory(mime: string): AttachmentCategory {
  if ((FILE_CATEGORIES.image as readonly string[]).includes(mime)) return 'image';
  if ((FILE_CATEGORIES.pdf as readonly string[]).includes(mime)) return 'pdf';
  if ((FILE_CATEGORIES.audio as readonly string[]).includes(mime)) return 'audio';
  if ((FILE_CATEGORIES.document as readonly string[]).includes(mime)) return 'document';
  return 'other';
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function validateFile(file: File, existingNames: string[] = []): string | null {
  if (file.size === 0) return `${file.name}: file is empty`;
  if (file.size > MAX_ATTACHMENT_BYTES) {
    return `${file.name}: too large (${formatBytes(file.size)}; maximum ${formatBytes(MAX_ATTACHMENT_BYTES)})`;
  }
  if (file.type && !(ACCEPTED_MIME_TYPES.split(',').includes(file.type))) {
    return `${file.name}: unsupported type ${file.type}`;
  }
  if (existingNames.some((name) => name === file.name && file.size)) {
    return `${file.name}: already attached`;
  }
  return null;
}

/** Locally generated, bounded image thumbnail. Returns undefined when generation is unavailable. */
export async function generateThumbnail(file: File, maxEdge = 160): Promise<string | undefined> {
  if (attachmentCategory(file.type) !== 'image' || file.type === 'image/svg+xml') return undefined;
  try {
    const bitmap = await createImageBitmap(file);
    try {
      const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d');
      if (!context) return undefined;
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/webp', 0.7);
    } finally {
      bitmap.close();
    }
  } catch {
    return undefined;
  }
}

export async function sha256Hex(data: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', data as BufferSource);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export interface UploadResult {
  id: string;
  value: AttachmentValue;
}

export interface UploadOptions {
  date: string;
  signal?: AbortSignal;
  onProgress?: (fraction: number) => void;
  thumbnail?: string;
}

/**
 * Persists real binary content sequentially: one attachment manifest, bounded 1 MiB
 * chunks and an authenticated whole-file hash. Any failure or cancellation removes
 * the partial record set so no orphan chunks remain.
 */
export async function uploadFile(
  source: JournalSource,
  file: File,
  options: UploadOptions,
): Promise<UploadResult> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const thumbnail = options.thumbnail ?? (await generateThumbnail(file));
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_') || 'attachment';
  const mimeType = file.type || 'application/octet-stream';
  const created = await source.createAttachment(options.date, safeName, bytes.byteLength, mimeType, thumbnail);
  let committed = false;
  try {
    const totalChunks = Math.max(1, Math.ceil(bytes.byteLength / MAX_CHUNK_BYTES));
    for (let index = 0; index < totalChunks; index += 1) {
      if (options.signal?.aborted) throw new DOMException('Upload cancelled', 'AbortError');
      const start = index * MAX_CHUNK_BYTES;
      const part = bytes.subarray(start, Math.min(start + MAX_CHUNK_BYTES, bytes.byteLength));
      await source.createChunk(created.id, index, totalChunks, part, `${safeName}-${index}`);
      options.onProgress?.((index + 1) / totalChunks);
    }
    if (options.signal?.aborted) throw new DOMException('Upload cancelled', 'AbortError');
    await source.bindAttachmentManifest(created.id, totalChunks, await sha256Hex(bytes));
    committed = true;
    return { id: created.id, value: created.value };
  } finally {
    if (!committed) {
      try { await source.deleteAttachment(created.id); } catch { /* best effort cleanup */ }
    }
  }
}

/**
 * Duplicates an entry's attachments onto a new owning date. Each copy is a fresh
 * encrypted manifest with its own chunks and hashes, so the original and the copy
 * have independent ownership and neither can delete the other's bytes.
 * Partial failures are cleaned up by uploadFile's finally block (no orphan chunks).
 */
export async function copyAttachmentsToDate(
  source: JournalSource,
  fromDate: string,
  toDate: string,
): Promise<string[]> {
  if (fromDate === toDate) return [];
  const owned = (await source.listAttachments(fromDate)).filter((item) => item.value.date === fromDate);
  const copied: string[] = [];
  for (const item of owned) {
    const bytes = await source.reconstructAttachment(item.id);
    const file = new File([bytes as BlobPart], item.value.name, { type: item.value.mimeType || 'application/octet-stream' });
    const result = await uploadFile(source, file, { date: toDate, thumbnail: item.value.thumbnailBase64 });
    copied.push(result.id);
  }
  return copied;
}

/** Reconstructs a bounded attachment and returns an object URL the caller must revoke. */
export async function attachmentObjectUrl(source: JournalSource, id: string, mime: string): Promise<string> {
  const bytes = await source.reconstructAttachment(id);
  return URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
}

export async function downloadAttachment(source: JournalSource, id: string, name: string, mime: string): Promise<void> {
  const url = await attachmentObjectUrl(source, id, mime);
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Duplicates a rich journal entry with independent encrypted attachment records.
 * Bytes are reconstructed and re-uploaded with fresh ids so neither entry can
 * delete the other's attachments; no shared references are created.
 */
export async function duplicateJournalEntry(
  source: JournalSource,
  entry: JournalRecord,
  targetDate: string,
): Promise<JournalRecord> {
  if (entry.date && targetDate === entry.date) throw new Error('Cannot duplicate to the same date');
  if ((await source.listEntries(targetDate)).length > 0) throw new Error('There is already an entry for that date');

  const all = await source.listAttachments();
  const copied: string[] = [];
  for (const id of entry.attachments ?? []) {
    const meta = all.find((item) => item.id === id)?.value;
    if (!meta) continue;
    const bytes = await source.reconstructAttachment(id);
    const file = new File([bytes as BlobPart], meta.name, { type: meta.mimeType || 'application/octet-stream' });
    const result = await uploadFile(source, file, { date: targetDate, thumbnail: meta.thumbnailBase64 });
    copied.push(result.id);
  }
  try {
  return await source.createEntry(targetDate, {
    title: `${entry.title || 'Untitled'} (copy)`,
    content: entry.content ?? '',
    tags: [...(entry.tags ?? [])],
    category: entry.category ?? '',
    mood: entry.mood ?? '',
    favourite: false,
    pinned: false,
    attachments: copied,
  });
  } catch (cause) {
    // Roll back freshly uploaded attachments so no orphaned chunks remain.
    for (const id of copied) await source.deleteAttachment(id).catch(() => {});
    throw cause;
  }
}
