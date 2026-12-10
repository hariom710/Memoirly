<div align="center">

![header](https://capsule-render.vercel.app/api?type=waving&color=7A6BA8&height=200&section=header&text=Memoirly&fontSize=55&fontColor=ffffff&fontAlignY=38&desc=Your+memories.+Your+privacy.&descSize=15&descAlignY=58&descColor=EFEAF8)

> **A privacy-first diary: encrypted on your device, with a server-based web app and local-only desktop apps.**

![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white&style=for-the-badge) ![React](https://img.shields.io/badge/React-19.3-61DAFB?logo=react&logoColor=white&style=for-the-badge) ![Fastify](https://img.shields.io/badge/Fastify-5.12-000000?logo=fastify&logoColor=white&style=for-the-badge) ![Tauri](https://img.shields.io/badge/Tauri-2.12.4-24C8DB?logo=tauri&logoColor=white&style=for-the-badge) ![Vitest](https://img.shields.io/badge/Vitest-104%2F104-729B1B?logo=vitest&logoColor=white&style=for-the-badge) ![Playwright](https://img.shields.io/badge/Playwright-17%2F17-2EAD33?logo=playwright&logoColor=white&style=for-the-badge) ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white&style=for-the-badge)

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

**Memoirly** is a zero-knowledge encrypted diary. Text is encrypted on your device with keys derived from your password; the web server stores only ciphertext and never receives your password. The desktop apps skip the server entirely and keep the encrypted vault in one fixed folder on your computer.

- **Web:** React SPA + Fastify API, OPAQUE login, PostgreSQL, deployed later by the owner only.
- **Desktop:** Windows, macOS and Linux installers built with Tauri 2. Local-only, password-only, no account, no sync.
- **Shared:** `packages/crypto` (Argon2id, HKDF-SHA-256, AES-256-GCM, recovery keys) and `packages/vault` (framework-free local vault).
- **Parked:** nothing. Mobile native apps have been permanently removed; only web and three desktop installers remain.

**What it is not:** no cloud note editor, no AI, no sync to third parties, no native mobile app, no app stores, no code signing. Web metadata (which dates have entries, sizes, timestamps) remains visible by design; local desktop disk metadata (record count, approximate sizes, file modification times) is likewise visible.

---

## Products

| Product | Where data lives | Login | Status |
|---|---|---|---|
| Web app | PostgreSQL, ciphertext only | Username + password (OPAQUE) | Verified locally; deploy later by you |
| Windows desktop | `%APPDATA%\memoirly-desktop\vault` | Password only | Installer builds on CI; **installed app not yet tested by you** |
| macOS desktop | `~/Library/Application Support/memoirly-desktop/vault` | Password only | arm64 + x64 installers build on CI; **untested on real Macs** |
| Linux desktop | `~/.local/share/memoirly-desktop/vault` | Password only | amd64 `.deb` builds on CI; **untested on real Linux** |

### Release assets (exactly five)

| File | Who it is for | CI size | Tested? |
|---|---|---|---|
| `Memoirly-Setup-1.0.0-windows-x64.exe` | 64-bit Windows | 2.2 MB | Author to test locally |
| `memoirly_1.0.0_amd64.deb` | 64-bit Debian/Ubuntu | 4.23 MB | NOT tested yet |
| `Memoirly-1.0.0-macos-arm64.dmg` | Apple Silicon Macs | 3.08 MB | NOT tested yet |
| `Memoirly-1.0.0-macos-x64.dmg` | Intel Macs | 3.16 MB | NOT tested yet |

GitHub shows a SHA-256 digest next to each asset and adds its own source archives. Installers are **unsigned** — SmartScreen and Gatekeeper warnings are expected and explained in [docs/INSTALL.md](docs/INSTALL.md). There is no auto-publish: a `v*` tag creates a draft pre-release, and you publish by hand after checking the five assets.

**Which Mac file?** Apple menu → **About This Mac**. If it says **Chip: Apple M1/M2/M3/M4** or similar, use `-macos-arm64.dmg`; if it says **Processor: Intel**, use `-macos-x64.dmg`.

Desktop builds are proven by GitHub Actions run #4 on commit `954984e` (all four jobs green, user-confirmed). Building an installer is not the same as the installed app working — that still needs your Diagnostics output.

---

## Features

### Web (server mode)

- OPAQUE login, recovery-key login, change password, native bearer API sessions (server feature), HttpOnly cookies + CSRF.
- Calendar, diary + food autosave (0.8 s), lavender written-day marks.
- Ciphertext-only IndexedDB outbox; reconnect flushes with `If-Match` conflicts. A conflict shows both versions with **Keep mine / Use server version / Keep both**; reconnect refetch never wipes a dirty draft.
- Encrypted backup export/import with preview and newer-entry protection; readable export is an explicit warned option.
- In-memory session, 15-minute auto-lock, PWA service worker (server build only), strict CSP.

### Local vault (`packages/vault`)

- Versioned header with Argon2id parameters read and validated at unlock; random vault id; DEK wrapped by password-derived KEK and by recovery key.
- Record IDs are keyed HKDF derivations of the date (no visible dates); each record is `version | IV | AES-GCM ciphertext+tag` with AAD binding vault id, record id and format version.
- 3,650-record benchmark: 900 ms to write, 316 ms to decrypt all, so no index blob — decrypt-on-unlock.
- One shared `VaultStore` contract suite runs against the memory store, IndexedDB dev store and Tauri store.
- Fixed byte vectors let another implementation verify compatibility byte for byte.
- Backup file is versioned JSON with still-encrypted records and a sealed AES-GCM integrity manifest.

### Local desktop mode (`apps/web` + `apps/desktop`)

- Build-time modes: `server` (default) and `desktop`; bundle separation enforced in CI.
- Create vault → recovery key shown once with re-entry proof → unlock → calendar/editor → Settings → Diagnostics (long-press version text).
- Settings: change password, regenerate recovery key, encrypted/ readable export, import with preview, auto-lock timeout, delete vault with typed confirmation, GitHub releases link.
- No network requests in local mode; no service worker; no OPAQUE/API/sync code in the desktop bundle.
- Tauri 2 shell: Rust stores opaque bytes only; commands for read/write/delete/list/batch/clear and backup save/open; atomic temp→fsync→rename writes; user-only permissions; single-instance plugin; minimal capability; updater disabled.

### Optional lightweight writing assist (both modes)

Seven local, deterministic NLP utilities are wired into the shared journal UI. **Every feature is off by default** and runs only after you unlock your vault, entirely on your device:

| Feature | What it does | Privacy boundary |
|---|---|---|
| SymSpell spelling | Finds misspelled words across the whole entry with ranked suggestions; accept, ignore or dismiss. | Dictionary is a curated common-English word list (original arrangement, no third-party licence). Accepting never changes content automatically; no model download. |
| VADER tone | Optional rough tone estimate from word choice only. | English only; uncertain/unsupported languages return `unknown` and no analysis. Not a diagnosis, judgement or profile; never stored or sent. |
| TextRank summary | On-demand extractive summary; copy or explicitly save as a new encrypted entry. | The original entry is never changed; results are transient. |
| RAKE tags | Suggests tags from entry text, excluding existing/duplicate tags; added only when you click. | Manually entered tags are preserved; no automatic metadata changes. |
| BM25 search | Relevance ranking over a vault-scoped in-memory index. | Index exists only while unlocked; cleared on lock/logout/vault switch. |
| TF-IDF related memories | Similar entries by text overlap; excludes current, deleted and unopened capsule records. | All similarity results stay in memory. |
| Language check | Detects whether text is safe for English-only tools. | Returns `unknown` when uncertain; does not claim Hindi/Marathi differentiation from Devanagari alone. |

No generative AI, external intelligence service, telemetry, model download or plaintext persistence. Derived data is never saved unless you explicitly save it through the encrypted journal source. See [docs/SECURITY_CHECKLIST.md](docs/SECURITY_CHECKLIST.md).

### Native API clients (server feature, retained)

The API still supports `clientType: "native"` bearer sessions, refresh rotation and revocation for non-browser clients. This is server functionality, kept intact; no native mobile client ships from this repository.

---

## Architecture

```text
apps/web      React SPA: server entry (OPAQUE + API) | desktop entry (local vault)
apps/api      Fastify API, OPAQUE server, Postgres state store, migrations
apps/desktop  Tauri 2 shell, Rust blob store, capabilities, placeholder icons
packages/crypto  CryptoProvider: Argon2id, HKDF, AES-GCM, recovery keys
packages/shared  Shared zod schemas
packages/vault   Framework-free vault, stores, backup, contract tests
docs/         Plans, threat model, install/release guides, gate docs
```

Mode is selected at build time, not with a runtime branch. The server bundle contains no vault/Tauri/desktop code; the desktop bundle contains no OPAQUE/API/sync/conflict code. `apps/web/scripts/check-bundles.mjs` enforces this and runs in CI.

**Data flow, web:** register → OPAQUE records + wrapped DEK → server stores ciphertext → login → unlock → write with `If-Match` → offline outbox → reconnect conflict resolution.

**Data flow, desktop:** create vault → local header + encrypted records in one app-data folder → autosave → export encrypted backup to move or recover data. No server.

---

## Quick start

```powershell
pnpm install
cp .env.example .env
pnpm --filter @memoirly/api gen:setup   # paste into OPAQUE_SERVER_SETUP; never print it
pnpm db:start                           # stable local Postgres on :5433
pnpm db:migrate
pnpm dev                                # web :5173 (proxies /api) + API :3000
```

`pnpm check:local` reports DB/migrations/env/health/web status without printing secrets. Local Postgres data is in `C:\Users\Hp\memoirly-data\pgdata`; keep a backup of `.env` (especially `OPAQUE_SERVER_SETUP`) outside the repo.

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

Keep `CARGO_TARGET_DIR` on `D:` (for example `D:\cargo-target\memoirly`) so Rust output never grows inside the repo.

---

## Security and privacy

- **OPAQUE** for web login; password never reaches the server.
- **AES-256-GCM** with fresh IVs and AAD binding; tampering fails authentication.
- **Rate limiting:** 10 auth requests/minute plus per-(username,IP) exponential backoff (1 s → 15 min cap). A separate per-account delay never hard-locks the owner; a flood from one attacker cannot block login from another IP.
- **CSRF** on cookie sessions; bearer skips CSRF only when no cookie is present.
- **Proxy trust:** `TRUST_PROXY_HOPS` defaults to `0`; forwarded headers are ignored unless explicitly configured.
- **OPAQUE setup fingerprint** stored in Postgres with a local-file fallback; production refuses a changed setup unless `ALLOW_OPAQUE_SETUP_CHANGE=1` is deliberate.
- **Headers:** strict CSP, HSTS in production, nosniff, no-referrer, frame-ancestors 'none'.
- **Logs:** Pino redacts bodies, cookies, authorization, tokens, passwords and wrapped keys.
- **Desktop:** all crypto stays in TypeScript; Rust sees only opaque bytes; no general filesystem/shell/http/opener access.
- **Honest limits:** offline guessing against a copied vault is limited only by Argon2id; deleted records are not detectable without a manifest; losing password and recovery key means permanent loss. Unsigned installers trigger OS warnings.

---

## Testing and verification

Latest local runs (Windows x64) plus user-confirmed CI:

| Check | Result | Count / note |
|---|---|---|
| Vitest crypto / API / web / vault | PASS | 14 / 51 / 20 / 19 (**104 total**) |
| Playwright server E2E | PASS | 16/16 |
| Playwright local E2E | PASS | 1/1 |
| `pnpm typecheck`, `pnpm lint`, `pnpm build` | PASS | all packages |
| `check:local` | PASS | 12/12 |
| Backup/restore drill (local) | PASS | RESTORED_LOGIN=PASS DECRYPT=PASS |
| Local Windows NSIS bundle | PASS | 2,325,003 bytes (2.22 MiB) |
| `cargo fmt --check`, `cargo clippy -D warnings`, `cargo test` | PASS | 4 Rust tests |
| CI / check and Docker smoke | PASS (user-confirmed) | on commit `954984e` |
| Desktop build #4 | PASS (user-confirmed) | four artifacts, sizes in table above |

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

1. **Installed desktop apps are untested** — CI built four installers; no Diagnostics output from a real Windows/macOS/Linux install has been pasted.
2. **Mobile is gone** — no native client, EAS build or store submission remains in the repository or CI.
3. **No deployment** — the web app and Neon/Railway are not deployed by this repository.
4. **Docker not built locally** — Docker is absent on this laptop; the Dockerfile/compose remain for CI smoke tests only.
5. **Redis state store exists but was not exercised locally** (no Redis server); Postgres is the production default.
6. **Deleted records are undetectable** without a global manifest; documented in `docs/VAULT_FORMAT.md`.
7. **Web metadata remains visible** (dates, sizes, timestamps) by design; desktop disk metadata likewise.
8. **Unsigned installers** — expected SmartScreen/Gatekeeper warnings; no certificate was purchased.
9. **Argon2id browser median ~526 ms** on this laptop at real parameters; no device result for desktop/webviews yet.

---

## Roadmap

- [ ] Install the Windows `.exe`, open Diagnostics, paste output (author).
- [ ] macOS arm64/x64 and Linux testers report real behavior.
- [ ] Push `v1.0.0` tag, verify the draft release has exactly five assets and sizes, publish manually.
- [ ] Later, if requested: deploy the web app to Neon + a container host with `STATE_STORE=postgres`.
- [ ] Mobile remains permanently removed; no store submissions.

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
