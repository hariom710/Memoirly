# Memoirly data portability

All import parsing, preview, conversion and readable export generation run locally on the client. No content is sent to external services. Server-mode imports encrypt each record with the account content key before transmission; the API stores ciphertext plus documented routing metadata only.

## Access

Open **Data** from the main navigation (local desktop and server web). The screen provides separate Import and Export sections, drag-and-drop or paste input, format selection, default date for undated records, preview with counts, progress/cancellation, and a final imported/skipped/failed summary.

## Readable formats (unencrypted — warning displayed before export)

| Format | Import | Export | Supported fields | Notes |
|---|---|---|---|---|
| Markdown | Yes | Yes | date, title, tags, category, mood, favourite, pinned, content | Frontmatter + canonical record separator; sanitized content |
| Plain text | Yes | Yes | date, title, content | `YYYY-MM-DD Title` first line; default date used when absent |
| Readable JSON | Yes | Yes | entries + tracker records + collections + milestone records, tags/category/favourite/pinned/attachments metadata | Versioned `memoirly-portability/v1`; not an encrypted backup |
| HTML | Yes (sanitized to text) | Yes (standalone) | text formatting flattened to text on import; dates/titles on export | Scripts, event handlers, embeds and unsafe URLs removed; no remote fetches |
| PDF | No | Yes | selected entries, title, date, page numbers, A4/Letter via Memory Book | Fonts are bundled/system; full Unicode coverage is not claimed |
| Day One | Yes (JSON only) | No | text, creation date, tags, starred/favourite | Day One .zip archives with JSON entries and photos are supported (bounded size/path validation) |
| Obsidian | Yes (Markdown notes) | Yes (portable Markdown) | frontmatter, tags, note text | Nested folder trees, wiki link resolution, plugins, templates and embedded code are not supported |

Encrypted Memoirly backup export/import remains in Settings and is the only format that preserves full encrypted fidelity (attachments, revisions, trash, all record kinds).

## Safety

- Size limit shared with encrypted backup caps (`memoirly-max-backup-bytes`, max 512 MB).
- Maximum 20,000 records per import; per-entry body cap 5 MB.
- Unsafe metadata keys (`__proto__`, `constructor`, `prototype`), unsupported versions/kinds and malformed records are rejected or reported as invalid.
- Duplicate detection uses a stable content/date fingerprint; retries do not create duplicate records.
- Cancellation uses an `AbortController`; progress and summaries are shown.
- Archive import (Day One/Obsidian .zip) validates entry paths, rejects traversal and absolute paths, and enforces file-count/size limits; no OCR or executable extraction is performed.

## Verification

`apps/web/test/portability.test.ts` covers round trips, Unicode, dates, duplicate detection, Day One and Obsidian fixtures, HTML sanitization, invalid schemas, prototype pollution, size limits and a 1,000-record timing check. Local/server E2E specs cover navigation, preview, import, ciphertext-only transport and download.
