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

## Known limitations

- The existing 5 MB backup validation limit is unchanged; Phase 2 must replace it with streaming/chunked resource controls before large attachments are added.
- Legacy one-per-day `entries` remain readable and untouched. They are not silently converted to v2.
- Client-generated UUIDs are opaque identifiers, not derived from private content.
