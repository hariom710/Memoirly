<div align="center">

![header](https://capsule-render.vercel.app/api?type=waving&color=7A6BA8&height=200&section=header&text=Memoirly&fontSize=55&fontColor=ffffff&fontAlignY=38&desc=Your+memories.+Your+privacy.&descSize=15&descAlignY=58&descColor=EFEAF8)

> **A privacy-first journaling platform — your entries are encrypted in your browser, the server stores only ciphertext, and your password never leaves your device.**

![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white&style=for-the-badge) ![React](https://img.shields.io/badge/React-19.3-61DAFB?logo=react&logoColor=white&style=for-the-badge) ![Fastify](https://img.shields.io/badge/Fastify-5.12-000000?logo=fastify&logoColor=white&style=for-the-badge) ![Expo](https://img.shields.io/badge/Expo-SDK%2058-000020?logo=expo&logoColor=white&style=for-the-badge) ![Vitest](https://img.shields.io/badge/Vitest-37%2F37-729B1B?logo=vitest&logoColor=white&style=for-the-badge) ![Playwright](https://img.shields.io/badge/Playwright-5%2F5-2EAD33?logo=playwright&logoColor=white&style=for-the-badge) ![Jest](https://img.shields.io/badge/Jest-8%2F8-C21325?logo=jest&logoColor=white&style=for-the-badge) ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white&style=for-the-badge)

<p align="center">
  <a href="#introduction">Introduction</a> •
  <a href="#features">Features</a> •
  <a href="#tech-stack">Tech stack</a> •
  <a href="#architecture">Architecture</a> •
  <a href="#quick-start">Quick start</a> •
  <a href="#usage-walkthrough">Usage</a> •
  <a href="#security-and-privacy">Security</a> •
  <a href="#testing-and-verification">Testing</a> •
  <a href="#license">License</a>
</p>

</div>

---

## Introduction

**Memoirly** is a personal diary with a simple promise: **your memories belong to you**. You write in a browser or a native app; the text is encrypted on your device with keys derived from your password; the server receives and stores ciphertext only.

**The problem it solves.** Most journaling apps hold your words in plain text on their servers. Even when they encrypt at rest, the server holds the key, so a breach, a subpoena, or a careless administrator exposes everything. Memoirly moves the crypto boundary to the client: the server never sees your password (OPAQUE), never sees your plaintext, and never holds your encryption key.

**What it is.** A single-origin web app (React SPA + Fastify API in one container), an Expo mobile app, and a shared, platform-neutral crypto package. Entries are encrypted with AES-256-GCM under per-purpose HKDF subkeys; a random data key is wrapped by a password-derived KEK and by a one-time recovery key, so changing your password or recovering access never re-encrypts your diary.

**What it is not.** Memoirly is not a cloud note editor, does not offer AI features, and does not sync to third parties. The server does see **metadata** — which dates have entries, ciphertext sizes, and timestamps — because encrypting dates would break calendar queries. This is an accepted, documented trade-off.

**Maturity.** All five implementation tranches are delivered and committed. This README's historical test badges/numbers below describe the earlier web/API/mobile releases; the current verified counts are in `docs/READY_GATE.md`. **No real-device run, EAS build, or store submission has been performed** — see [Limitations](#limitations-and-known-issues).

## Four products from one codebase

| Product | Where data lives | Login | Built with | Status |
|---|---|---|---|---|
| Web app | My PostgreSQL server, ciphertext only | Username + password (OPAQUE) | React + Vite + Fastify | Deployed later by the owner — **do not deploy from CI** |
| Windows desktop | One fixed app-data folder on the PC, encrypted | Password only | Tauri 2 + WebView2 | Installer produced on GitHub Actions; Windows to be tested by the author |
| macOS desktop | One fixed app-data folder on the Mac, encrypted | Password only | Tauri 2 + WKWebView | arm64 + x64 installers on CI; **untested** until a friend checks them |
| Linux desktop | One fixed app-data folder on the PC, encrypted | Password only | Tauri 2 + WebKitGTK | amd64 .deb on CI; **untested** |

The desktop apps are local-only: no server, no account, no sync. Encrypted export/import is the only way to back up or move data. `apps/mobile` is parked and untouched. The web build contains no vault/Tauri/desktop code; the desktop build contains no OPAQUE, API client, sync or conflict code (`apps/web/scripts/check-bundles.mjs` enforces this in CI).

### Download table (published as a GitHub pre-release)

| File | Who it is for | Tested? |
|---|---|---|
| `Memoirly-Setup-<version>-windows-x64.exe` | 64-bit Windows | Author tests locally before publishing |
| `memoirly_<version>_amd64.deb` | 64-bit Debian/Ubuntu | NOT tested yet |
| `Memoirly-<version>-macos-arm64.dmg` | Apple Silicon Macs | NOT tested yet |
| `Memoirly-<version>-macos-x64.dmg` | Intel Macs | NOT tested yet |

**Which Mac file do I download?** Apple menu → **About This Mac**. If it says **Chip: Apple M1/M2/M3/M4** or similar, download the `-macos-arm64.dmg`. If it says **Processor: Intel**, download the `-macos-x64.dmg`.

Installers are **unsigned** (no certificate was purchased), so Windows SmartScreen and macOS Gatekeeper warnings are expected and are explained honestly in [docs/INSTALL.md](docs/INSTALL.md). The local desktop threat model is in [docs/THREAT_MODEL_DESKTOP.md](docs/THREAT_MODEL_DESKTOP.md): it protects data at rest when the computer is locked, but **not** an unlocked computer, keyloggers, malware, weak passwords, offline guessing against a copied vault, or losing both password and recovery key. macOS and Linux builds are untested until someone confirms them.

---

## Features

### Privacy and crypto

- **Client-side encryption** — AES-256-GCM with a fresh 12-byte IV per encryption and a 128-bit auth tag; versioned `v1 | iv | ciphertext+tag` blobs.
- **Argon2id KDF** — 64 MB memory, 3 passes, 1 lane; parameters live in the envelope (`kdf_params`) and are read from the server at runtime, never hardcoded on mobile.
- **Key hierarchy** — password → KEK → wrapped random DEK → HKDF-SHA-256 subkeys for content, food, and metadata. Password changes re-wrap one key; entries stay byte-identical.
- **OPAQUE authentication** — the password never reaches the server. A separate OPAQUE registration for the recovery key allows passwordless recovery.
- **Recovery key** — random 256-bit key, base32-encoded, shown once at signup and required to be saved before continuing.
- **Platform-neutral provider interface** — Web Crypto + hash-wasm on web, quick-crypto + native Argon2id on mobile; fixed vectors prove both produce the same bytes.

### Web app

- **Calendar with writing habits** — react-day-picker with marked dates; plain `YYYY-MM-DD` strings avoid timezone shifts.
- **Editor with autosave** — diary and food fields, 0.8 s debounce, optimistic UI updates via TanStack Query.
- **Offline outbox** — IndexedDB stores **ciphertext only**; writes flush on reconnect with `If-Match` version conflicts surfaced as a visible warning.
- **Auto-lock** — in-memory keys, 15-minute idle timeout, explicit Lock button; keys never touch cookies, localStorage, or IndexedDB.
- **PWA** — installable, service-worker app shell, self-hosted Inter fonts, no CDN requests, strict CSP (no `'unsafe-inline'` scripts).
- **Settings** — change password, rotate recovery key, encrypted backup export.

### Mobile app (`apps/mobile`)

- **Expo Router screens** — register, login, recovery, biometric unlock, calendar + editor, settings.
- **Native bearer sessions** — 15-minute access token in memory, rotating refresh token in `expo-secure-store`, family revocation on reuse.
- **Biometric unlock** — may only read a device-bound Keychain/Keystore key; never stores the password, never replaces the password-derived key; falls back to password when biometrics are absent or changed.
- **Local-first storage** — expo-sqlite holds ciphertext and a pending-write outbox only; no plaintext or key material in SQLite, SecureStore, or logs.
- **Encrypted backup** — same JSON format as the web export, shared via `expo-file-system` + `expo-sharing`.
- **Local daily reminder** — expo-notifications, fixed text, no diary content, no push server.
- **Auto-lock** — on background and after a configurable timeout; screenshots blocked and content hidden in the app switcher.

### Server

- **Single origin** — the production container serves the built SPA and the API on one port; web cookies stay `HttpOnly; Secure; SameSite=Strict` with CSRF tokens, no CORS.
- **Native API** — `clientType: "native"` on login returns a bearer token pair; bearer requests skip CSRF but still pass rate limiting and lockout.
- **Rotating refresh tokens** — only SHA-256 hashes are stored; reuse of an old token revokes the whole family.
- **Shared ephemeral state** — OPAQUE login states, lockout counters, and rate-limit counters behind a `StateStore` interface with in-memory and Postgres implementations (`STATE_STORE=postgres` for multi-instance deployments).
- **Security headers** — strict CSP with narrowly scoped `'wasm-unsafe-eval'`, HSTS in production, redacted Pino logs.
- **Real migrations** — Drizzle schema with generated SQL migrations; a separate migrate command runs before the server starts.

---

## Tech stack

| Technology | Version (verified) | Purpose | Role |
|---|---|---|---|
| [TypeScript](https://www.typescriptlang.org) | ^5.9 (strict) | Types across web, API, mobile and shared packages | Build |
| [React](https://react.dev) | ^19.3.1 | Web UI | Runtime |
| [Vite](https://vite.dev) | ^7.3 | Web build + dev server | Build |
| [Fastify](https://fastify.dev) | ^5.12 | API, typed Zod routes | Runtime |
| [Drizzle ORM](https://orm.drizzle.team) / postgres.js | ^0.45 / ^4.1 | Schema, migrations, Postgres access | Runtime |
| [OPAQUE](https://opaque-auth.com) | ^1.1 | Password-authenticated key exchange | Runtime |
| Web Crypto / hash-wasm | platform / ^4.13 | AES-GCM, HKDF, Argon2id on web | Runtime |
| react-native-quick-crypto / react-native-argon2 | ^1.1 / ^4.0 | AES-GCM, HKDF, Argon2id on mobile | Runtime |
| [React Router](https://reactrouter.com) / [TanStack Query](https://tanstack.com/query) / [Zustand](https://zustand.docs.pmnd.rs) | ^7.18 / ^5.108 / ^5.1 | Routing, server state, in-memory session | Runtime |
| [React Hook Form](https://react-hook-form.com) / [Zod](https://zod.dev) | ^7.92 / ^4.6 | Forms and shared schemas | Runtime |
| [Tailwind CSS](https://tailwindcss.com) / NativeWind | ^4.3 / ^4.2 | Web and mobile styling | Build |
| [react-day-picker](https://daypicker.dev) / date-fns | ^9 / ^4.4 | Calendar with marked dates | Runtime |
| [Expo](https://expo.dev) / React Native | SDK 58 / 0.88 | Mobile app | Build + runtime |
| [Vitest](https://vitest.dev) / [Jest](https://jestjs.io) | ^5.1 / ^30.5 | Unit and integration tests | Test |
| [Playwright](https://playwright.dev) / Maestro | ^1.65 / ^2.1 | Web E2E / device flows | Test |
| Node.js / pnpm / PostgreSQL | 22 / 8.15 / 17 | Tooling and database | Build |

---

## Architecture

```mermaid
flowchart LR
  subgraph Web["apps/web (React SPA)"]
    SCREENS["Login · Register · Diary · Recovery · Settings"]
    WORKER["crypto.worker: Argon2id + AES-GCM + HKDF"]
    QUERY["TanStack Query + in-memory Zustand session"]
    OUTBOX["IndexedDB ciphertext outbox"]
  end

  subgraph API["apps/api (Fastify, single container)"]
    STATIC["serves web/dist on / (SPA fallback)"]
    ROUTES["/api/auth · /api/entries · /api/account · /health"]
    SESSION["web cookie + CSRF  OR  native bearer + refresh"]
    STATE["StateStore: memory | postgres"]
  end

  subgraph Crypto["packages/crypto + packages/shared"]
    PROVIDER["CryptoProvider interface"]
    WEBP["web provider"]
    NODEP["Node reference provider (tests)"]
    VECTORS["fixed cross-platform vectors"]
  end

  subgraph Mobile["apps/mobile (Expo)"]
    MSCREENS["Register · Login · Unlock · Calendar · Settings"]
    NATIVEP["native provider: quick-crypto + argon2"]
    SECURE["expo-secure-store refresh token"]
    SQLITE["expo-sqlite ciphertext + outbox"]
  end

  subgraph Data["External"]
    PG[("PostgreSQL (Neon or docker compose)")]
  end

  SCREENS --> WORKER --> PROVIDER
  SCREENS --> QUERY --> ROUTES
  QUERY --> OUTBOX
  MSCREENS --> NATIVEP --> PROVIDER
  MSCREENS --> SECURE
  MSCREENS --> SQLITE
  MSCREENS --> ROUTES
  ROUTES --> SESSION --> STATE --> PG
  ROUTES --> STATIC
  PROVIDER --> WEBP
  PROVIDER --> NODEP --> VECTORS
```

**Communication principle.** The API only ever stores ciphertext and opaque auth records. Web clients authenticate with an HttpOnly `SameSite=Strict` cookie plus CSRF token; native clients authenticate with a short-lived bearer token and a rotating refresh token. Both hit the same `/api/entries` contract, so an entry written on web decrypts on mobile.

**Repository structure**

```
apps/
  web/        React SPA, Vite build, PWA, Playwright E2E
  api/        Fastify API, Drizzle schema/migrations, StateStore, static SPA host
  mobile/     Expo app, native crypto provider, Jest tests, Maestro flows
packages/
  shared/     Zod schemas shared by web, API and mobile
  crypto/     provider interface, vault logic, fixed test vectors
Dockerfile    one multi-stage image for the web + API
docker-compose.yml  persistent Postgres + single app container
```

**Data flow, end to end**

1. **Register** — the client creates a vault, derives keys with Argon2id, and sends only the OPAQUE records, the wrapped DEK, and the KDF parameters.
2. **Login** — OPAQUE proves the password without transmitting it; web gets a cookie, native gets a token pair.
3. **Unlock** — the client fetches `/api/account/vault`, re-derives the KEK from the password (or recovery key) and unwraps the DEK in memory.
4. **Write** — the client encrypts content and food with separate HKDF subkeys and PUTs ciphertext with a version. The server never decrypts.
5. **Read** — the client fetches ciphertext, decrypts locally, and renders. Calendar dates come from metadata only.
6. **Offline** — failed writes go to a ciphertext-only outbox and flush on reconnect with `If-Match` conflict detection.

---

## Quick start

```powershell
# Tooling: Node 22, pnpm 8.15, PostgreSQL 17 binaries on PATH-independent install
pnpm install
cp .env.example .env
pnpm --filter @memoirly/api gen:setup   # paste the output into OPAQUE_SERVER_SETUP in .env
pnpm db:start                           # local Postgres from C:\Users\Hp\memoirly-data\pgdata
pnpm db:migrate
pnpm dev                                # web :5173 (proxies /api) + API :3000
```

`pnpm dev` refuses to start with a clear message if the database is not running. Use `pnpm db:status` and `pnpm db:stop` to manage it. Open **http://localhost:5173**.

**Local database (stable, no Docker required).** Data lives in `C:\Users\Hp\memoirly-data\pgdata` (override with `MEMOIRLY_PGDATA`). It was moved there from the disposable `%TEMP%\opencode\memoirly-pgdata` cluster; the old copy was left untouched. Logs go to `C:\Users\Hp\memoirly-data\pg.log`. The app still uses `127.0.0.1:5433`, so `DATABASE_URL` in `.env` does not need to change.

**Copy your `.env` somewhere safe now**, especially `OPAQUE_SERVER_SETUP` — it is not committed and changing it makes every account unrecoverable. A copy already exists at `C:\Users\Hp\memoirly-data\env-backup`; keep another outside the repo. Never paste its value into logs, issues or chat.

Run `pnpm check:local` for a PASS/FAIL report covering: DB reachable, migrations applied, every variable from `.env.example` set, OPAQUE setup present, `GET /health`, and web reachable. It never prints secret values.

**Environment variables**

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `DATABASE_URL` | yes | — | The only DB setting; `postgres://user:pass@host:5432/memoirly` (Neon or local). |
| `OPAQUE_SERVER_SETUP` | yes | — | Generate once; **changing it invalidates every account**. |
| `SESSION_SECRET` | yes | — | 32+ random characters. |
| `PORT` | no | `3000` | Single container / API port. |
| `NODE_ENV` | no | `development` | `production` enables Secure cookies and HSTS. |
| `STATE_STORE` | no | `postgres` | `postgres` (default), `redis`, or `memory` (local only). Multi-instance needs a shared store. |
| `REDIS_URL` | no | `redis://localhost:6379` | Used only when `STATE_STORE=redis`. |
| `EXPO_PUBLIC_API_URL` | mobile | `http://localhost:3000` | API origin; **HTTPS required in production**. |

> The old `%TEMP%/opencode/memoirly-pgdata` cluster was disposable and has been left in place only as a fallback; the active cluster is now in `C:\Users\Hp\memoirly-data\pgdata`. Docker compose remains available for the container smoke test, but local development does not require Docker.

---

## Usage walkthrough

1. **Create an account** — choose a username and a memorable password. Your recovery key is generated on your device and shown **once**; save it offline and confirm before continuing.
2. **Unlock** — sign in with your password; OPAQUE proves it without sending it. Keys exist only in memory; the app auto-locks after 15 minutes or on tab close.
3. **Write** — pick a day on the calendar, fill the diary and food fields. Autosave runs 0.8 s after you stop typing; the calendar marks written days in lavender.
4. **Go offline** — edits are encrypted and queued in IndexedDB. Reconnect and the outbox flushes with version checks; a stale write shows a visible conflict warning and keeps your local copy.
5. **Recover** — forgot your password? Use `/recovery` with your username and recovery key to unlock the same vault.
6. **Change password** — Settings re-wraps the DEK and rotates the OPAQUE record; existing entries are not re-encrypted.
7. **Export** — download a decrypted JSON backup of your entries, or an encrypted backup from the mobile app. Backups contain ciphertext only unless explicitly decrypted for export.
8. **Mobile** — run the Expo app against `EXPO_PUBLIC_API_URL`, enable biometric unlock in Settings (optional), and use the same account. The daily reminder is local and never includes diary content.

---

## Security and privacy

Memoirly is a **zero-knowledge diary within a clearly documented boundary**: the server never receives plaintext or key material, but it does see which dates have entries and their sizes.

**Verified safeguards**

- **OPAQUE login** — the password never leaves the browser/device; recovery uses a separate OPAQUE record keyed by the recovery key.
- **Client-side AES-256-GCM** — authenticated encryption with a fresh IV; tampered ciphertext fails to decrypt.
- **Hashed tokens only** — access and refresh token hashes are stored, not the tokens; refresh rotation revokes the family on reuse; logout revokes both.
- **Web kept unchanged** — HttpOnly `SameSite=Strict; Secure` cookies and CSRF tokens; no CORS plugin; unknown `/api/*` returns JSON 404.
- **Strict CSP + HSTS** — `default-src 'self'`, no `'unsafe-inline'` scripts, narrowly scoped `'wasm-unsafe-eval'` for Argon2id, `worker-src 'self'`.
- **Rate limiting + lockout** — 10 requests/minute on auth routes and a 3-failure lockout with exponential backoff, both behind the shared `StateStore`.
- **No plaintext at rest on mobile** — SQLite and the outbox store ciphertext only; tests assert no plaintext or key material in SQLite, SecureStore, logs, or cookies.
- **Biometric rules** — biometrics can only unwrap a device-bound key; the password is never stored and never replaced.
- **Redacted logging** — Pino redacts bodies, cookies, authorization headers and tokens.

**Known boundary.** Server-side metadata (dates, ciphertext sizes, timestamps) is visible by design. `SESSION_SECRET` is validated but not used cryptographically — sessions are random IDs stored hashed. Multi-instance deployments must set `STATE_STORE=postgres`.

---

## Testing and verification

Results from the last full run — **executed 2026-11-29, Windows x64**:

| Check | Result | Coverage |
|---|---|---|
| Vitest (crypto + API + web) | **37/37 passed** | Key hierarchy, fixed vectors, tamper detection, native bearer sessions, refresh rotation/reuse, lockout, StateStore, SPA hosting, CSP/caching |
| Jest (`apps/mobile`) | **8/8 passed** | Auth flow, lock/unlock fallback, ciphertext-only outbox, conflict warning, shared vectors |
| Playwright (`apps/web`) | **5/5 passed** | Full register→write→logout→login→change-password→login, conflict warning, offline outbox, web↔shared-provider decryption both ways |
| `pnpm typecheck` (strict, all packages) | clean | — |
| `pnpm lint` | clean | — |
| `pnpm build` | green | Production SPA bundle + API typecheck |
| `pnpm db:migrate` | green | Applies 0000 + 0001 migrations |

Run them yourself:

```bash
pnpm typecheck && pnpm test && pnpm lint && pnpm build
pnpm --filter @memoirly/web e2e
pnpm --filter @memoirly/mobile test
```

**Not yet covered:** real-device benchmark and native module runtime, Maestro flows, EAS builds, Docker image build (Docker unavailable in this environment), and App Store / Play Store submission. See [Limitations](#limitations-and-known-issues).

---

## Limitations and known issues

1. **No device verification** — the native Argon2id and quick-crypto providers were not executed on a phone. `react-native-argon2` v4's compatibility table still lists RN up to 0.63 while this app uses RN 0.88; it may need replacement before release.
2. **Argon2id benchmark not measured** — use the *Benchmark Argon2id* button in Settings on a low-end Android. Parameters are never silently lowered; report slow or out-of-memory results instead.
3. **RNTL component rendering** — React Native Testing Library 14 with React 19.3 returned an unusable render result here, so that component test was removed. Auth, lock, outbox, conflict and vector tests run in Jest.
4. **Maestro not executed** — `apps/mobile/maestro/flow.yaml` is committed but requires a built app and device/simulator.
5. **EAS builds manual only** — no credentials, profiles are in `eas.json`; the `eas-build.yml` workflow is `workflow_dispatch`.
6. **Docker image not built here** — Docker is unavailable locally; the Dockerfile and compose file are written but were not executed.
7. **Redis state store not implemented** — the `StateStore` interface has memory and Postgres implementations; multiple API instances must use Postgres.
8. **Local `.env` points at the disposable `5433` cluster** — switch `DATABASE_URL` to the compose URL for durable data.
9. **Metadata is visible** — entry dates, ciphertext sizes, and timestamps are intentionally not encrypted.

---

## Roadmap

### Next — verify on hardware

- [ ] Build a development client (`eas build --profile development`) and run the native crypto providers on Android/iOS
- [ ] Run the Argon2id benchmark on a low-end Android and record the number
- [ ] Execute the Maestro flow on a device/simulator
- [ ] Replace `react-native-argon2` if it does not build against RN 0.88
- [ ] Build the single Docker image and verify `HEALTHCHECK` in a real container
- [ ] Deploy to Neon + a container host with `STATE_STORE=postgres`

### Held

- [ ] Redis `StateStore` implementation for high-rate multi-instance deployments
- [ ] Restore a React Native component-rendering test once RNTL supports React 19.3

---

## Troubleshooting

| Symptom | Likely cause | What to do |
|---|---|---|
| "No crypto provider configured" | A platform adapter did not call `setDefaultCryptoProvider` | Ensure the web worker or mobile `configureCrypto()` runs before any vault call |
| Login returns 401 after redeploy | `OPAQUE_SERVER_SETUP` changed | Restore the original value; all accounts are invalid otherwise |
| Native login returns 403 | Missing `X-Client-Type: native` header | Send the header alongside `clientType: "native"` |
| `/api/entries` returns 401 with a bearer token | Access token expired (15 min) | Refresh using the refresh token |
| Refresh returns 401 "reuse detected" | Old refresh token replayed | The family was revoked; log in again with the password |
| "Conflict detected — your local version was kept" | Another write used the same version | Reload the entry; your local ciphertext is preserved in the outbox |
| Migration fails with permission denied | DB role does not own the schema/tables | Create the database with the app role as owner, then re-run `pnpm db:migrate` |
| Mobile cannot reach the API | Wrong `EXPO_PUBLIC_API_URL`, or HTTP in production | Use an HTTPS origin; on device, `localhost` refers to the phone, not your PC |
| Web shows JSON 404 instead of the app | API started without `NODE_ENV=production` | The SPA fallback is production-only; use `pnpm dev` in development |

---

## Project documents

| File | Responsibility |
|---|---|
| [.env.example](.env.example) | Every required environment variable and the OPAQUE stability warning |
| [Dockerfile](Dockerfile) | One multi-stage image serving web + API as a non-root user |
| [docker-compose.yml](docker-compose.yml) | Persistent Postgres and single app container for local use |
| [apps/api/drizzle](apps/api/drizzle) | Generated SQL migrations (replace `reset.py`) |
| [packages/crypto/test/vectors.ts](packages/crypto/test/vectors.ts) | Fixed cross-platform test vectors |
| [apps/mobile/eas.json](apps/mobile/eas.json) | development / preview / production build profiles |
| [apps/mobile/maestro](apps/mobile/maestro) | Device flow scripts |

---

## License

No license file has been published yet — rights are reserved by the author. Open an issue if you want to use Memoirly under different terms.

---

## Acknowledgments

Built on the work of many open-source projects — no affiliation or endorsement is implied:

- [OPAQUE](https://opaque-auth.com) and [@serenity-kit/opaque](https://www.npmjs.com/package/@serenity-kit/opaque) — password-authenticated key exchange
- [hash-wasm](https://github.com/Daninet/hash-wasm), Web Crypto, react-native-quick-crypto and react-native-argon2 — Argon2id, AES-GCM, HKDF
- [Fastify](https://fastify.dev), [Drizzle ORM](https://orm.drizzle.team), [PostgreSQL](https://www.postgresql.org) — the API and storage layer
- [React](https://react.dev), [Vite](https://vite.dev), [TanStack](https://tanstack.com), [Zustand](https://zustand.docs.pmnd.rs), [Tailwind CSS](https://tailwindcss.com) — the web toolchain
- [Expo](https://expo.dev), [React Native](https://reactnative.dev), NativeWind — the mobile toolchain
- [Vitest](https://vitest.dev), [Playwright](https://playwright.dev), [Jest](https://jestjs.io) — the test toolchains

---

<div align="center">

![footer](https://capsule-render.vercel.app/api?type=waving&color=7A6BA8&height=100&section=footer)

</div>
