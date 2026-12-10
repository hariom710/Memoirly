<div align="center">

![header](https://capsule-render.vercel.app/api?type=waving&color=7A6BA8&height=200&section=header&text=Memoirly&fontSize=55&fontColor=ffffff&fontAlignY=38&desc=Your+memories.+Your+privacy.&descSize=15&descAlignY=58&descColor=EFEAF8)

> **A privacy-first diary: encrypted on your device, with a server-based web app and local-only desktop apps.**

![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white&style=for-the-badge) ![React](https://img.shields.io/badge/React-19.3-61DAFB?logo=react&logoColor=white&style=for-the-badge) ![Fastify](https://img.shields.io/badge/Fastify-5.12-000000?logo=fastify&logoColor=white&style=for-the-badge) ![Tauri](https://img.shields.io/badge/Tauri-2.12.4-24C8DB?logo=tauri&logoColor=white&style=for-the-badge) ![Vitest](https://img.shields.io/badge/Vitest-257%2F257-729B1B?logo=vitest&logoColor=white&style=for-the-badge) ![Playwright](https://img.shields.io/badge/Playwright-50%2F50-2EAD33?logo=playwright&logoColor=white&style=for-the-badge) ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white&style=for-the-badge)

<p align="center">
  <a href="#introduction">Introduction</a> •
  <a href="#products">Products</a> •
  <a href="#features">Features</a> •
  <a href="#architecture">Architecture</a> •
  <a href="#quick-start">Quick start</a> •
  <a href="#security-and-privacy">Security</a> •
  <a href="#testing-and-verification">Testing</a> •
  <a href="#limitations-and-known-issues">Limitations</a> •
  <a href="#project-documents">Documents</a>
</p>

</div>

---

## Introduction

Memoirly is a premium privacy-first encrypted personal journal and life-management application.

It provides two complementary environments:

- **Server-based web app:** A React SPA with a Fastify API, OPAQUE login and PostgreSQL storage. Text is encrypted on the client with keys derived from your password; the server stores only ciphertext and never receives your password. You control when and whether to deploy the web application.

- **Local desktop apps:** Native installers for Windows, macOS and Linux built with Tauri 2. Each runs entirely offline. The vault stays in one app-data folder on the host machine. No account, no sync, no server. All cryptographic operations remain in TypeScript; the Rust backend sees only opaque bytes.

Core principles:

- Private emotional expression without surveillance.
- Client-side encryption with password-derived keys; server never sees plaintext.
- Local-only desktop operation. Zero network requests after vault unlock.
- Optional lightweight deterministic text-processing features, entirely on-device.
- User-controlled data. You own the vault, recovery key and backup media.

No generative AI, external intelligence service, telemetry, model download or automatic journal modification occurs. Emotional tone estimation is a rough lexical estimate from word choices only and is not a diagnosis, judgement or emotional profile.

A compromised device, browser or operating system can expose data once vault unlock is complete. Memoirly does not claim absolute protection against such scenarios.

---

## Products

Memoirly provides the following supported build targets and desktop platforms.

| Product | Data location | Login | Status |
|---|---|---|---|
| Web app | PostgreSQL, ciphertext only | Username + password (OPAQUE) | Verified locally; deployable by the owner |
| Windows desktop | `%APPDATA%\memoirly-desktop\vault` | Password or recovery key | Installer builds on CI; installed-app acceptance pending |
| macOS desktop (arm64) | `~/Library/Application Support/memoirly-desktop/vault` | Password or recovery key | arm64 installer builds on CI; real-Mac verification pending |
| macOS desktop (x64) | `~/Library/Application Support/memoirly-desktop/vault` | Password or recovery key | x64 installer builds on CI; real-Mac verification pending |
| Linux desktop (amd64) | `~/.local/share/memoirly-desktop/vault` | Password or recovery key | amd64 `.deb` builds on CI; real-Linux verification pending |

### Desktop installer assets

The four intended desktop installer targets are:

| File | Platform | Size | Status |
|---|---|---|---|
| `Memoirly-Setup-1.0.0-windows-x64.exe` | 64-bit Windows | 2.63 MB (2.63 MiB) | Author to test locally |
| `memoirly-1.0.0-amd64.deb` | 64-bit Debian/Ubuntu | 4.23 MB | NOT tested yet |
| `Memoirly-1.0.0-macos-arm64.dmg` | Apple Silicon Macs | 3.08 MB | NOT tested yet |
| `Memoirly-1.0.0-macos-x64.dmg` | Intel Macs | 3.16 MB | NOT tested yet |

All installers are unsigned. SmartScreen (Windows) and Gatekeeper (macOS) warnings are expected; see [docs/RELEASING.md](docs/RELEASING.md) for the manual release approval workflow.

The hard maximum installer size is 30,000,000 bytes per supported desktop installer. The preferred target is under 10 MB.

GitHub adds its own source archives automatically; those are not app installers.

**Which Mac file?** Apple menu → **About This Mac**. If it says **Chip: Apple M1/M2/M3/M4** or later, download `-macos-arm64.dmg`. If it says **Processor: Intel**, download `-macos-x64.dmg`.

Desktop builds are proven by GitHub Actions on commit `3bb0c5a` (all four jobs green, user-confirmed). Building an installer is not the same as the installed app working — that still needs your Diagnostics output.

---

## Features

### Advanced journaling

- Rich-text editing with Markdown support; multiple entries per vault; calendar integration with written-day marks; tags and categories; favourites and pins; templates and drafts; autosave with 0.8 s revision capture; full-text search with filters (date, tag, category, module, content); focus mode that dims non-relevant content; encrypted trash that purges after configurable retention.
- All content is end-to-end encrypted. The web server stores only ciphertext; the desktop apps keep data local.

### Privacy and vault management

- **Multiple independent encrypted vaults.** Each vault has its own password, recovery key and encryption context. Vault creation shows the recovery key once; re-entry proof confirms safe storage.
- **Password changes** regenerate the DEK (data encryption key) without re-encrypting existing records. **Recovery-key regeneration** is also supported.
- **Encrypted backups** can be exported with preview, size verification and tamper detection. Backups retain configurable retention (7/30/90/365 days). **Backup verification** checks integrity before import. **Permanent deletion** requires typed confirmation (`DELETE`) and the current vault password.
- **Auto-lock** after a configurable inactivity timeout (default 15 min) clears the in-memory session. Clipboard-sensitive data is cleared on lock.
- **Biometric and hardware-key support** is deferred; current unlock is password or recovery key only.

### Life tracking — all eleven modules

1. **Mood tracker** — log and visualize mood over time.
2. **Habit tracker** — build and track daily/weekly habits.
3. **Food tracker** — log meals with date and category.
4. **Sleep tracker** — record sleep duration and quality.
5. **Goal tracker** — set, track and achieve personal goals.
6. **Gratitude journal** — daily gratitude entries.
7. **Dream journal** — record and classify dreams.
8. **Expense tracker** — log expenses with amount, category and date; filter by range; respect currency separation.
9. **Daily tasks** — create and complete daily task lists.
10. **Life timeline** — chronological view of entries across all modules.
11. **Achievements and milestones** — mark and celebrate reached milestones.

Each module stores encrypted records scoped to the active vault.

### Attachments and memories

- **Encrypted photos, PDFs, documents and audio recordings** attached to journal entries or tracker records.
- **Previews** are generated for supported formats; attachments can be managed (list, delete, export).
- **On This Day** surface entries from the same calendar date in previous years.
- **Time Capsule** — seal an entry for a future date; opening is an application-level control, not a cryptographic time lock.
- **Collections** — group related entries across modules.
- **Memory Book** — PDF export of selected entries with cover page.
- **Annual Wrapped** — deterministic year-end summary of all activity; source data is the local tracker records.

Time Capsule opening restrictions are application-level UI controls, not cryptographic time locks.

### Dashboard and private analytics

- Dashboard widgets show entry counts, module values, streaks and date-filtered statistics.
- Customizable date ranges and module-specific filters.
- Statistics remain local; no server-side aggregation unless explicitly enabled.

### Appearance and accessibility

- **Themes:** light, dark, system, sepia, AMOLED variants.
- **Accent colours:** customizable accent; shared design tokens per the UI/UX Design Standard.
- **Fonts:** system font stack; scaling options.
- **Density:** compact, comfortable, spacious modes.
- **Writing preferences:** keyboard shortcuts, focus mode, reduced-motion and reduced-transparency support.
- **Responsive layouts** adapt from desktop (1440px) to mobile portrait widths.

### Lightweight local intelligence

Seven deterministic, client-side utilities are approved. Every feature is off by default and runs only after you unlock your vault, entirely on your device — no network, no model download, no telemetry.

| Feature | What it does | Privacy boundary |
|---|---|---|
| **Spelling suggestions** | Finds misspelled words across the whole entry with ranked suggestions; accept, ignore or dismiss. | Dictionary is a curated common-English word list (original arrangement, no third-party licence). Accepting never changes content automatically; no model download. |
| **Emotional tone estimation** | Rough lexical estimate from word choices only. | English only; uncertain/unsupported languages return `unknown` and no analysis. Not a diagnosis, judgement or emotional profile; never stored or sent. |
| **Extractive summaries** | On-demand summary; copy or explicitly save as a new encrypted journal entry. | The original entry is never changed; results are transient. Explicitly saving creates a new encrypted record. |
| **RAKE tag suggestions** | Suggests tags from entry text, excluding existing/duplicate tags; added only when you click. | Manually entered tags are preserved; no automatic metadata changes. |
| **BM25 relevance search** | Relevance-ranked search over a vault-scoped in-memory index. | Index exists only while unlocked; cleared on lock/logout/vault switch. |
| **TF-IDF related memories** | Similar entries by text overlap; excludes current, deleted and unopened capsule records. | All similarity results stay in memory. |
| **Language compatibility detection** | Detects whether text is safe for English-only tools. | Returns `unknown` when uncertain; does not claim Hindi/Marathi differentiation from Devanagari alone. |

No generative AI, cloud intelligence, external requests for text analysis, model downloads or automatic journal modification. Emotional tone estimation must not be presented as diagnosis, psychological assessment or emotional profiling.

Dictionary coverage is a curated common-English list only; other languages are unsupported.

Import/export format matrix (actual directions and support):

| Format | Export | Import | Notes |
|---|---|---|---|
| **Encrypted backup** | ✅ (own vault password or recovery key) | ✅ (preview + resolve conflicts) | Size-verified; newer entries skipped |
| **Markdown** | ✅ (plaintext, unencrypted) | ❌ | Readable export; no attachment conversion |
| **Plain text** | ✅ | ❌ | Same as Markdown without formatting |
| **JSON** | ✅ (ciphertext + wrapped keys) | ✅ (with password/recovery key) | Structural metadata only; no plaintext diary |
| **HTML** | ✅ | ❌ | Formatted readable export; warned unencrypted |
| **PDF** | ✅ (Memory Book layout) | ❌ | Layout-stable; no attachment reflow |
| **Day One** | ❌ | ❌ | No native importer; manual entry required |
| **Obsidian** | ❌ | ❌ | No importer; external conversion tools only |

✅ = supported; ❌ = not supported.

**Warning:** Readable exports (Markdown, plain text, HTML) are intentionally unencrypted. Anyone with the file can read your diary entries. Use only with discretion.

### Native API clients (server feature, retained)

The API still supports `clientType: "native"` bearer sessions, refresh rotation and revocation for non-browser clients. This is server functionality, kept intact; no native mobile client ships from this repository.

---

## Architecture

Memoirly is organized as a monorepo with distinct packages for each concern:

| Package | Purpose |
|---|---|
| `apps/web` | React SPA: server entry (OPAQUE + API) and desktop entry (local vault) |
| `apps/api` | Fastify API, OPAQUE server, PostgreSQL state store, migrations |
| `apps/desktop` | Tauri 2 shell, Rust blob store, capabilities, placeholder icons |
| `packages/crypto` | Argon2id password derivation, HKDF key derivation, AES-256-GCM encryption, recovery keys |
| `packages/shared` | Shared Zod schemas |
| `packages/vault` | Framework-free vault, stores, backup, contract tests |

**Build-time separation:** The server bundle (`apps/web` in server mode) contains no vault/Tauri/desktop code. The desktop bundle (`apps/desktop`) contains no OPAQUE/API/sync/conflict code. CI enforces bundle separation via `apps/web/scripts/check-bundles.mjs`.

**Cryptography:** Argon2id key derivation with browser-validated parameters; HKDF for key derivation; AES-256-GCM encryption with fresh IVs and AAD binding. Data encryption keys (DEKs) are wrapped by password-derived key encryption keys (KEKs) and by recovery keys. Recovery keys are shown once at vault creation.

**OPAQUE authentication:** Used for web login only; password never reaches the server. Session fingerprints are stored in PostgreSQL with a local-file fallback; production refuses a changed setup unless `ALLOW_OPAQUE_SETUP_CHANGE=1` is deliberate.

**Account-scoped outbox:** Offline writes are scoped by owner + date, preventing cross-account contamination. Conflict resolution offers Keep mine / Use server version / Keep both.

**Date-derived identifiers (legacy):** Earlier versions used date-derived record IDs. Current formats use vault-internal IDs; legacy date-derived IDs are preserved for backward compatibility but not generated anew.

**Visible metadata:** Web server metadata (which dates have entries, sizes, timestamps) remains visible by design. Desktop disk metadata (record count, approximate sizes, file modification times) is likewise visible.

**Backup integrity:** Backup files are versioned JSON with still-encrypted records and a sealed AES-GCM integrity manifest. Restoration checks integrity before import. Deleted records are undetectable without a global manifest (documented in `docs/VAULT_FORMAT.md`).

**Data flow, web:** register → OPAQUE records + wrapped DEK → server stores ciphertext → login → unlock → write with `If-Match` → offline outbox → reconnect conflict resolution.

**Data flow, desktop:** create vault → local header + encrypted records in one app-data folder → autosave → export encrypted backup to move or recover data. No server.

---

## Quick start

```powershell
pnpm install
cp .env.example .env
pnpm --filter @memoirly/api gen:setup   # paste into OPAQUE_SERVER_SETUP; never print it
pnpm db:start                           # stable local Postgres (example: 127.0.0.1:5433)
pnpm db:migrate
pnpm dev                                # web :5173 (proxies /api) + API :3000
```

`pnpm check:local` reports DB/migrations/env/health/web status without printing secrets. Local Postgres data directory is defined by `PGDATA`; keep a backup of `.env` (especially `OPAQUE_SERVER_SETUP`) outside the repo.

**API/server tests** require an isolated PostgreSQL test instance; do not point at production databases.

**Local desktop build:**

```powershell
pnpm --filter @memoirly/web build:local
pnpm --filter @memoirly/web preview:local   # http://localhost:4174
pnpm --filter @memoirly/web e2e:local
```

**Desktop installer (Rust compiles on CI only):**

```powershell
pnpm --filter @memoirly/web build:tauri
cd apps/desktop
pnpm tauri build --target x86_64-pc-windows-msvc --bundles nsis
```

Do not set `CARGO_TARGET_DIR` inside the repository. Use an external directory (for example a sibling `cargo-target` folder).

---

## Security and privacy

- **OPAQUE** for web login; password never reaches the server.
- **AES-256-GCM** with fresh IVs and AAD binding; tampering fails authentication.
- **Rate limiting:** 10 auth requests per minute plus per-(username,IP) exponential backoff (1 s → 15 min cap). A separate per-account delay never hard-locks the owner; a flood from one attacker IP cannot block login from another IP.
- **CSRF** on cookie sessions; bearer sessions skip CSRF when no cookie is present.
- **Proxy trust:** `TRUST_PROXY_HOPS` defaults to `0`; forwarded headers are ignored unless explicitly configured. Enable only when the API is behind a reverse proxy.
- **OPAQUE setup fingerprint** stored in PostgreSQL with a local-file fallback. Production refuses a changed setup unless `ALLOW_OPAQUE_SETUP_CHANGE=1` is deliberate — one restart records the new fingerprint, then subsequent starts are clean.
- **Headers:** strict CSP, HSTS in production, nosniff, no-referrer, frame-ancestors 'none'.
- **Logs:** Pino redacts bodies, cookies, authorization, tokens, passwords and wrapped keys.
- **Desktop:** all crypto stays in TypeScript; Rust sees only opaque bytes; no general filesystem, shell, HTTP or opener access.
- **Honest limits:** offline guessing against a copied vault is limited only by Argon2id parameters. Deleted records are not detectable without a global manifest (see `docs/VAULT_FORMAT.md`). Losing both password and recovery key means permanent data loss. Unsigned installers trigger OS warnings (SmartScreen on Windows, Gatekeeper on macOS).

No generative AI, external intelligence service, telemetry or model download is used at any point.

---

## Testing and verification

| Category | Tests | Status |
|---|---|---|
| **Vitest** | crypto 14 / API 71 / web 153 / vault 19 | PASS (257 total) |
| **Playwright** | local E2E 19 / server E2E 31 | PASS (50 total) |
| **Rust** | `cargo fmt --check`, `cargo clippy -D warnings`, `cargo test` | PASS (4 tests) |
| **Typecheck, lint, build** | all packages | PASS |

Run locally:

```powershell
pnpm typecheck && pnpm lint && pnpm test && pnpm build
pnpm --filter @memoirly/web e2e
pnpm --filter @memoirly/web e2e:local
pnpm check:local
```

Verification status is always separated in `docs/READY_GATE.md`: verified by real runs, waiting for your manual check, and not tested anywhere.

---

## Limitations and known issues

- **Installed desktop apps are untested** — CI built four installers; no Diagnostics output from a real Windows/macOS/Linux install has been pasted.
- **Mobile is gone** — no native client, EAS build or store submission remains in the repository or CI.
- **No deployment** — the web app and any production deployment are not performed by this repository.
- **Docker not built locally** — Docker is absent on this development laptop; Dockerfile/compose remain for CI smoke tests only.
- **Redis state store** exists but was not exercised locally (no Redis server); PostgreSQL is the production default.
- **Deleted records are undetectable** without a global manifest; documented in `docs/VAULT_FORMAT.md`.
- **Web metadata remains visible** (dates, sizes, timestamps) by design; desktop disk metadata likewise.
- **Unsigned installers** — expected SmartScreen (Windows) / Gatekeeper (macOS) warnings; no code-signing certificate was purchased.
- **NLP quality and large-collection performance** — seven deterministic client-side utilities operate in-memory only; search performance degrades at very large vault sizes (10k+ entries); no long-running tasks have been moved to workers.
- **Argon2id browser median** measurements apply to this laptop only; no device results for desktop or webviews yet.

---

## Project status

- All ten engineering phases are reported complete.
- Owner acceptance pending (installed Windows app verification, macOS/Linux tester results).
- Windows installer built and size-verified (2.63 MiB).
- Installed-app acceptance pending unless actual evidence exists.
- Current macOS arm64/x64 and Linux amd64 verification pending unless proven.
- Production deployment has not been performed.
- Public release is not authorized.
- Hardware keys and biometrics are deferred to future work.
- Lightweight NLP quality and large-collection performance limitations are documented.

## Documentation

- All ten development phases documented in `docs/FEATURE_EXPANSION_PLAN.md`.
- Release workflow and gate procedures in `docs/RELEASING.md` and `docs/READY_GATE.md`.
- No public release tags or published assets have been created.

---

## Project documents

| File | Responsibility |
|---|---|
| [docs/MASTER_PLAN.md](docs/MASTER_PLAN.md) | Four-product plan, what is built and what is unverified |
| [docs/VAULT_FORMAT.md](docs/VAULT_FORMAT.md) | Local vault format, benchmark, honest limitations |
| [docs/THREAT_MODEL_DESKTOP.md](docs/THREAT_MODEL_DESKTOP.md) | Desktop threat model |
| [docs/PRIVACY_DESKTOP.md](docs/PRIVACY_DESKTOP.md) | No-server/no-analytics privacy statement |
| [docs/USER_GUIDE_DESKTOP.md](docs/USER_GUIDE_DESKTOP.md) | First run, recovery key, backups, moving computers |
| [docs/LOCAL_MODE_CHECKLIST.md](docs/LOCAL_MODE_CHECKLIST.md) | Manual local-mode checks |
| [docs/INSTALL.md](docs/INSTALL.md) | Install Windows/macOS/Linux, verify SHA-256, keep data on uninstall |
| [docs/RELEASING.md](docs/RELEASING.md) | Manual draft-release steps |
| [docs/READY_GATE.md](docs/READY_GATE.md) | PASS / FAIL / NOT TESTED release gate |
| [docs/SECURITY_CHECKLIST.md](docs/SECURITY_CHECKLIST.md) | Security controls and evidence |
| [docs/BACKUP_RESTORE.md](docs/BACKUP_RESTORE.md) | Backup/restore drill and local backup script |
| [.env.example](.env.example) | Required environment variables and stability warnings |
| [apps/api/drizzle](apps/api/drizzle) | Generated SQL migrations |
| [apps/desktop/src-tauri](apps/desktop/src-tauri) | Tauri config, capabilities, Rust blob store |

---

## License

No license file has been published yet — rights are reserved by the author. Open an issue if you want to use Memoirly under different terms.

---

## Acknowledgments

Built on the work of many open-source projects — no affiliation or endorsement is implied: OPAQUE, hash-wasm, Web Crypto, Fastify, Drizzle, PostgreSQL, React, Vite, TanStack, Zustand, Tailwind, Tauri, Vitest and Playwright.
