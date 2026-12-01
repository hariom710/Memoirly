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

- The existing **5 MB backup validation limit is unchanged** in both modes. It remains a documented blocker for large attachments; Phase 2 must replace it with streaming/chunked resource controls and safe per-attachment limits before attachments are added. No size limit was removed.
- Legacy one-per-day `entries` remain readable and untouched. They are not silently converted to v2.
- Trash records carry no top-level date, so they are carried by backups but not counted in preview totals.
- Client-generated UUIDs are opaque identifiers, not derived from private content.
- Interrupted imports are protected by batch atomicity in the local vault and by per-record `If-Match` writes on the server; a partially applied server import can be retried and will skip records that are already present and newer.

## Phase 2 preflight corrections

- Phase 2 did **not** implement a true streaming JSON parser. It raised the cap to 512 MB and added per-record and record-count bounds. A bounded streaming **file reader** now rejects oversized files before accumulating them, and parsing additionally enforces a 20,000-record cap and a total-decoded-byte cap. `JSON.parse` still holds the accepted text in memory, so the configured cap remains the effective memory bound; constrained devices should lower `memoirly-max-backup-bytes`. Chunked attachment framing remains a Phase 4 task.
- Multiple independent vaults are implemented only in **local/desktop mode** (namespaced IndexedDB/Tauri stores). Server-mode web still has one account vault; there is no server-side multi-vault API. This asymmetry is deliberate and documented, not claimed as parity.
- Biometric and hardware-key unlock remain BLOCKED (`docs/PLATFORM_UNLOCK.md`).
