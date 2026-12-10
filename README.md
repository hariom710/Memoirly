<div align="center">

![header](https://capsule-render.vercel.app/api?type=waving&color=7A6BA8&height=200&section=header&text=Memoirly&fontSize=55&fontColor=ffffff&fontAlignY=38&desc=Your+memories.+Your+privacy.&descSize=15&descAlignY=58&descColor=EFEAF8)

**Your life. Your thoughts. Your privacy.**

A lightweight, privacy-first encrypted journal and life-management application for private reflection, meaningful memories and personal growth.

![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white&style=for-the-badge) ![React](https://img.shields.io/badge/React-19.3-61DAFB?logo=react&logoColor=white&style=for-the-badge) ![Fastify](https://img.shields.io/badge/Fastify-5.12-000000?logo=fastify&logoColor=white&style=for-the-badge) ![Tauri](https://img.shields.io/badge/Tauri-2.12.4-24C8DB?logo=tauri&logoColor=white&style=for-the-badge) ![Vitest](https://img.shields.io/badge/Vitest-330%2F330-729B1B?logo=vitest&logoColor=white&style=for-the-badge) ![Playwright](https://img.shields.io/badge/Playwright-50%2F50-2EAD33?logo=playwright&logoColor=white&style=for-the-badge) ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white&style=for-the-badge)

<p align="center">
  <a href="#introduction">Introduction</a> •
  <a href="#highlights">Highlights</a> •
  <a href="#products">Products</a> •
  <a href="#features">Features</a> •
  <a href="#local-intelligence">Local Intelligence</a> •
  <a href="#data-portability">Data Portability</a> •
  <a href="#security-and-privacy">Security</a> •
  <a href="#architecture">Architecture</a> •
  <a href="#installation">Installation</a> •
  <a href="#quick-start">Quick start</a> •
  <a href="#testing-and-verification">Testing</a> •
  <a href="#limitations">Limitations</a> •
  <a href="#project-status">Project status</a> •
  <a href="#documentation">Documentation</a>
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

## Highlights

| Feature | Description |
|---|---|
| Privacy-first | Client-side encryption and user-controlled data |
| Offline desktop | Core desktop functionality works without internet access |
| Lightweight | Latest Windows installer is approximately 2.76 MB |
| Advanced journaling | Rich-text entries, templates, revisions and organization |
| Life management | Eleven integrated life-tracking modules |
| Encrypted memories | Photos, documents, audio, collections and time capsules |
| Private analytics | Personal statistics calculated on the client |
| Local intelligence | Seven optional deterministic text-processing utilities |
| Personalization | Premium interface with customizable themes and writing preferences |
| Data portability | Encrypted backups and supported readable import/export formats |
| No surveillance | No telemetry or external text-analysis services |

Avoid claiming that the entire application uses only 2.76 MB of disk space or RAM. This measurement is the compressed Windows installer size.

---

## Products

| Product | Storage | Authentication | Verification status |
|---|---|---|---|
| Web application | PostgreSQL with encrypted private content | Username and password using OPAQUE; supported recovery flow | Local automated verification passed; production deployment pending |
| Windows x64 | Local encrypted vault | Password or recovery key | Installer built; installed-app acceptance pending |
| macOS ARM64 | Local encrypted vault | Password or recovery key | Supported build target; current platform verification pending |
| macOS x64 | Local encrypted vault | Password or recovery key | Supported build target; current platform verification pending |
| Linux amd64 | Local encrypted vault | Password or recovery key | Supported build target; current platform verification pending |

Desktop and web modes are independent. Desktop vaults do not automatically synchronize with the web application.

Multiple independent local vaults are supported, with separate encryption contexts and recovery credentials.

Native mobile applications are not included. The web interface supports responsive layouts for compatible mobile browsers.

| Windows desktop | `%APPDATA%\memoirly-desktop\vault` | Password or recovery key | Installer builds on CI; installed-app acceptance pending |
| macOS desktop (arm64) | `~/Library/Application Support/memoirly-desktop/vault` | Password or recovery key | arm64 installer builds on CI; real-Mac verification pending |
| macOS desktop (x64) | `~/Library/Application Support/memoirly-desktop/vault` | Password or recovery key | x64 installer builds on CI; real-Mac verification pending |
| Linux desktop (amd64) | `~/.local/share/memoirly-desktop/vault` | Password or recovery key | amd64 `.deb` builds on CI; real-Linux verification pending |

### Desktop installer targets

| Platform | Architecture | Format | Current verification |
|---|---|---|---|
| Windows | x64 | NSIS .exe | Fresh local build verified |
| macOS | ARM64 | .dmg | Current build and acceptance pending |
| macOS | x64 | .dmg | Current build and acceptance pending |
| Linux | amd64 | .deb | Current build and acceptance pending |

### Latest verified Windows artifact

| Property | Value |
|---|---|
| Installer size | 2,756,729 bytes |
| Decimal size | 2.76 MB |
| Binary size | 2.63 MiB |
| Maximum permitted size | 30,000,000 bytes |
| Preferred installer size | Under 10 MB |
| Installed-app acceptance | Pending |

SHA-256:

D2A309C89AB80199A1DC849E572C13B121535585E35B8E200D19EE9D653F81EF

Verify the checksum and artifact against the Phase 10 evidence.

All installers are currently unsigned. Windows SmartScreen and macOS Gatekeeper warnings may occur.

No public release has been published.

Historical macOS and Linux artifact sizes may be documented in READY_GATE.md, but must not be presented as fresh verified sizes.

---

## Features

### Advanced journaling

- Rich-text editing with Markdown support.
- Multiple journal entries, including multiple entries on the same date.
- Calendar-based navigation.
- Tags, categories, favourites and pinned entries.
- Built-in and custom journal templates.
- Autosave, encrypted drafts and revision history.
- Full-text search and supported structural filters.
- Focus mode and customizable writing preferences.
- Encrypted trash, restoration and permanent deletion.

Journal content is encrypted before persistence. Server mode stores encrypted content, while desktop mode keeps vault data on the local device.

### Privacy and vault management

- Multiple independent encrypted local vaults.
- Password-based unlocking and recovery-key unlocking.
- Password changes and recovery-key regeneration.
- Encrypted backup creation, verification and restoration.
- Configurable automatic backups and retention where supported.
- Configurable inactivity-based auto-lock.
- Best-effort clearing of sensitive clipboard content.
- Vault isolation and confirmed permanent deletion.
- Encrypted trash management and supported retention controls.

Vault passwords and recovery keys protect wrapped data encryption keys. Password changes normally rewrap the existing data encryption key using newly derived password-protection material, rather than replacing the data encryption key without re-encrypting records.

### Storage and backup limits

| Resource | Limit |
|---|---|
| Encrypted backup | 512 MiB |
| Individual backup record | 25 MiB |
| Backup record count | 20,000 |
| Individual attachment | 50 MiB |
| Attachment chunk | 1 MiB |
| Desktop installer | 30,000,000 bytes |

Verify every limit against current constants and native enforcement.

Do not describe backup or attachment processing as constant-memory streaming unless measured and implemented.

### Life tracking

| Module | Purpose |
|---|---|
| Mood tracker | Record moods and review emotional trends |
| Habit tracker | Track habits and consistency |
| Food tracker | Record meals and food-related information |
| Sleep tracker | Record sleep duration and quality |
| Goal tracker | Manage personal goals and progress |
| Gratitude journal | Preserve moments of gratitude |
| Dream journal | Record and organize dreams |
| Expense tracker | Record expenses and review currency-separated totals |
| Daily tasks | Organize and complete personal tasks |
| Life timeline | Record and review important life events |
| Achievements and milestones | Preserve accomplishments and milestones |

Tracker records are encrypted and scoped to the active account or vault.

Analytics are calculated locally from unlocked records.

Verify module-specific descriptions against actual tracker fields.

### Attachments and memories

| Feature | Description |
|---|---|
| Encrypted attachments | Store supported images, PDFs, documents and audio files |
| Attachment previews | Preview supported formats and download original files |
| Voice recording | Record audio where device permissions and supported hardware permit |
| On This Day | Rediscover entries from the same calendar date in previous years |
| Time Capsule | Preserve a journal entry for a future opening date |
| Collections | Organize related memories without unnecessarily duplicating original records |
| Memory Book | Generate a readable PDF from selected memories |
| Annual Wrapped | Review deterministic annual statistics and personal highlights |

Attachments are encrypted before storage and verified during supported reconstruction operations.

Time Capsule opening restrictions are application-level controls, not cryptographic time locks.

Memory Book PDFs and other readable exports are intentionally unencrypted.

Verify whether attachments can be attached directly to tracker records if supported only for journals and capsules.

### Dashboard and private analytics

- Personal dashboard with supported summary widgets.
- Journal activity and tracker statistics.
- Mood, habit, sleep, goal and expense trends where supported.
- Calendar heatmaps and activity summaries.
- Date-range filtering.
- Supported widget customization.
- Currency-separated expense totals.
- Local calculation of personal insights.

Analytics are calculated on the client from unlocked records. Private journal content is not transmitted to external analytics or intelligence services.

### Appearance and accessibility

Memoirly uses an original, premium Apple-inspired design with consistent typography, spacing, rounded surfaces and restrained visual effects.

| Setting | Available options |
|---|---|
| Themes | Light, Dark, System, Sepia, AMOLED |
| Accent colour | Customizable supported accent colours |
| Typography | Inter, System and Serif |
| Interface density | Comfortable and Compact |
| Writing preferences | Supported font size, line spacing and editor width controls |
| Calendar | Configurable supported week-start preference |
| Navigation | Keyboard shortcuts and focus mode |
| Accessibility | Reduced motion, reduced transparency, keyboard focus and responsive layouts |

Verify all options against appearance.ts and the actual settings UI.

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

## Lightweight local intelligence

Memoirly includes seven optional deterministic text-processing utilities that operate on unlocked content locally.

These utilities are not generative AI models and require no model downloads, external inference services or additional runtime installation.

| Utility | Function |
|---|---|
| SymSpell-style spelling | Suggests corrections using a compact English dictionary |
| VADER-style tone estimation | Provides a rough lexical estimate of emotional tone |
| TextRank summarization | Extracts representative sentences from existing text |
| RAKE tag suggestions | Suggests relevant keywords and phrases |
| BM25 relevance search | Relevance-ranked search over a vault-scoped in-memory index |
| TF-IDF related memories | Identifies entries with similar textual content |
| Language compatibility detection | Determines whether text is suitable for English-only tools. |


### Privacy controls


- Optional utilities are individually configurable.
- English-only utilities are disabled for unsupported or uncertain languages.
- Suggestions require explicit user action before modifying journal content.
- Summaries are transient unless explicitly saved as encrypted journal records.
- Search and similarity indexes remain scoped to the unlocked vault.
- Sensitive results are invalidated on lock, logout and vault switching.
- No journal text is sent to external intelligence services.


### Quality limitations


- The spelling dictionary is a small curated English word list, not a comprehensive language dictionary.

- Tone estimation is approximate and must not be treated as a diagnosis, psychological assessment or emotional profile.

- Related memories are based on lexical similarity, not human-level semantic understanding.

- Large vaults may experience increased search latency and memory consumption.

## Data portability

Memoirly supports encrypted backups and selected readable data formats to help users preserve, transfer and recover their information.

| Format | Import | Export | Notes |
|---|---|---|---|
| Encrypted Memoirly backup | Yes | Yes | Encrypted vault records and integrity verification |
| Markdown | Yes | Yes | Supported frontmatter and journal content |
| Plain text | Yes | Yes | Basic readable text |
| Readable JSON | Yes | Yes | Versioned Memoirly portability format |
| HTML | Yes | Yes | Sanitized supported HTML content |
| PDF | No | Yes | Readable document and Memory Book export |
| Day One | Yes | No | Supported JSON and archive structures |
| Obsidian | Yes | Yes | Supported Markdown and frontmatter |

Verify each row against:

- apps/web/src/lib/portability.ts
- DataPortabilityScreen.tsx
- Existing portability tests
- docs/DATA_PORTABILITY.md
- Actual archive-import implementation

**Privacy warning:** Readable exports, including Markdown, plain text, readable JSON, HTML and PDF, are intentionally unencrypted. Anyone who obtains these files may be able to access their contents. Encrypted backups are recommended for preserving sensitive data.

## Security and privacy


| Security control | Purpose |
|---|---|
| Argon2id | Password-based key derivation |
| HKDF-SHA-256 | Derivation of purpose-specific keys |
| AES-256-GCM | Authenticated encryption of private records |
| Wrapped encryption keys | Password and recovery-key protection |
| OPAQUE | Password-authenticated web login |
| Secure sessions | Protected session cookies and CSRF controls |
| Account isolation | Ownership checks and account-scoped offline operations |
| Vault isolation | Independent local vault encryption contexts |
| Backup integrity | Authenticated backup manifest and record verification |
| Atomic storage | Safer local writes using temporary files and atomic replacement |
| Restricted desktop permissions | Minimal Tauri capabilities |
| Local intelligence | On-device processing without external inference services |

### What remains visible

The web server requires operational metadata such as account identifiers, record identifiers, supported record kinds, dates, timestamps, versions and ciphertext sizes.

The operating system may expose file names, file counts, approximate sizes and modification times.

Verify the exact visible metadata against current schemas.

### Security boundaries

Memoirly cannot guarantee protection against:

- Compromised operating systems or browsers.
- Malicious browser extensions.
- Unauthorized access while a vault is unlocked.
- Offline password guessing against copied encrypted data.
- Complete rollback or deletion detection without trusted external state.
- Exposure through readable exports, clipboard history or operating-system mechanisms.
- Permanent loss of both password and recovery key.

---


## Architecture

Memoirly is organized as a TypeScript and Rust monorepo.

| Directory | Responsibility |
|---|---|
| apps/web | React interface for web and local desktop modes |
| apps/api | Fastify API, OPAQUE authentication and PostgreSQL persistence |
| apps/desktop | Tauri desktop shell and native encrypted-blob storage |
| packages/crypto | Cryptographic primitives and key management |
| packages/shared | Shared schemas and types |
| packages/vault | Encrypted vault and backup engine |
| scripts | Development and verification utilities |
| docs | Project documentation |
| .github/workflows | Automated verification and desktop builds |

### Web data flow

User input → Client-side encryption → Authenticated API → PostgreSQL encrypted records.

### Desktop data flow

User input → Client-side encryption → Tauri storage commands → Local encrypted vault.

Server and desktop modes are selected at build time, with automated bundle separation checks.

Desktop vaults operate independently of the web application and do not automatically synchronize.

Verify implementation-dependent details before publishing.

## Installation

Memoirly is currently in the release-candidate acceptance stage. Public installers and production web deployment have not yet been published.

When approved release assets become available, choose the installer matching your operating system and processor architecture.

- Windows: x64 NSIS installer.
- macOS: ARM64 for Apple Silicon or x64 for Intel.
- Linux: amd64 Debian package for supported Debian-based distributions.

Verify installer checksums before installation.

Current installers are unsigned and may trigger operating-system security warnings.

See docs/INSTALL.md for installation instructions, platform prerequisites and data-preservation guidance.

See docs/RELEASING.md for release procedures.

Do not create fake download buttons or links to nonexistent release assets.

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

## Testing and verification

| Test suite | Passing tests |
|---|---:|
| Crypto | 14 |
| Vault | 92 |
| API | 71 |
| Web | 153 |
| Total Vitest | 330 |
| Local Playwright E2E | 19 |
| Server Playwright E2E | 31 |
| Total Playwright | 50 |
| Rust | 4 |
| Total passing tests | 384 |

Additional verification:

| Check | Result |
|---|---|
| Workspace typecheck | Passed |
| Lint | Passed |
| Production build | Passed |
| Local build | Passed |
| Tauri frontend build | Passed |
| Bundle separation | Passed |
| Rust formatting | Passed |
| Rust Clippy | Passed |
| Windows installer build | Passed |
| Installer size limit | Passed |
| Installed desktop acceptance | Pending |
| Current macOS/Linux verification | Pending |
| Production deployment verification | Pending |

Use the Phase 10 report as evidence.

If newer verified results exist, use those and explain any discrepancy.

Correct all badge URLs, alt text, tables and repeated counts.

Do not add subtotal rows together again when calculating the grand total.

Keep existing verified test commands.

When approved release assets become available, choose the installer matching your operating system and processor architecture.

- Windows: x64 NSIS installer.
- macOS: ARM64 for Apple Silicon or x64 for Intel.
- Linux: amd64 Debian package for supported Debian-based distributions.

Verify installer checksums before installation.

Current installers are unsigned and may trigger operating-system security warnings.

See docs/INSTALL.md for installation instructions, platform prerequisites and data-preservation guidance.

See docs/RELEASING.md for release procedures.

Do not create fake download buttons or links to nonexistent release assets.

---

cp .env.example .env
pnpm --filter @memoirly/api gen:setup   # paste into OPAQUE_SERVER_SETUP; never print it
pnpm db:start                           # stable local Postgres (example: 127.0.0.1:5433)
pnpm db:migrate
pnpm dev                                # web :5173 (proxies /api) + API :3000
```

`pnpm check:local` reports DB/migrations/env/health/web status without printing secrets. Local Postgres data directory is defined by `PGDATA`; keep a backup of `.env` (especially `OPAQUE_SERVER_SETUP`) outside the repo.

**API/server tests** require an isolated PostgreSQL test instance; do not point at production databases.

### Local desktop build

```powershell
pnpm --filter @memoirly/web build:local
pnpm --filter @memoirly/web preview:local   # http://localhost:4174
pnpm --filter @memoirly/web e2e:local
```

**Build the Windows desktop installer**

```powershell
pnpm --filter @memoirly/web build:tauri
cd apps/desktop
pnpm tauri build --target x86_64-pc-windows-msvc --bundles nsis
```

Do not set `CARGO_TARGET_DIR` inside the repository. Use an external directory (for example a sibling `cargo-target` folder).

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

Use this intended structure, retaining only paths that actually exist:

| Document | Purpose |
|---|---|
| [Master plan](docs/MASTER_PLAN.md) | Product scope and architecture |
| [Feature expansion plan](docs/FEATURE_EXPANSION_PLAN.md) | Feature implementation status |
| [Journal and vault format](docs/JOURNAL_V2.md) | Record formats and vault behavior |
| [Security checklist](docs/SECURITY_CHECKLIST.md) | Security controls and limitations |
| [Backup and restore](docs/BACKUP_RESTORE.md) | Backup, recovery and verification |
| [Data portability](docs/DATA_PORTABILITY.md) | Import/export formats and limitations |
| [Installation](docs/INSTALL.md) | Platform installation guidance |
| [Release procedures](docs/RELEASING.md) | Release preparation and approval |
| [Readiness gate](docs/READY_GATE.md) | Verification and acceptance requirements |
| [Deployment guide](docs/DEPLOY_RAILWAY.md) | Web deployment prerequisites |
| [Project status](STATUS.md) | Current engineering status |
| [Final engineering report](phase10-report.md) | Phase 10 verification evidence |

Inspect the actual repository and verify every path.

Remove all obsolete references to:

- docs/VAULT_FORMAT.md
- docs/THREAT_MODEL_DESKTOP.md
- docs/PRIVACY_DESKTOP.md
- docs/USER_GUIDE_DESKTOP.md
- docs/LOCAL_MODE_CHECKLIST.md

If any of these files genuinely still exist and remain authoritative, retain only the necessary reference and explain why.

Do not create new documentation files merely to satisfy old links.

Use working relative Markdown links throughout the document.

Verify every local link and navigation anchor.

---

## License

No license file has been published yet — rights are reserved by the author. Open an issue if you want to use Memoirly under different terms.

---

## Acknowledgments

Built on the work of many open-source projects — no affiliation or endorsement is implied: OPAQUE, hash-wasm, Web Crypto, Fastify, Drizzle, PostgreSQL, React, Vite, TanStack, Zustand, Tailwind, Tauri, Vitest and Playwright.
