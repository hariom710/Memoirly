# Memoirly Feature Expansion Ã¢â‚¬â€ Master Implementation Plan

Status: **Approved roadmap; implementation in progress. See current status below.**. This document does not deploy, tag or publish anything. It supersedes the "parked" language in earlier docs: native mobile is permanently removed and must never be reintroduced.

> **Superseding rules (read first).** The permanent product rules in `AGENTS.md` override every historical AI reference in this plan. The generated-AI subsystem described in Â§4.8, Â§5, Â§6, Â§8 and the original Phase 8 was **permanently removed**; no AI runtime, model, generated-state record (`0007_ai_state`) or cloud inference exists or may be added without explicit product-owner approval. It is replaced by seven deterministic, default-disabled, in-memory-only lightweight NLP utilities (Phase 9). Sections 3-8 remain as the historical baseline record; do not implement their AI items.

## 1. Objective and scope

Transform Memoirly into a complete, premium, privacy-first journaling, memory and life-tracking application while preserving its identity: **a private diary that belongs entirely to the user**.

Supported products: **Web**, **Windows**, **macOS (arm64 + x64)**, **Linux**. Responsive browser use on phones remains supported. No native mobile app, Expo, React Native or EAS.

All features in sections 4Ã¢â‚¬â€œ11 of the owner's brief are approved. They will be implemented in dependency-aware phases, each with its own tests, verification and commit. No single oversized commit.

## 2. Baseline (audited at commit `6aa4cac`)

- `apps/api`: Fastify + OPAQUE + PostgreSQL, ciphertext-only entries, CSRF, bearer/native sessions, strict headers and rate limiting.
- `apps/web`: React with three build entries Ã¢â‚¬â€ server, local (browser dev/test), Tauri Ã¢â‚¬â€ and enforced bundle separation.
- `apps/desktop`: Tauri 2 shell with opaque-byte blob commands and minimal capabilities.
- `packages/crypto`: Argon2id, HKDF-SHA-256, AES-256-GCM with AAD, recovery keys, fixed vectors.
- `packages/shared`: zod wire schemas.
- `packages/vault`: framework-free local vault, v1 header/record/backup formats, three stores under one contract suite.
- Tests: Vitest crypto 14, vault 19, API 51, web 20; Playwright server 16 + local 1; Rust 4.
- Desktop installers built on CI: 2.2Ã¢â‚¬â€œ4.23 MB, under the 30 MB gate.

## 3. Historical feature inventory (baseline at 6aa4cac)

Legend: **EXISTS** = already implemented; **PARTIAL** = foundation exists; **MISSING** = no implementation.

| Area | Features | Status |
|---|---|---|
| Writing | Rich text, Markdown, titles, multiple entries/day, tags, favourites, pinned, search, word count, stats, distraction-free/fullscreen, templates, encrypted drafts/revisions | MISSING (baseline: plain textarea, one record/day, 0.8 s autosave) |
| Filters | Date range | PARTIAL (only `from`/`to` and calendar) |
| Security | Auto backups, retention, integrity audit, trash/restore, sleep/session lock, password strength, clipboard clear, multiple vaults, portable vault, biometrics, hardware keys | MISSING / PARTIAL (manual backup export, length hint, idle+hidden lock, recovery key, encrypted backup manifest) |
| Life modules | Mood, habits, structured food, sleep, goals, gratitude, dreams, expenses, tasks, timeline, milestones | MISSING (food is one encrypted free-text field) |
| Memories | Attachments (image/PDF/doc/audio), voice recording, galleries, On This Day, Time Capsule, collections, PDF Memory Book, Wrapped | MISSING |
| Dashboard | All locally computed statistics | MISSING |
| UI | Themes, fonts, layouts, shortcuts, fullscreen, collapsible/custom nav, reduced motion | MISSING / PARTIAL (responsive Tailwind layouts, ARIA labels) |
| Import/export | Memoirly encrypted backup, JSON | EXISTS |
| Import/export | Markdown, plain text, PDF, HTML, Day One, Obsidian, duplicate detection, HTML sanitization | MISSING |
| AI | All listed optional local AI features | MISSING (no dependency, no route, disabled by default by design) |

Do not duplicate the existing encrypted backup, JSON export, OPAQUE auth, autosave or conflict-resolution implementations.

## 4. Architecture decisions

### 4.1 One logical model, two data sources

- Add a **v2 record envelope** in `packages/vault`: version, stable opaque record id (HKDF over kind + date + ordinal + random nonce), record kind, ciphertext, AAD binding (vault id, record id, kind, version), `createdAt`, `updatedAt`.
- Extend the logical entry payload with additive fields: `title`, `body` (Markdown string), `food`, `tags`, `category`, `mood`, `favourite`, `pinned`, `templateId`.
- Keep the v1 record readable forever. v1 maps to one `entry` record with implicit date and empty optional fields.
- `DataSource` gains additive methods; server mode gets additive API routes/columns, local mode uses the vault. Server behavior for existing clients must remain unchanged.

### 4.2 Storage layout

- Vault header stays v1-compatible; add v2 capabilities in a new authenticated **capabilities record**, not by rewriting the header.
- Record kinds: `entry`, `draft`, `revision`, `trash`, `attachment`, `attachment-chunk`, `mood`, `habit`, `habit-log`, `meal`, `sleep`, `goal`, `goal-update`, `gratitude`, `dream`, `expense`, `task`, `milestone`, `collection`, `timecapsule`, `settings`, `manifest`.
- Attachments: encrypt before storage; chunk large blobs (Ã¢â€°Â¤1 MiB chunks) into separate records; encrypt filename, MIME type and thumbnail with the metadata subkey; no plaintext temp files.
- Search: decrypted in memory on unlock; no plaintext index on disk unless it is separately encrypted.
- Multiple vaults: vault id becomes the namespace; vault list is metadata-only (opaque ids + encrypted labels); active vault held in memory.

### 4.3 Rich text without bloat

- Store Markdown as the canonical body (portable, plain-text, diffable, no HTML in ciphertext).
- Editor: Tiptap 3 WYSIWYG with Markdown mode and DOMPurify sanitization; see JOURNAL_V2.md. No CDN.
- Undo/redo via a bounded in-memory history stack; no new state library.
- Tables/checklists via Markdown syntax; renderer must handle them or degrade to code blocks honestly.
- Never render remote images or scripts from entry content.

### 4.4 Backup v2 and migration

- Keep reading v1 backups (header + `records` map + sealed manifest).
- Add v2: versioned manifest, record kinds, chunked attachments, authenticated tree of record IDs, and streaming-friendly framing. Validate every record and manifest before import.
- Replace fixed 5 MB validation with a configurable, documented limit (initial default 512 MB total, per-record 25 MB) enforced in TS and Rust; never remove limits without replacement.
- Migration is crash-safe: write new records first, update manifest last, keep v1 records until verification passes; interrupted migration is recoverable.
- Document that manifests cannot prevent rollback to an older valid vault snapshot.

### 4.5 Server API

- Additive Drizzle migrations: new tables for module records, attachments metadata (ciphertext only), revisions, trash and vault capabilities. No destructive ALTERs.
- Keep the existing `entries` unique `(user_id, entry_date)` for compatibility; multiple entries/day are represented in new `entry_v2` rows linked to the same date, with v1 entries readable by existing clients.
- All new payload fields are ciphertext; server never decrypts. Existing 1 MB body limit stays for legacy routes; new chunked upload route has its own bounded limits.

### 4.6 Security/privacy decisions

- Biometrics/hardware keys are **additional unlock methods** only; password and recovery key remain mandatory fallbacks. Use platform-secured storage, never raw passwords or unwrapped keys in config files.
- Where a platform capability is unavailable (Linux credential store, hardware keys, voice recording, macOS biometric), document the limitation; never simulate support.
- Lock on sleep/session events where the OS exposes them; otherwise document the gap.
- Clipboard clearing on lock where supported by the platform API.
- All analytics computed after decryption in memory; no telemetry, no ads, no external services, no cloud AI by default.

### 4.7 UI architecture

- Desktop-first shell with collapsible sidebar, module registry and user-controlled hide/show.
- All settings/theme data stored as encrypted vault records (or non-sensitive opaque preferences where strictly non-private).
- CSS variables for themes (light/dark/system/sepia/AMOLED/accent), font settings, reduced motion, responsive layouts.
- Dashboard/charts hand-drawn with SVG/CSS to avoid chart-library weight.

### 4.8 AI subsystem (optional, last)

- Separate module, disabled by default, no models in installers, no cloud without explicit consent.
- Evaluate local runtimes before choosing; encrypt generated text/embeddings; clear AI state on lock; provide model/data deletion controls.
- Web uses supported browser inference or an explicitly configured local endpoint Ã¢â‚¬â€ never silent cloud fallback.

## 5. Feature dependencies

```text
Vault v2 schema + opaque IDs + manifest
  Ã¢â€Å“Ã¢â€â‚¬Ã¢â€â‚¬ multiple entries/day + titles/tags/moods metadata
  Ã¢â€â€š     Ã¢â€Å“Ã¢â€â‚¬Ã¢â€â‚¬ search, filters, word count, stats, dashboard, Wrapped
  Ã¢â€â€š     Ã¢â€Å“Ã¢â€â‚¬Ã¢â€â‚¬ templates, favourites, pinned, On This Day
  Ã¢â€â€š     Ã¢â€â€Ã¢â€â‚¬Ã¢â€â‚¬ revisions + trash + restore
  Ã¢â€Å“Ã¢â€â‚¬Ã¢â€â‚¬ attachments + chunks + encrypted metadata
  Ã¢â€â€š     Ã¢â€Å“Ã¢â€â‚¬Ã¢â€â‚¬ galleries, previews, Memory Book PDF, voice notes
  Ã¢â€â€š     Ã¢â€â€Ã¢â€â‚¬Ã¢â€â‚¬ larger streaming backup v2
  Ã¢â€Å“Ã¢â€â‚¬Ã¢â€â‚¬ modules (mood/habit/food/sleep/goals/expenses/tasks/milestones)
  Ã¢â€â€š     Ã¢â€â€Ã¢â€â‚¬Ã¢â€â‚¬ dashboard analytics + custom filters
  Ã¢â€Å“Ã¢â€â‚¬Ã¢â€â‚¬ multiple vaults + portable vault
  Ã¢â€â€Ã¢â€â‚¬Ã¢â€â‚¬ AI (needs decrypted in-memory data + encrypted generated state)
UI shell + themes + module registry depends on all above for navigation.
Import/export formats depend on v2 model + sanitizer + conflict rules.
```

## 6. Database migrations (server, additive)

1. `0005_feature_records`: `entry_v2`, `entry_revision`, `entry_trash`, `vault_capability`, `module_record` (kind, date, ciphertext, version), indexes on `(user_id, kind, date)`.
2. `0006_attachments`: `attachment_meta`, `attachment_chunk` (ciphertext only, size bounds, owner record id).
3. `0007_ai_state`: only if optional AI is enabled by owner later; encrypted generated records.
No migration deletes existing columns/tables. Every migration has an up/down verification test against a legacy fixture.

## 7. Vault format migrations

- v1 Ã¢â€ â€™ v2 in memory on unlock, persisted with an authenticated capabilities record; v1 records remain until the manifest confirms v2.
- Record format v2 is additive; readers must skip unknown fields safely.
- Fixed test vectors for both v1 and v2; migration tests with real v1 fixtures; interrupted-migration tests; downgrade refusal with clear message.

## 8. Security and privacy implications

- New metadata encrypted; visible disk metadata remains: record count, sizes, modification times, vault folder name.
- Rich text sanitized on render; imported HTML sanitized and never executed.
- Attachments encrypted before disk/network; filenames/MIME/thumbnails encrypted where feasible; no remote image loading without permission.
- Search index memory-only by default; on-disk index must be encrypted.
- Lock clears decrypted state, search index, AI state and clipboard where supported.
- New dependencies reviewed for size and supply-chain risk; no ads/telemetry/cloud requirements.

## 9. Testing requirements per phase

Unit tests, vault contract tests, schema/migration tests, security regressions, server + local Playwright E2E, both web builds, bundle separation, Rust fmt/clippy/test, installer build, size checks, and explicit tests for: wrong password, recovery unlock, password change/regeneration, corrupted backup, interrupted migration/write, disk-full, malformed import, large attachment, concurrent editing, offline mode, conflicts, restore, lock during background work, upgrade compatibility, platform-unsupported fallbacks.

Never mark an unexecuted test as passed. Installed-app testing stays pending until the owner pastes Diagnostics.

## 10. Acceptance criteria and feature status matrix

Statuses: **NOT STARTED / IN PROGRESS / IMPLEMENTED / AUTOMATED TESTS PASSED / MANUAL VERIFICATION PENDING / FULLY VERIFIED / BLOCKED**.

Every phase updates this matrix in `docs/FEATURE_EXPANSION_PLAN.md` with the actual status and evidence. A feature is not "done" until automated tests pass; "fully verified" requires owner/tester confirmation where manual checks exist.

## 11. Rollback strategies

- Each phase is one or more small commits; revert a commit if regressions appear.
- Vault v2 migration is forward-only for data safety, but v1 records are retained so a prior build can still read them.
- Server migrations are additive; rollback = revert application code while leaving additive tables harmlessly unused.
- Backup v2 importer always accepts v1; no format is removed.
- No Git history rewriting.

## 12. Platform compatibility notes

- Windows/macOS/Linux binary features are gated behind capability detection with documented limitations.
- 30 MB installer gate remains; AI models and large assets are never bundled.
- Responsive web layouts preserved; phone-browser/PWA checks remain manual and separate from native apps.

## 13. Implementation order

0. This plan (current commit).
1. **Phase 1:** vault v2 foundations + advanced journaling (multiple entries, titles, tags, search, templates, revisions/trash groundwork).
2. **Phase 2:** security and reliability (auto backups, integrity, trash, lock events, password strength, clipboard, multiple vaults; platform unlock where supported; document gaps).
3. **Phase 3:** life modules.
4. **Phase 4:** attachments and memory features.
5. **Phase 5:** dashboard/analytics.
6. **Phase 6:** UI/customization.
7. **Phase 7:** import/export formats.
8. **Phase 8:** optional offline AI (only after explicit evaluation and owner confirmation of runtime).

Each phase: inspect Ã¢â€ â€™ implement Ã¢â€ â€™ tests Ã¢â€ â€™ verify Ã¢â€ â€™ docs Ã¢â€ â€™ commit.

## 14. Blockers and safe alternatives (known now)

- Hardware security keys, macOS biometric and Linux credential storage may be unsupported by available Tauri APIs; document blockers and provide password/recovery fallback rather than simulate.
- Voice recording needs platform permissions; expose only where supported.
- AI depends on a runtime evaluation; do not promise model availability on low-memory systems.
- PDF generation will use the browser/OS print pipeline or a small reviewed library; no large bundled renderer.

## 15. Current status (reported, not independently rerun)

| Phase | Status | Remaining work |
|---|---|---|
| 1 | Automated tests reported passed | Installed-app checks |
| 2 | Partial | Hardware unlock; true streaming parsing not implemented; server has one vault per account |
| 3 | Implemented as reported | Confirm module-specific coverage and parity |
| 4A | AUTOMATED TESTS PASSED | Tracker soft-delete for all 11 kinds, vault-level move/restore/permanent-delete, undo/redo integration, server/local parity with If-Match version checks, ciphertext-only backups. Evidence: vault 61/61 (24 new acceptance + 3 measured-memory + 2 listing regression); web 33/33 (3 new server attachment tests); API 60/60; crypto 14/14; server E2E 19/19; local E2E 5/5; typecheck/lint/build/bundle PASS; fresh NSIS installer 2.39 MiB |
| 4B | IMPLEMENTED AS REPORTED | Action-history engine (30-entry bounded past/future stacks, generation guards, `useSyncExternalStore` hook); AppShell Undo/Redo buttons and Ctrl/Cmd+Z/Ctrl/Cmd+Shift+Z/Ctrl+Y shortcuts with form-field exclusion; UndoToast driven by shared engine. Evidence: web 222/222; typecheck/lint/build PASS; installer 2,909,638 B |
| 4C | FULLY VERIFIED | Unified trash screen with search, record-type filter, sort by date/name; retention/expiry info; individual Restore with undo/redo integration; individual permanent deletion with explicit confirmation and `invalidateHistoryFor()`; `/trash` route and page added for server mode; E2E: server 33/33 passed; local 28/28 passed; Phase 4C E2E: 1/1 both server and local. Evidence: web 49 test files, 222 tests pass; server E2E 33/33; local E2E 28/28; typecheck/lint PASS |
| 4D | FULLY VERIFIED | All 11 tracker kinds support reversible encrypted soft-delete via shared TRASH_KIND mechanism; Recently Deleted screen with bulk selection (never includes hidden/filtered records), bulk restore (partial failure reporting), bulk permanent deletion (with confirmation, history invalidation); TrackerHub replaces irreversible delete with soft-delete, integrated with action-history engine. Evidence: vault tracker-trash test (4 tests); phase4d-tracker-trash test (7 UI tests); phase4d-server-tracker-trash test (3 server parity tests); typecheck/lint PASS; 222 web tests pass |
| 4E | FULLY VERIFIED | Revision history with 80-char readable previews and ellipsis, ConfirmRestoreRevision dialog before restore, undo/redo integration recording actions in history, stale-version protection via security epoch checks (clears on lock/logout/vault-switch). Evidence: 222/222 web tests pass; typecheck/lint EXIT 0 across all 7 projects; no regressions |
| 5A | IMPLEMENTED | Shared RichTextEditor in Diary and Journal; shared AppShell Undo/Redo with input/contenteditable shortcut precedence; durable encrypted drafts via the Diary outbox and Journal draft records with explicit resume/discard; readable-word/char/reading-time stats via analytics.ts. Evidence: phase5g restoration tests, full E2E, typecheck/lint PASS. |
| 5B | IMPLEMENTED | Diary autosave states Saving / Saved / Unsaved / Offline / Conflict / Failed; unsaved navigation guard with beforeunload and in-page confirm; focus mode with Escape and preserved editor state; epoch guards on async saves. |
| 5C | IMPLEMENTED | Persistent Diary title, tags, category, mood, favourite and pin stored as an encrypted v2 draft record (diary-meta.ts), excluded from ordinary journal browsing; Journal keeps its existing editor metadata. |
| 5D.1 | IMPLEMENTED | Diary template selector reusing BUILT_IN_TEMPLATES and source.templates; custom template duplication and conflict replacement confirmation in Journal. |
| 5D.2 | IMPLEMENTED | Editable duplicate copy dialog, unique identity, same-date/occupied-date/invalid-date guards, rollback on copy failure and shared Undo/Redo; Journal duplication guards and attachment rollback. |
| 5D.3 | IMPLEMENTED | Entry-scoped attachments with drag-drop, progress, cancel, retry, previews, rename, download and soft-delete removal; independent ownership and vault isolation. |
| 5E | IMPLEMENTED | List, grid, calendar and timeline browsing with remembered view preference, sorting, filters, counts, incremental loading and direct actions. |
| 5F | IMPLEMENTED | Emotional Harmony visual and accessibility polish; contextual action menus, responsive layouts, reduced motion/transparency and theme parity. |
| 5G | IMPLEMENTED | Restoration of 5A-5C, Phase 5D gap closure, security hardening (epoch clearing, revision-restore snapshot, duplicate rollback, no orphan chunks), accessibility closure and full verification. Evidence: web 258, vault 107, crypto 15, API 71, desktop 3, Rust 4 unit tests; server E2E 33/33 and local E2E 28/28 on fresh builds; workspace typecheck/lint PASS; high-severity dependency audit PASS; nine palettes verified with no overflow. |
| 6 | Not started | Follow approved sequence above |

Latest supplied report: HEAD `4e0de7f`, origin/main `a3642cf`, dirty tree; 46 web and 68 vault tests reported passing, attachment E2E 2/2 per mode (other totals conflict). No fresh Tauri build established. Do not infer Phase 4C completion from these tests. Recheck actual repository before changing status.

Time Capsule opening is an application-level date restriction, not a cryptographic time lock. Exclude unopened content and collection records from ordinary journal views/search/analytics. Verify opening is atomic or retry-safe. Collections reference original records; deleting a collection must not delete originals. Complete both modes before advancing. Preserve existing data and test migration if changing record classification.

## 16. Design and engineering standard

Follow root AGENTS.md. Original Apple-inspired desktop-first design: shared neutral surface/accent tokens, system typography, rounded surfaces, selective glass with solid fallback, purposeful interruptible motion, reduced motion/transparency, keyboard access, visible focus, accessible dialogs, responsive web, contextual toolbars and collapsible navigation. No Apple branding or unnecessary dependencies. Apply to new UI now; full redesign remains Phase 6. Reuse working code, targeted edits, no duplicate implementations. Each increment requires actual feature tests, truthful report, commit/push verification; no deployment, tags or releases without owner approval.

## 17. Historical implementation evidence

The following is the supplied historical log, not a fresh test run. Earlier limits and test totals are superseded by later entries where applicable.

| Increment | Feature | Status | Evidence |
|---|---|---|---|
| `vault-v2-foundation` (this commit) | v2 record framing, opaque ids, multiple entries/day, titles/tags/category/mood/favourite/pinned, search, word count, drafts, revisions + restore, trash + restore + permanent delete, v1/v2 backup round trip, readable export v2 | **AUTOMATED TESTS PASSED** | `packages/vault/test/features.test.ts` (5 new tests); vault suite 24/24; full typecheck, lint, web/local/tauri builds and bundle separation PASS |
| `local-journal-ui` (this commit) | Local-mode Journal screen: multiple entries/day, titles, tags, category, mood, favourites, pinned, search, word count, encrypted drafts, revision history + restore, trash + restore + permanent delete | **AUTOMATED TESTS PASSED** | `apps/web/e2e-local/journal.spec.ts`; local E2E 2/2; web typecheck and lint PASS |
| `server-journal-api` (this commit) | Server-mode v2 journal: additive `journal_entries`/`journal_revisions` tables + migration `0005`, client-generated opaque UUIDs, ciphertext-only metadata, ownership checks, mandatory `If-Match` concurrency, CSRF/session protection, trash/restore/permanent delete, drafts, revisions, legacy coexistence | **AUTOMATED TESTS PASSED** | `apps/api/test/journal.test.ts` (7 new tests); API suite 58/58; shared + API typecheck PASS; additive migration `0005_powerful_junta.sql` applied locally |
| `server-journal-ui` (this commit) | One shared `JournalScreen` used by server web and local/desktop: create/edit, multiple entries/day, titles, tags, category, mood, favourites, pinned, search, word count, drafts, revisions + restore, trash + restore + permanent delete. Server source encrypts every field before transmission and uses If-Match. | **AUTOMATED TESTS PASSED** | `apps/web/e2e/journal.spec.ts`; server E2E 17/17, local E2E 2/2; web typecheck and lint PASS |
| `rich-text-editor` (this commit) | Tiptap 3 WYSIWYG editor in both modes: bold/italic/underline/strike, headings, bullet/numbered/checklists, quotes, tables, inline code, code blocks, dividers, undo/redo, keyboard shortcuts, Markdown mode toggle, DOMPurify sanitization, versioned `markdown-v1` content format | **AUTOMATED TESTS PASSED** | `apps/web/test/markdown.test.ts` (3 new tests); web suite 23/23; server E2E 17/17, local E2E 2/2; builds + bundle separation PASS; decision in `docs/JOURNAL_V2.md` |
| `templates` (this commit) | Eight built-in templates; custom template create/edit/duplicate/delete/preview/use in both modes; custom name and body encrypted in vault records and server `journal_templates` (migration `0006`), offline in desktop | **AUTOMATED TESTS PASSED** | vault 25/25, API 59/59, web 23/23; server E2E 18/18, local E2E 3/3; migration 0006 applied locally |
| `advanced-filters` (this commit) | Combined title/body/tag/category/mood/date/favourite/pinned filters with four sort orders, clear-all, trash opt-in, in-memory filtering only, sensitive state cleared on component unmount/lock; server/local list order parity | **AUTOMATED TESTS PASSED** | `apps/web/test/filters.test.ts` (3 new tests); web 26/26; server E2E 18/18, local E2E 3/3 |
| `focus-mode` (this commit) | Fullscreen/focus writing, hide non-editor controls, adjustable width and font size, optional word count, visible save status, Ctrl/Cmd+Shift+F and Escape shortcuts, layout restored on exit, fullscreen unsupported gracefully in WebViews | **AUTOMATED TESTS PASSED** | new local E2E focus test; local E2E 4/4, server E2E 18/18; web typecheck and lint PASS |
| `backup-compatibility` (this commit) | v1/v2 mixed backups, legacy unlock/entries, rich text, drafts, revisions, trash, templates round trip; newer-entry protection, tamper rejection; server export/import extended additively with v2 records; template `If-Match` switched to numeric version; 5 MB limit unchanged | **AUTOMATED TESTS PASSED** | `packages/vault/test/compatibility.test.ts` (3 new tests), vault 28/28; API 60/60; server E2E 19/19; web 26/26; docs/JOURNAL_V2.md updated |
| `final-verification` (this commit) | Full Phase 1 verification gate: frozen install, lint, typecheck, all unit suites, both Playwright suites, all three web builds, bundle separation, Rust fmt/clippy/tests, Windows NSIS installer and size gate | **AUTOMATED TESTS PASSED** | see final report; installer 2.38 MiB (< 30 MB); ports checked free before E2E |
| Ã¢â‚¬â€ | Fresh GitHub CI run on the final push, installed-app behavior | MANUAL VERIFICATION PENDING | owner to confirm CI status and paste installed-app Diagnostics |
| `phase2-backup-limits` | Replace 5 MB gate with 512 MB total / 25 MB per record configurable caps in TS and Rust; backup verification without import; vault audit + corruption detection; diagnostics and local UI wiring | **AUTOMATED TESTS PASSED** | vault 30/30; web 26/26; API 60/60; server E2E 19/19; local E2E 4/4; typecheck/lint/builds PASS; cargo fmt/clippy PASS |
| `phase2-auto-backup` | Automatic encrypted desktop backups with configurable frequency and retention, atomic writes and pruning via existing BlobStore; configurable encrypted-trash retention; auto-lock now covers the Journal screen; browser build reports automatic backups as unavailable | **AUTOMATED TESTS PASSED** | vault 31/31 (new trash-prune test); local E2E 4/4; typecheck/lint, local + Tauri builds, bundle separation, cargo fmt/clippy PASS |
| `phase2-lock-and-strength` | Lock on hidden/session-like events in both modes, best-effort sensitive clipboard clearing on lock, local password-strength indicator in vault creation and web password change; platform limits documented | **AUTOMATED TESTS PASSED** | `apps/web/test/security-ui.test.ts` (2 new tests); web 28/28; server E2E 19/19, local E2E 4/4; typecheck/lint/builds PASS |
| `phase2-vaults` (this commit) | Multiple independent encrypted vaults with namespaced IndexedDB/Tauri stores and opaque-id registry; portable vaults via encrypted backup; Tauri build keeps default namespace backward compatible | **AUTOMATED TESTS PASSED** | `apps/web/test/vault-registry.test.ts` (2 new tests); web 30/30; local E2E 5/5; typecheck/lint PASS |
| Ã¢â‚¬â€ | Biometric unlock, Linux credential storage, hardware security key | **BLOCKED** | No real platform/hardware verification available; facts and safe alternatives in `docs/SECURITY_CHECKLIST.md`; password + recovery key unchanged |
| `phase2-verification` | Full Phase 2 gate: frozen install, lint, typecheck, all unit suites, both Playwright suites, three web builds, bundle separation, Rust fmt/clippy/4 tests, fresh Windows NSIS installer | **AUTOMATED TESTS PASSED** | installer 2.39 MiB (< 30 MB); server E2E 19/19; local E2E 5/5; vault 31/31, web 30/30, API 60/60; ports checked free before E2E |
| `phase3-preflight` (this commit) | Confirmed Phase 2 had no streaming parser; added bounded streaming file read, 20,000-record cap and total decoded-byte cap; documented asymmetric multi-vault support; added Phase 3 record kind constants and Vault convenience methods; all 11 Phase 3 modules (mood, habit, food, sleep, goal, gratitude, dream, expense, tasks, timeline, achievements) implemented with vault integration | **AUTOMATED TESTS PASSED** | new vault bound test; details in `docs/JOURNAL_V2.md`; typecheck/lint PASS; 21 new record kind methods added to Vault class; 11 Phase 3 modules + pages added; backup bounds enforced (20,000-record cap, 512 MB total, 25 MB per-record) |
| `phase4-preflight` | Verified bounded-memory backup processing; added attachment record kinds (`attachment`, `attachment-chunk`) and Vault methods (`createAttachment`, `listAttachments`); confirmed no critical regressions; hardware unlock deferred; test coverage maintained | **AUTOMATED TESTS PASSED** | typecheck/lint PASS; 2 new Vault methods for attachment handling; attachment record kinds added to constants and ALL_RECORD_KINDS; test suite unchanged (32/32 vault, 30/30 web, 60/60 API) |
| `phase4a-verified` | Executable attachment acceptance suite; fixed `allOfKind` AAD-kind bug (also repaired Phase 3 life-module listing), authenticated manifest binding, per-chunk SHA-256, AAD identity binding, ciphertext-only storage, cross-attachment/vault isolation, cleanup/trash/prune, backup restore, audit, Local + Server DataSource parity | **AUTOMATED TESTS PASSED** | vault 61/61 (24 new acceptance + 3 measured-memory + 2 listing regression); web 33/33 (3 new server attachment tests); API 60/60; crypto 14/14; server E2E 19/19; local E2E 5/5; typecheck/lint/build/bundle PASS; fresh NSIS installer 2.39 MiB |
| Ã¢â‚¬â€ | Dashboard, UI themes, import/export, AI, remaining Phase 4B/C/D/E features | NOT STARTED | later phases |
| `phase4b-attachments` | Attachment UX: encrypted uploads/cancellation, gallery/previews, audio, trash/recovery, storage manager | **COMPLETED Ã¢â‚¬â€ AUTOMATED TESTS PASSED** | vault + web + API suites; local E2E + server E2E attach specs |
| `phase4c-classification` | Time Capsule + Collections record kinds; unopened capsule excluded from ordinary views | **COMPLETED Ã¢â‚¬â€ AUTOMATED TESTS PASSED** | `phase4-timecapsule-collections.test.ts` (6); classification regression tests |
| `phase4d-memory-features` | Memory Book PDF (jsPDF, photos, paging) + Annual Wrapped real tracker analytics | **COMPLETED Ã¢â‚¬â€ AUTOMATED TESTS PASSED** | `annual-wrapped.test.ts` (7), `memory-book-pdf.test.ts` (6) |
| `phase4e-audit-fixes` | Undefined-date safety, Phase 3 module verification, durable opening | **COMPLETED Ã¢â‚¬â€ AUTOMATED TESTS PASSED** | `phase3-trackers.test.ts`, `timecapsule-durable.test.ts` |
| `phase4-trackers` | All 11 Phase 3 trackers: local + server nav, real encrypted CRUD via TrackerHub + generic CRUD API | **COMPLETED Ã¢â‚¬â€ AUTOMATED TESTS PASSED** | tracker-integration.test.tsx (13), API trackers.test.ts (6), local/server E2E |
| `phase4-capsules` | Time Capsule local + server UI, sealed letters, countdown, app-level restriction, transactional idempotent opening, trash/recovery | **COMPLETED Ã¢â‚¬â€ AUTOMATED TESTS PASSED** | timecapsule-durable.test.ts (5), capsule API (4), local/server E2E |
| `phase4-collections` | Shared local/server Collections screen, references not copies, generic encrypted API, recovery | **COMPLETED Ã¢â‚¬â€ AUTOMATED TESTS PASSED** | collections-ui.test.tsx (2), collections API (1), local/server E2E |
| `phase4-final-verification` | Full gate: crypto 14, vault 92, API 71, web 79; server E2E 27, local E2E 12; typecheck/lint/builds, Rust fmt/clippy/tests, fresh NSIS installer 2,508,019 B (2.39 MiB < 30 MB) | **COMPLETED Ã¢â‚¬â€ AUTOMATED TESTS PASSED** | final report; manual installed-app/CI still owner-verified |


## Phase 5 Ã¢â‚¬â€ Dashboard and private analytics (completed)

- Shared `DashboardScreen` + `dashboard-analytics.ts` used in local and server modes; default landing at `/` (local unlocked screen + server). Accessible nav in both modes.
- Overview: date, entries, words, streaks, week/month, habits, sleep, goals, mood, tasks, achievements, capsules, On This Day, quick actions.
- Journal analytics: heatmap, distributions, streaks, verified-image photo counts, date ranges, local calendar/leap-year handling; excludes capsules/collections/deleted.
- Life analytics: all 11 tracker modules; expenses separated by currency; honest unavailability states; completed goals separate from achieved milestones.
- Interactive filters, widget show/hide/reorder/reset, compact layout, preferences in localStorage scoped to browser profile; keyboard access; printable report with privacy warning.
- Privacy: all calculations client-side; no external services/telemetry; decrypted state cleared on lock/logout/account change; cancellation + retry + partial error states.
- Final gate: crypto 14, vault 92, API 71, web 87 (264); server E2E 28, local E2E 13 (41). Typecheck/lint/build/bundle, Rust fmt/clippy/tests, fresh NSIS installer all passed.
- Reliability fix: bounded web Vitest workers + longer async timeouts for memory-hard argon2 vault setup under parallel load; no tests skipped.
- Memory measurement (1/10/50 MiB): whole-file buffers remain; arrayBuffers ~1x for upload and ~2x with reconstruction copy. Not constant memory.


## Phase 6 Ã¢â‚¬â€ premium design system and appearance

- Centralized tokens in `apps/web/src/index.css`: neutral foundation, accent variables, spacing/radius scale, clamp() editorial typography, glass material with solid fallback, press/entrance motion, reduced-motion/transparency support.
- Five themes (Light, Dark, System, Sepia, AMOLED), accent colours, Inter/System/Serif fonts, comfortable/compact density, live preview; preferences in localStorage via `lib/appearance.ts`, applied at startup in both local/server entries.
- Shared `Button`, `Input`, `Label`, `Card`, `ErrorText` refined; press feedback, accessible focus, soft-vs-primary ink contrast.
- Dashboard redesign: editorial greeting, bento grid, refined cards; Layout navigation uses glass surface and responsive collapsible menu.
- No new dependency; all offline; encryption/data unchanged.
- Verified: appearance.test.ts (3), dashboard-ui (3), ui (1); full gate crypto 14, vault 92, API 71, web 90 (267); server E2E 28, local E2E 15 (43); typecheck/lint/builds, Rust fmt/clippy/tests, fresh installer pass. Visual screenshots at 375/390/768/1024/1440/1920 with no horizontal overflow; sepia appearance screenshot reviewed.


## Phase 6B Ã¢â‚¬â€ remaining UI/UX

- Polished Journal, Diary calendar, all trackers, Collections, Time Capsules, Memory Book, Annual Wrapped with shared editorial heading tokens and refined surfaces; no new dependencies.
- Customization extended: adjustable global font size, line spacing and week-start preference in `AppearanceSettings`; persisted via `lib/appearance.ts`.
- Journal: fullscreen focus mode with writable width/font-size/line-spacing preferences persisted in localStorage; Ctrl/Cmd+K search focus; keyboard-shortcut reference dialog with Escape close.
- Calendar honours week-start preference via react-day-picker `weekStartsOn`.
- `Input` forwards refs; `Card` accepts div props; shared components reused.
- Visual screenshots captured from local and server apps (desktop + 390px mobile), no horizontal overflow; new specs `phase6b.spec.ts`, `phase6b-visual.spec.ts` (local/server).
- Verification: crypto 14, vault 92, API 71, web 92 (269 unit/vault/API); server E2E 29, local E2E 17 (46 E2E). Typecheck/lint/builds/Rust/fresh installer pass. Fixed flaky tracker refresh by generation-guarded refresh + immediate local row removal; test setup async timeout 20s.


## Phase 7 Ã¢â‚¬â€ data portability (completed)

- Shared `lib/portability.ts` + `DataPortabilityScreen` available from Data nav in local desktop and server web; one parser/serializer for both modes; encrypted transport via existing sources.
- Formats: Markdown, plain text, versioned readable JSON, sanitized HTML import + standalone HTML export, PDF export via Memory Book, Day One JSON import, Obsidian Markdown import/export. Encrypted Memoirly backup remains the full-fidelity format in Settings.
- Safety: size limit shared with backup caps, 20,000-record cap, kind/version/date validation, unsafe metadata key rejection, duplicate fingerprints, abort/cancellation, progress and summaries. No archive extraction, plugins or OCR.
- Security: all conversion local; server imports encrypted before transmission; no remote fetches; readable-export privacy notice; decrypted preview cleared on lock.
- Tests: portability.test.ts (11), data-portability-ui.test.tsx (2), local/server portability E2E (2). 1000-record JSON parse measured at 13 ms / 122,947 bytes (test-results/p7-perf.json).
- Final gate: crypto 14, vault 92, API 71, web 105 (282); server E2E 30, local E2E 18 (48). Typecheck/lint/build/bundle, Rust fmt/clippy/tests, fresh installer pass.
- Documented in docs/DATA_PORTABILITY.md (format matrix, unsupported fields, safety).


## Phase 9 â€” lightweight local NLP (implemented)

- Shared `lib/nlp-runtime.ts` + `lib/nlp-settings.ts` used by both local desktop and server web. Seven features, each off by default with an individual toggle in the shared `NlpSettings` component: SymSpell spelling, VADER tone, TextRank summaries, RAKE tags, BM25 search, TF-IDF related memories and language compatibility.
- Spelling checks the whole entry (or selected text) with exact occurrence offsets, ranked suggestions and explicit accept/ignore/dismiss; replacements use Tiptap chain commands so formatting, cursor position and undo history survive. Never automatic.
- RAKE tags come from actual entry content, exclude existing/duplicate tags, preserve manual tags and clear on entry/vault change. TextRank summaries are on-demand, dismissible, copyable and can be saved explicitly as a new encrypted entry. VADER tone is English-only, explains uncertainty and is never a diagnosis or profile.
- BM25 uses a vault-scoped in-memory index rebuilt on edits/deletions/restoration and cleared on lock/logout/vault switch; structural filters are preserved. TF-IDF related memories exclude current, deleted and unopened capsule records and support navigation while keeping results in memory.
- Language gate returns `unknown` when uncertain, does not differentiate Hindi/Marathi from Devanagari alone and blocks English-only algorithms for unsupported languages.
- Privacy: no external services, telemetry, model downloads, plaintext persistence or sensitive logging. Curated common-English dictionary with no third-party licence. Stale results rejected by generation counter; state cleared on lock, logout and vault switching. Ciphertext-only server storage unchanged. Legacy AI stubs (`ai.ts`, `audio-transcription.ts`, `reflection.ts`, `semantic-search.ts`, `tagging.ts`, `summarization.ts`) removed.
- Tests: `nlp-algorithms.test.ts` (17) and `nlp-integration.test.tsx` (9); local/server NLP Playwright specs. Benchmarks: `scripts/benchmark-nlp.ts` over 100/1,000/10,000 synthetic entries (results in `test-results/nlp-benchmark.json`).
- Documentation: AGENTS.md, README.md and SECURITY_CHECKLIST.md updated with the feature matrix and privacy boundaries.


## Phase 9 - product audit and hardening (completed on Windows)

Privacy, security, state-machine, feature-acceptance, NLP, data-integrity, UI, performance and documentation audits were run against the Phase 9 baseline (`8b428f6`). Fixes applied (root causes, no new frameworks):

- **P1** Offline outbox rows are now owner-scoped (`outbox-v2` store with `['owner','date']` key); the legacy store is retained but never read, so a shared browser profile cannot flush one account's ciphertext under another. Flush is cancelled on logout/lock. Session login/logout wires `setOutboxOwner`.
- **P1** Local "Unlock with recovery key" now calls `unlockRecovery(key)` instead of the password path; double-click unlock is guarded.
- **P1** Day One ZIP image import no longer uses Node `Buffer`; browser-safe `btoa` is used (Vitest previously masked the browser crash).
- **P2** Vault lock/switch/create/delete wait for in-flight transitions (`waitForIdle`) so actions are not silently rejected by `guardedTransition`; auto-backup discards results after a vault switch; failed `wipe()` no longer leaves a stuck unlocked UI.
- **P2** Journal list/search use a sequence guard against stale results; saving uses an in-flight guard; spelling offsets are invalidated on any content change; tracker edits preserve the original date; meal analytics respect the date range; Annual Wrapped receives the local tracker source; lock handling clears capsule titles; tracker lock listeners and StrictMode lifecycle are fixed; tracker required fields are enforced without breaking date fallbacks.
- **P2** Redis login-state consumption uses an atomic GET+DEL Lua script; Tauri backup paths are validated (absolute, no traversal); blob writes/batches enforce the 50 MB cap at the native boundary.
- **P3** Language compatibility is now an explicit user-visible action; progress bars expose `role="progressbar"`; themed borders replace disappearing black borders across dark/sepia/AMOLED; heatmap uses chronological order; portability and roadmap docs no longer contradict implementation.
- NLP performance: `RankingIndex` tokenizes once per vault and reuses tokens for BM25/TF-IDF (cached 10k searches ~394 ms/421 ms vs ~1109 ms/1035 ms uncached); suggestions scan the compact dictionary by edit distance (~25-60 ms vs ~1.7 s edit-2 enumeration). Search remains in memory, generation-checked and cleared on lock.

Verification: workspace typecheck, lint, crypto 14, vault 92, API 71, web 153, local E2E 19, server E2E 31, Rust fmt/clippy/4 tests, production/local/tauri builds, bundle separation, fresh Windows NSIS installer (2,755,360 bytes = 2.76 MB = 2.63 MiB), benchmark 100/1k/10k in `test-results/nlp-benchmark.json`.

**Platform limits (honest):** only Windows installer was built and executed here. macOS (arm64/x64) and Linux (deb) installers, installed-app behavior, real hardware keys/biometrics and deployed-server behavior remain owner/CI verification tasks; they are NOT claimed as passed.

## UX Phase 0 Ã¢â‚¬â€ security and data safety (completed)

- Auto-lock now covers every unlocked screen, including local Data and Diagnostics (and the one-time recovery-key proof screen). Lock, logout and vault switching share one `announceSecurityReset` epoch; keyed screen subtrees and a re-created Tiptap instance clear transient forms, search results, previews and editor undo history.
- LocalApp clears decrypted diary text, import text/previews, passwords, recovery key, diagnostics and old messages on every security reset. Async callbacks are generation-checked so a late read/import/export/diagnostic result cannot repopulate the UI.
- `LocalDataSource.forceLock()` and bounded `waitForIdle(2000)` guarantee auto-lock cannot hang; a superseded unlock discards its freshly decrypted keys instead of reopening the vault. A read resolving after the user typed no longer overwrites or skips that edit.
- Irreversible deletions (journal trash, templates, capsules, collections, attachments, server diary entry) use the shared `ConfirmDelete` alertdialog with an explicit "cannot be undone" warning; the vault delete keeps its stronger typed DELETE + password gate.
- Evidence: web unit 162/162 (new `phase0-security.test.ts`, `phase0-ui.test.tsx`), local E2E 22/22 (new `phase0-security.spec.ts`: lock on Data/Diagnostics, plaintext cleared, cross-vault isolation), typecheck and lint PASS. Server E2E not rerun (no local Postgres configuration); server session lock is covered by unit tests. Installer untouched.
### UX Phase 0 closure audit (targeted verification)

- Recovery lifecycle: interruption of the one-time recovery-key proof by auto-lock clears the displayed key but does not rotate or invalidate the existing recovery method. Verified with a real vault: after `forceLock()` the original recovery key still unlocks and reads the entry; only an explicit `regenerateRecoveryKey()` invalidates it (old key rejected, new key accepted).
- Slow crypto / forced lock: a store write gated beyond the 2 s idle budget still completed as ciphertext only; both vaults stayed locked, neither store contained the other's plaintext, and a post-lock read threw "Vault is locked". Superseded unlock transitions remain generation-discarded (`phase0-security.test.ts`).
- Editor history: a direct regression test proves a lock/unlock or vault switch creates a fresh Tiptap instance with empty undo history; undo on the stale instance cannot bring prior sensitive text into the live editor.
- Confirmed defect fixed: after the epoch-triggered editor recreation, a render could call commands on the destroyed editor (`TypeError: Cannot read properties of null (reading 'commands')`). `RichTextEditor` now guards `editor.isDestroyed`.
- Results: targeted 21/21 across six security specs; full web unit 165/165; typecheck and lint PASS. No installer rebuild, deploy, tag or push in this audit.
- Remaining external verification: server Playwright suite needs a configured Postgres `DATABASE_URL`; macOS/Linux installers, installed-app behaviour and a fresh CI run remain owner/CI tasks. The 30 MB installer gate was not re-measured (installer untouched).

### Next incomplete roadmap item (not implemented)

- There is no new approved implementation phase after UX Phase 0 in this plan. The original Phase 8 (optional offline AI) is permanently removed by the superseding rules and requires explicit product-owner evaluation/approval before any work; do not implement it.
- The open item is the external verification gate: execute the server E2E suite with Postgres, build/run macOS (arm64 + x64) and Linux installers, verify the installed apps offline (lock, recovery, auto-backup, diagnostics) and confirm a clean GitHub CI run.
- Dependencies: a configured Postgres test database, macOS/Linux build runners plus code-signing/notarisation where required, and owner access to installed-app diagnostics. Acceptance: all unit/E2E suites green in both modes, no plaintext/network regressions, installer size < 30,000,000 bytes on every platform, and owner sign-off. No code changes are implied until that gate reports a defect.
### Installed-app defect closure and final verification matrix

Root cause: `TauriVaultStore.getHeader()` typed the Rust `blob_read` result as a base64url string and called `fromBase64Url`, but Rust `Vec<u8>` crosses IPC as a number array. Fresh profiles therefore failed with `Invalid base64url input`. A second confirmed defect used `:` in namespaced blob keys (`vault-<uuid>:header`), which the Rust `BlobStore` rejects as an invalid name, so new vault creation in the installed app failed with `Invalid blob name`. Fixes: `decodeHeaderBytes()` decodes the number array directly, and `blobKey()` uses only characters accepted by `BlobStore`. Both are covered by `apps/desktop/test/tauri-store.test.ts` (3/3).

| Check | Result | Evidence |
|---|---|---|
| Workspace typecheck | PASSED | `pnpm typecheck` all packages |
| Workspace lint | PASSED | `pnpm lint` after removing temporary probes |
| Web unit tests | PASSED | 165/165 |
| Vault / crypto unit tests | PASSED | vault 92/92, crypto 14/14 |
| Local E2E | PASSED | 23/23, includes real-browser editor-history lock regression |
| Desktop store regression | PASSED | 3/3 node:test cases |
| Installed app: existing data compatibility | PASSED | fixed build starts to unlock screen with existing vault header, no decoder error |
| Installed app: fresh test vault, vault creation, diary save | PASSED | isolated WebView2 profile, encrypted save status reported `Saved` |
| Installed app: lock/unlock, recovery key, vault switching | PASSED | password and regenerated recovery key unlock; namespace switch/back restored no plaintext |
| Installed app: restart persistence | PASSED (diary) | encrypted diary entry reloaded after process restart |
| Installed app: diagnostics | PASSED | diagnostics output generated and cleared on lock |
| Installed app: offline requests | PASSED | only `tauri.localhost` and `ipc.localhost` observed; no external hosts |
| Windows NSIS installer | PASSED | 2,909,638 bytes (< 30,000,000); SHA-256 `05ac4ebf...1b4e779` |
| Server E2E | BLOCKED | configured `.env` uses `127.0.0.1:5433` (ECONNREFUSED); local PostgreSQL on 5432 rejects supplied credentials (`28P01`); no safe isolated test database could be created |
| API unit tests | NOT RUN | require the same unavailable PostgreSQL test database |
| Installed-app journal-after-restart timing check | NOT RUN | initial check raced the entry load; journal save and local-mode journal persistence are covered elsewhere |
| Installed-app backup/restore via native file dialogs | NOT RUN | OS dialogs cannot be driven by the CDP harness; covered by portability E2E in browser mode |
| macOS arm64/x64 and Linux installed-app verification | NOT RUN | no runners here; `desktop.yml` defines builds and a 30 MiB size check but no installed-app runtime checks; macOS signing/notarisation prerequisites are not configured in this environment |
| Fresh GitHub CI run | NOT RUN | owner/CI action |

Roadmap remains at external verification only. No new implementation phase was started. The original Phase 8 (offline AI) stays permanently removed unless separately approved by the product owner.
## UX Phase 1 Ã¢â‚¬â€ login, registration and recovery (completed)

- Shared `AuthShell` and `PasswordField` in `components/ui.tsx` give login, registration and recovery one warm Emotional Harmony surface, with password visibility toggle, Caps Lock notice, local strength meter, confirmation and accessible errors. All existing themes are inherited.
- Server registration now requires retyping the one-time recovery key before continuing; server recovery is a verified two-step flow (OPAQUE recovery login + key/DEK check, then new password + confirmation). It rewraps the same DEK from the recovery key, keeps the recovery wrapper and recovery OPAQUE record intact, then rotates the password OPAQUE record. If rotation is interrupted after the wrapper update, the UI tells the user the recovery key still works; this is covered by an interrupted-operation test.
- `rotateAuthRecord` is shared with Settings. `rewrapFromRecovery` is added to the crypto package and worker without new dependencies.
- Local mode adds an optional plaintext alias stored outside the vault under `memoirly-vault-aliases`; vault IDs and encrypted private data are unchanged, and the UI explicitly warns the alias is visible before unlock. Local recovery offers "Forgot password?" with verified key and new-password confirmation; regeneration requires the same retype proof as registration.
- Screenshots (local browser, Emotional Harmony): `apps/web/test-results/p1-local-create.png`, `p1-local-recovery-proof.png`, `p1-local-unlock-alias.png`, `p1-local-reset.png`. Server auth screenshots were not captured because the server stack needs PostgreSQL.

Verification: workspace typecheck and lint PASS; web unit 168/168 (new auth UI and interrupted-recovery tests), vault 93/93 (new recovery-password reset), crypto 15/15 (new recovery-to-password rewrap), local E2E 24/24 (new alias + recovery-password E2E). Server E2E and API tests remain BLOCKED by the missing isolated PostgreSQL test database documented above. No installer rebuild; size gate unchanged at 2,909,638 bytes from the previous verified build.
## UX Phase 2 Ã¢â‚¬â€ global navigation and application layout (completed)

- Shared `lib/navigation.ts` registry plus `components/AppShell.tsx` provide one top bar and sidebar for server web, local web and desktop. The server `Layout` and local `LocalApp` both render it; focus mode hides the chrome without unmounting the editor.
- Expanded/compact sidebar, active-page indicators with module tints, accessible tooltips, breadcrumbs, back/forward history, quick-create (existing journal/mood flows), account menu (Settings, Appearance, Lock, Log out, local vault switching/new vault) and responsive narrow-window layout are implemented. Module pinning, visibility and ordering are non-sensitive preferences persisted in `memoirly-nav-prefs` and editable from Appearance settings.
- Navigation history, open menus and quick-create state reset on `announceSecurityReset` (lock, logout, vault switch). Server lock replaces the history entry with `/login`; `ProtectedRoute` still prevents deep-link or back-navigation access to protected screens.
- Screenshots: `apps/web/test-results/p2-local-shell-wide.png` and `p2-local-shell-mobile.png`. Server-mode shell screenshots were not captured because server E2E needs PostgreSQL.

Verification: workspace typecheck and lint PASS; web unit 170/170 (new navigation preference tests); local E2E 25/25 (new `navigation-phase2.spec.ts` covering shell, history, quick-create, compact mode persistence, responsive layout and lock-isolation). No new dependency, schema change or installer rebuild. Server E2E/API tests remain BLOCKED by the missing isolated PostgreSQL test database documented earlier.
## UX Phase 3 Ã¢â‚¬â€ onboarding and private profile (completed)

- Optional six-step onboarding (`components/Onboarding.tsx`) with progress, Back/Continue/Skip/Finish, welcome, preferred name, optional local avatar (data URL under 150 KB), interests from the shared module registry, theme/module choices, privacy guidance and a first-entry/dashboard choice. It is shown as a dismissible card, never a mandatory modal.
- Encrypted, vault-scoped private profile: new `PROFILE_KIND` record and `Vault.saveProfile/readProfile`; local mode uses the vault directly, server mode reuses the encrypted journal-record path with a hidden `memoirly-private-profile` tag. `PrivateProfileSettings` edits name, avatar and interests from Settings and can revisit onboarding. The public pre-unlock alias remains separate and unchanged.
- Greeting and account menu use the preferred name only after unlock via an in-memory profile cache that clears on `announceSecurityReset`. Existing vaults without a profile are marked onboarding-complete automatically and are never forced through the flow.
- Screenshots: `apps/web/test-results/p3-onboarding-welcome.png`, `p3-onboarding-finish.png`. Server-mode screenshots were not captured because server E2E needs PostgreSQL.

Verification: workspace typecheck and lint PASS; web unit 173/173 (new profile-source/cache tests), vault 94/94 (encrypted profile persistence and cross-vault isolation), crypto 15/15, local E2E 26/26 (new `onboarding-phase3.spec.ts`: skip, revisit, completion, personalized greeting, lock persistence and fresh-vault isolation). No new dependency, installer rebuild or plaintext private profile storage. Server E2E/API tests remain BLOCKED by the missing isolated PostgreSQL test database documented earlier.
### Production-readiness remediation (verified)

- Private profile isolation: `PROFILE_TAG`, `isPrivateProfileRecord()` and `filterPrivateProfiles()` are the single identification rule in `lib/profile.ts`. Server `listEntries`, `queryEntries`, `searchEntries`, dashboard loading, portability exports and journal filtering all exclude the hidden profile record; `listAllEntries()` is reserved for internal profile access. Encrypted backup/restore is unchanged.
- Post-lock state: `loadScopedProfile()` guards every async boundary with the existing security generation. `LocalApp.loadProfile()` and the server `Layout` profile effect now use it/equivalent epoch guards so late reads cannot republish preferred name, onboarding or private profile state.
- Failed vault deletion: `deleteVaultSession()` invalidates and moves to the unlock screen before `wipe()`. A failed wipe leaves the vault locked and UI cleared; Rust BlobStore.clear deletes record-by-record, so the error message now says records may already have been removed and advises backup restore.
- Installer gate: both CI thresholds are now exactly 30,000,000 bytes. Current Windows installer (previous verified build) is 2,909,638 bytes; installer was not rebuilt.
- Responsive navigation: compact/expand is available at narrow widths; aria-labels remain on icon-only controls.
- In-flight crypto: bounded 2s wait plus generation guards prevent stale UI publication and cross-vault writes. JavaScript cannot guarantee cancellation or memory zeroization of already-running crypto operations; key material may remain in a closure until the operation settles. No data-corruption claim is made beyond the targeted tests.
- Dependency advisories: `pnpm audit` reports 1 low and 5 moderate advisories, all in build/dev tooling (esbuild via drizzle-kit; glob/minimatch via vite-plugin-pwa/workbox). `pnpm audit --audit-level=high` passes. No safe compatible update was justified without major tooling upgrades; advisories remain documented owner decisions.

Verification: workspace typecheck PASS; lint PASS (ignored YAML warning only); web unit 177/177 including new delayed-read, profile-isolation and failed-wipe regressions; local E2E 26/26 (responsive compact mode re-verified). Server E2E/API tests remain BLOCKED by the unavailable isolated PostgreSQL test database; production credentials were not used. No installer rebuild, deploy, tag or release.
### Remediation closure (verified at working tree before commit)

- Private profile isolation verified through the production `serverJournalSource` (list, search, query) and `DataPortabilityScreen`/dashboard consumers; `listAllEntries` is referenced only by `profile.ts`. Encrypted backup/restore path unchanged.
- Profile lifecycle: `PrivateProfileSettings` and `Onboarding` now re-check the security epoch after delayed reads/writes before publishing name or profile state; production-component tests cover both read-after-lock and save-after-lock.
- Vault deletion: production `LocalApp` flow verified with a failing `wipe()`; the UI moves to unlock before wiping and the error now accurately warns of possible partial deletion (Rust `BlobStore::clear` deletes records one by one).
- CI installer gate: exactly 30,000,000 bytes in both checks; no other workflow size thresholds exist.
- Responsive compact navigation: narrow-width compact/expand re-verified by E2E with saved preferences preserved.
- Verification: workspace typecheck PASS; lint PASS; targeted Vitest 14/14 across profile, deletion, server isolation and lifecycle suites; local E2E 26/26. Full workspace suites were previously green at this code state except for these targeted changes.
- Unresolved: server E2E/API (no isolated PostgreSQL), macOS/Linux installer and installed-app checks, fresh CI, and 6 dev-tooling advisories (1 low, 5 moderate; `pnpm audit --audit-level=high` passes). No installer rebuild, deploy, tag or release.
### External verification gate (partial, Windows)

- PostgreSQL prerequisite resolved locally: the existing dedicated local cluster at `127.0.0.1:5433` (`scripts/db.ps1`, PGDATA `C:\Users\Hp\memoirly-data\pgdata`) was started; the configured `memoirly` credentials worked. No production database or personal vault data was accessed. The separate Windows service on 5432 was left untouched.
- Server API suite: 71/71 PASS after `pnpm db:migrate`. Full workspace unit suites: web 182/182, vault 94/94, crypto 15/15; typecheck and lint PASS.
- Server E2E defects found and fixed: Phase 2 shell rendered navigation as buttons, breaking 50 server selectors expecting links; server Log out and Toggle navigation controls were no longer directly available; server registration now requires recovery-key retype, which old E2E helpers omitted; server recovery now sets a new password after key verification; server account menu did not use the private preferred name. All fixed in `AppShell.tsx`, `Layout.tsx` and the E2E helpers.
- Server E2E bounded diagnosis (`--timeout=30000 --retries=0`): tampered-backup case PASS; profile-isolation, diary auth/recovery, dashboard, journal, portability and conflict specs PASS (11 targeted tests passed after fixes). The original unbounded run was terminated after repeated 120 s timeouts caused by the stale registration helper; its partial result files were preserved.
- CI readiness: `ci.yml` supplies PostgreSQL 17, runs typecheck, migrate, unit tests, builds, local build, bundle check, high-severity audit and Docker build, but does **not** run Playwright E2E. `desktop.yml` builds Windows NSIS, Linux deb and macOS arm64/x64 DMGs with the exact 30,000,000-byte gate, but runs no installed-app smoke tests. `docker-smoke.yml` creates a throwaway CI-only `.env`.
- Still BLOCKED: remaining server E2E specs (attachments, backup-import full, capsules, collections, cross-platform, NLP, offline-conflict full, trackers, phase6b-visual) were not re-run within the bounded diagnosis window; macOS/Linux installed-app verification; fresh GitHub CI run; 6 dev/build dependency advisories (high audit gate passes). No installer rebuild, push, deploy, tag or release.
### UX Phase 3 / CI stabilization (verified)

CI failures from run #89 were reproduced cleanly and fixed:
- NLP integration waited only for the Entries heading, then queried Edit before decrypted rows rendered. `findAllByRole` now awaits the actual button; all sentiment/unsupported-language/non-diagnostic assertions are unchanged.
- Portability benchmark wrote into a non-existent `test-results` directory. Output path is now resolved with `node:path`, the parent directory is created with `mkdirSync(recursive)`, and the benchmark/correctness assertions are unchanged. No generated artifact is committed.
- Controlled-input warning came from `watch('password')` and `watch('next')` returning `undefined` on first render; both are normalized to `''`, so PasswordField is controlled throughout.

Newly verified Phase 3 additions: interrupted onboarding resumes at its saved encrypted step; avatar replacement/removal validates image type and size; private profile backup round-trip uses a stable record id and remains readable after import into a new vault; account menu personalization re-reads the profile cache after unlock.

Verification: workspace typecheck and lint PASS; targeted Vitest 27/27 affected web tests plus vault backup/profile 21/21; local E2E onboarding 1/1 including resume; earlier server E2E private-profile isolation PASS. Full workspace suite status recorded once the local Postgres service is available. Server API suite 71/71 passed earlier at this code line; API code unchanged since.
Full workspace run on final code: web 183/183, vault 94/94, crypto 15/15 passed. API initially hit a concurrency-only failure in `state-store.test.ts` under parallel package execution (`expected true to be false` in the 50-request Postgres rate-limit test); the same suite passed 71/71 in isolation. API Vitest is now single-worker for the disposable shared Postgres database and re-verified 71/71. GitHub CLI is not installed locally, so the remote run #89 status could not be queried directly; no CI success is claimed until the workflow completes after push.
### Phase 3 CI closure

CI run #90 failure `prunes expired trash with configurable retention` was reproduced and root-caused: `pruneTrash()` used a strict `deletedAt < cutoff` comparison, so a record deleted in the same millisecond as a zero-day prune was not considered expired. Smallest safe fix: inclusive `<=` cutoff (age >= retention is expired) plus optional injected `now` for deterministic tests; invalid `now` is rejected. No default retention or automatic deletion behaviour changed.

New deterministic vault regression coverage: zero-day same-millisecond removal, newer-than-cutoff retention, exact-cutoff and expired removal, non-deleted entries untouched, invalid retention/clock values rejected, and cross-vault isolation.

Verification: affected vault tests 12/12; full vault suite 99/99; workspace typecheck and lint PASS; full workspace suite once — web 183/183, vault 99/99, crypto 15/15, API 71/71. Local Postgres at 127.0.0.1:5433 used only for API tests; production credentials/data untouched. GitHub Actions status checked after push from the repository Actions page; no CI success is claimed for a run that did not complete.
### Server mobile navigation CI closure

CI run #91 server E2E failure at 390×844 was reproduced: the Toggle navigation control intentionally starts expanded (`aria-expanded="true"`), so one click hid the module row before the test queried the Dashboard link. Application behaviour was correct; the test assumed a closed drawer. Updated the test to assert expanded state, collapse, re-expand, then navigate through the actual accessible link, and to dismiss first-run onboarding before capturing the mobile Dashboard screenshot after entrance motion settles.

Verification: failing test 1/1 PASS; related local navigation/responsive tests 4/4 PASS; full server E2E 32/32 PASS; web typecheck and ESLint PASS. No application-code change, dependency change or installer rebuild.
### Phase 4B — Functional Undo/Redo Engine & Toolbar (IN PROGRESS — verification complete, not committed)

Implemented: bounded (30-entry) in-memory `ActionHistory` engine in `apps/web/src/lib/action-history.ts` with past/future stacks, redo invalidation, busy guard against overlapping operations, security-epoch generation guards, explicit toast state, and `useSyncExternalStore` hook. Lock/logout/switch/unmount clear all state via security reset subscription and explicit `clearActionHistory()` calls.

Wired reversible actions after successful durable writes: JournalScreen create/edit/trash/restore/revision-restore; TrackerHub edit; LocalApp local Diary edit. `JournalSource.moveToTrash` now returns the restore key for reliable undo in both server and local modes. `RecentlyDeletedScreen` (minimal) added so the Phase 4 'Recently Deleted' nav item no longer locks the vault.

AppShell top bar now has functional Undo/Redo icon buttons (disabled when unavailable/busy, accessible labels + tooltips) and normalized Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, Ctrl+Y shortcuts that respect native inputs, textareas and contenteditable (Tiptap). UndoToast is now driven by the shared engine with generic labels.

Verification: affected tests 18/18 plus related 33/33 passed; full web suite 201/201 passed; workspace typecheck EXIT 0; lint EXIT 0; local Playwright E2E 1/1 passed with screenshots (test-results/p4b-toolbar-desktop.png, p4b-toolbar-desktop-enabled.png, p4b-toolbar-desktop-undone.png, p4b-undo-toast-desktop.png, p4b-toolbar-mobile.png, p4b-toolbar-dark.png).

Not committed/pushed per instruction. Server Diary (outbox-based) undo and full unified Trash filters/bulk remain later-phase scope.
### Phase 4C — Unified Trash for Server & Local (IN PROGRESS — verification complete, not committed)

Expanded `RecentlyDeletedScreen` into a functional unified trash view for both modes. Added `UnifiedTrashItem` and `JournalSource.listUnifiedTrash()` implemented by both local and server sources, normalizing journal/diary entries, drafts, attachments, collections and time capsules with safe generic titles, deletion dates, sealed-capsule markers, and exclusion of private profiles and attachment chunks. Removed the `localOnly` navigation restriction and added the server `/trash` route and page.

UI: search, record-type filter, sort by deletion date/name, retention and expiry info, loading/empty/error states, individual Restore, and individual permanent deletion with explicit ConfirmDelete. Restore is integrated with the shared action history (undo returns to trash, redo restores again); permanent deletion never enters history and calls `invalidateHistoryFor()` to drop stale undo/redo entries targeting the purged id. Reuses the inclusive retention cutoff (display only; default 30 days unchanged).

Verification: targeted tests 13/13 passed (unified trash UI, local/server trash sources, navigation); full web suite 212/212 passed; workspace typecheck EXIT 0; lint EXIT 0; local Playwright E2E 1/1 passed with screenshots p4c-trash-empty-desktop.png, p4c-trash-desktop.png, p4c-delete-confirmation-desktop.png, p4c-trash-mobile.png, p4c-trash-dark.png. Server E2E pending disposable Postgres availability.

Not committed/pushed per instruction. Bulk operations, tracker soft-delete, revision history remain later-phase scope.
### Phase 4C verification closure

Confirmed defect fixed: server `moveToTrash` and `restoreFromTrash` used a stale in-memory version map (`versions.get(id) ?? 1`) that is empty in a fresh source instance such as the server Recently Deleted page. Both now read the current server version first and use it with If-Match, preserving conflict safety. This was reproduced by the server E2E (`ApiError: Entry changed since it was loaded`) and fixed without weakening assertions.

Two outdated local E2E locators (`getByRole('button', { name: 'Delete' })`) became ambiguous after the 'Recently Deleted' nav item was added; scoped them to the relevant row with exact matching. Assertions unchanged.

Final verification: full web suite 212/212; workspace typecheck EXIT 0; lint EXIT 0; server E2E 33/33; local E2E 28/28. Local Phase 4C E2E 1/1 and server Phase 4C E2E 1/1. Screenshots: p4c-trash-empty-desktop.png, p4c-trash-desktop.png, p4c-delete-confirmation-desktop.png, p4c-trash-mobile.png, p4c-trash-dark.png.