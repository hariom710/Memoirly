# Journal v2 — architecture and privacy notes

The v2 journal adds multiple entries per day and rich metadata while keeping all diary content encrypted before it leaves the browser or vault.

## Server-mode web

Server-visible metadata (by design, **not** encrypted):

- `user_id` (the owning account), `id` (a random UUID created by the client), `entry_date` (`YYYY-MM-DD`), `kind` (`entry` or `draft`), `format_version`, `version`, `created_at`, `updated_at`, `deleted_at`, and the byte length of each ciphertext blob.

Everything private is in one AES-256-GCM ciphertext blob created with the account's `content` subkey: title, body, tags, category, mood, favourite, pinned, template id, food text and timestamps. The server never holds the key and never decrypts. Search, filters and word counts are computed locally after decryption; there is no server-side plaintext index.

Revisions and drafts use the same ciphertext rule. Trash is a `deleted_at` marker; permanent deletion removes the record and its revisions (cascade).

## Ownership and concurrency

- Every read and write is scoped to the authenticated `user_id`; another account's record returns 404, never 403 or data.
- Writes require a valid CSRF token (or a bearer session without a cookie) and the existing OPAQUE session.
- Updates, trash, restore require `If-Match` with the current version; a stale or missing version returns 409/400 rather than overwriting newer content. This is the same protection the legacy Diary uses.
- Auth routes keep their existing per-IP and per-account rate limiting. Journal/legacy entry routes share the same posture (no additional per-route limiter was added).

## Local/desktop mode

The same logical entry shape is stored in the local vault under version-2 record framing with kind-bound AAD. No server is contacted. Backups carry v1 and v2 records together.

## Backup interoperability

Both modes export and import the same additive v1 format:

- **Local/desktop:** the vault backup contains v1 records plus v2 entry, draft, revision, trash and template records. `importBackup` re-encrypts every record under the destination vault's keys, preserving opaque ids, kinds, versions and newer-entry protection.
- **Server web:** `/api/account/export` adds optional `journalEntries` and `journalTemplates` arrays alongside the legacy `entries`. Older readers ignore them. Import re-encrypts each v2 record with the destination account's content key, honours `If-Match` versions, and refuses to overwrite newer saved records. Trash state is restored after import.

Verified in `packages/vault/test/compatibility.test.ts` (legacy + v2 + draft + revision + trash + template round trip, newer-entry protection, tamper rejection) and `apps/api/test/journal.test.ts` (export contains only ciphertext).

## Known limitations

- Historical Phase 1 limit was 5 MB. Phase 2 reports 512 MB total and 25 MB per record; verify mode-specific enforcement and attachment limits in code.
- Legacy one-per-day `entries` remain readable and untouched. They are not silently converted to v2.
- Trash records carry no top-level date, so they are carried by backups but not counted in preview totals.
- Client-generated UUIDs are opaque identifiers, not derived from private content.
- Interrupted imports are protected by batch atomicity in the local vault and by per-record `If-Match` writes on the server; a partially applied server import can be retried and will skip records that are already present and newer.

## Current resource and platform limitations

- Phase 2 did **not** implement a true streaming JSON parser. It raised the cap to 512 MB and added per-record and record-count bounds. A bounded streaming **file reader** now rejects oversized files before accumulating them, and parsing additionally enforces a 20,000-record cap and a total-decoded-byte cap. `JSON.parse` still holds the accepted text in memory, so the configured cap remains the effective memory bound; constrained devices should lower `memoirly-max-backup-bytes`. Phase 4A subsequently reports authenticated chunked attachment storage; this does not make JSON backup parsing constant-memory.
- Multiple independent vaults are implemented only in **local/desktop mode** (namespaced IndexedDB/Tauri stores). Server-mode web still has one account vault; there is no server-side multi-vault API. This asymmetry is deliberate and documented, not claimed as parity.
- Biometric and hardware-key unlock remain BLOCKED (see SECURITY_CHECKLIST.md).


## Editor architecture decision


## Evaluation (reviewed before selection)

| Criterion | Tiptap 3 (selected) | Lexical | Markdown textarea + parser |
|---|---|---|---|
| Bundle / installer impact | +~562 KB raw JS in the local/Tauri bundle; still far below the 30 MB installer gate | Comparable core cost plus several plugins; more custom wiring | Smallest, but not a true WYSIWYG editor |
| Security | Schema-driven ProseMirror document; no raw HTML is executed; Markdown is sanitized with DOMPurify before parsing; no Image/Link extensions enabled | Safe if configured carefully; more custom surface | Safe only with a strict sanitizer and no rendered HTML |
| Licensing | MIT | MIT | Depends on parser/sanitizer (MIT) |
| Accessibility | Mature keyboard navigation and ARIA support | Good | Native textarea only |
| Markdown compatibility | Official `@tiptap/markdown` extension, both directions | Plugin ecosystem | Native |
| Maintenance | Actively maintained, version 3.35.1 | Actively maintained | Varies |
| Offline | Fully local imports, no CDN | Fully local | Fully local |
| Tauri WebView | Standard DOM/contenteditable; no exotic APIs | Standard DOM | Standard DOM |

Tiptap was chosen because it is a real WYSIWYG editor with the required formatting, has an official Markdown extension that round-trips the canonical format, and a permissive license. The installer gate remains 30 MB; the increase is documented rather than hidden.

## Canonical representation

`contentFormat: 'markdown-v1'` is stored inside the encrypted entry. Markdown is the canonical body; rich mode is an editing view. Switching modes preserves the same string, and `apps/web/test/markdown.test.ts` verifies round-tripping of headings, emphasis, strikethrough, inline code, lists, blockquotes, code blocks and tables.

## Safety rules

- Raw HTML tags and `javascript:`, `data:` and `vbscript:` link targets are removed by `sanitizeMarkdown` before the editor parses content.
- No `Image` or `Link` extension is enabled, so journal content cannot trigger automatic remote resource loads.
- The editor schema rejects scripts and unknown nodes; entry previews in lists render as React text, never `innerHTML`.
- All editor content lives only in React state and encrypted storage (vault or ciphertext API blob). No plaintext editor state is persisted.

## Measured builds after this increment

| Asset | Size (raw) |
|---|---:|
| Server `main` chunk | 1,541,539 bytes |
| Local/Tauri `local` chunk | 883,293 bytes |

Bundle separation check still passes. No installer size gate change was made.


## Attachment and memory records

Phase 4A reports authenticated per-chunk encryption and manifest binding. Latest report uses entry-kind metadata for capsules/collections; classification, backup compatibility, server opening and isolation remain to be verified. Do not claim full parity or a cryptographic time lock.


## Local vault format and legacy compatibility

The following describes the documented v1 format, retained for compatibility; verify exact current v2 framing against implementation before changing it. Applies to memory, dev IndexedDB and Tauri stores.

- One header blob: format version `1`, 16-byte random vault id, Argon2id parameters `m/t/p/hashLength` and a 16-byte salt, the random 256-bit data key wrapped under a password-derived KEK, and the same data key wrapped under the recovery key. **Unlock reads the KDF parameters from the header and validates them** (`m` 8192–262144, `t` 1–10, `p` 1–8, hash length 32, salt exactly 16 bytes) — nothing is hardcoded at unlock.
- Legacy v1: one record per day. The stored id is `HKDF-SHA-256(id-subkey, vault-id, "memoirly/record/<date>/v1")`, so the id does not reveal the date. HKDF is HMAC-based, so this is a keyed derivation using an existing `packages/crypto` primitive — no new primitive was introduced.
- Legacy v1 record bytes: `version byte | iv(12) | ciphertext+tag`, AES-256-GCM via `CryptoProvider.encrypt/decrypt`, fresh IV per write, AAD = `version | vault id | record id`. Swapping records between days or vaults fails authentication. The date, diary text, food log and updated timestamp are all inside the ciphertext.
- Backup file: versioned JSON with the header, all still-encrypted records, and an integrity manifest sealed under the metadata subkey with AES-GCM. In the original v1 backup format there is no separate SHA-256 digest; tampering is detected by GCM authentication of the manifest and of every record during import.

**Visible metadata on disk:** record count, approximate per-record sizes, file modification times, and the app-data folder name. The vault id is in the header but is a random identifier, not a date or username. No plaintext date, diary text, food text, password, unwrapped secret key or recovery key is stored in the documented local format.

### Benchmark and calendar decision

Historical benchmark: 3,650 daily records (10 years) measured on the development laptop with the Node reference provider: **write 900 ms, decrypt-all 316 ms**. Argon2id unlock at the real parameters costs more than decrypting all records, so the calendar is built by decrypting on unlock. There is **no separate encrypted index blob** — fewer moving parts and no second integrity surface.

### Fixed compatibility vectors

`packages/vault/test/vectors.ts` contains fixed header, record-id, record-byte and backup-byte vectors generated with a deterministic test RNG (`packages/vault/scripts/generate-vectors.ts`, path to verify in repository). Preserve byte compatibility. See SECURITY_CHECKLIST.md for offline guessing, deletion/rollback and unlocked-host limitations. Phase 4A attachment SHA-256 hashes are distinct from the original v1 backup manifest.
