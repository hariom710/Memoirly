# Security checklist

Historical evidence for each item is the automated test named below; rerun on the release candidate. run `pnpm test` in `apps/api` to reproduce. Manual items are for you to confirm before the gate can say READY.

| Item | Status | Automated evidence | Manual check for you |
|---|---|---|---|
| Production requires OPAQUE_SERVER_SETUP, DATABASE_URL, SESSION_SECRET; placeholder values refused | PASS | `production configuration guards` (`reports missing/placeholder secrets with clear messages`) | None |
| Rate limits + lockout in production; DISABLE_RATE_LIMIT refused in production | PASS | `production configuration guards` (`refuses DISABLE_RATE_LIMIT in production…`) | Confirm the deployed service has no `DISABLE_RATE_LIMIT=1` |
| Account + client throttling (1 s → 15 min per username/IP), per-account delay only, generic 429 + Retry-After | PASS | `account + client throttling` (3 tests), `StateStore interface` (backoff caps) | Verify a real 429 from two IPs on staging |
| Atomic Postgres rate limiter; 50 concurrent requests cannot exceed 10 | PASS | `StateStore interface` (`caps 50 concurrent Postgres requests at 10…`) | None |
| CSRF on cookie sessions; bearer clients (API feature, no mobile app) skip only without a cookie | PASS | `web security on the real API` (2 CSRF tests) | None |
| Logs contain no request bodies, tokens, passwords, wrapped keys or ciphertext | PASS | full-run log scan + real-logger fingerprint test (both use isolated log files) | Spot-check your production log destination |
| Security headers on all responses incl. errors, static files and E2E mode | PASS | `security headers everywhere` (5 tests) | Check `/health` and a 404 in the deployed origin |
| Error responses never leak stack traces or SQL | PASS | `never leaks stack traces or SQL in error responses` | None |
| Entry/backup/body/date/username limits | PASS | `enforces date validity, field caps and the JSON body limit`, web backup tests | None |
| Session TTL 24 h, logout revocation, password change revokes other sessions | PASS | `password change revokes other cookie and bearer sessions…` | Confirm you are logged out elsewhere after a password change |
| Postgres state store default; memory refused in production unless `ALLOW_MEMORY_STATE_STORE_IN_PRODUCTION=1` | PASS | `defaults to the Postgres state store and refuses memory in production` | Confirm production uses Postgres |
| `TRUST_PROXY_HOPS` default 0; forwarded headers ignored unless configured | PASS | `explicit proxy trust` (3 tests); startup log line shows the active value | Set the right value behind your reverse proxy (see DEPLOY_RAILWAY.md) |
| OPAQUE setup fingerprint in DB with file fallback; production refuses a changed setup unless `ALLOW_OPAQUE_SETUP_CHANGE=1` | PASS | `database-backed OPAQUE fingerprint` (3 tests) | Never regenerate `OPAQUE_SERVER_SETUP` without a migration plan |
| `pnpm audit --prod` | Historical result; rerun | 4 moderate advisories (glob, minimatch), 0 high/critical; dev-tooling transitive paths | Decide whether to force-upgrade dev tooling later |

Known, accepted risks (not fixed): a stranger can still slow an account globally by repeatedly failing (the per-account delay is capped at 3 s and never hard-locks); the account-wide control is intentionally a delay, not a lock. See READY_GATE.md for release gates.


## Desktop privacy

- **No server, no account, no username, no signup, no sync, no conflict UI.** All of those remain only in server mode.
- **No network requests** from the local build. No CDN, no analytics, no telemetry, no updater calls. The Playwright local E2E asserts zero API and zero external requests during a full session.
- **No service worker** in local mode (the PWA plugin is omitted from the desktop build).
- **Data never leaves the computer except through an explicit export.** Encrypted export writes ciphertext and wrapped keys; readable export is an explicit, clearly warned option that writes plaintext.
- **Storage:** namespaced dev/test IndexedDB databases in the browser build (`memoirly-local`), a fixed app-data folder in Tauri. The user cannot choose the live-data location.
- **Diagnostics** are local-only today (hidden behind a long-press on the version text in Settings). They show PASS/FAIL vectors, a benchmark and a plaintext scan; they upload nothing.
- **Clearance:** uninstalling the desktop app must keep the data folder by default. Manual deletion instructions are in INSTALL.md.


## Desktop threat model

Applies to the local-only desktop mode (`packages/vault` + the local web build and Tauri shell).

## What it protects

- **Data at rest on a lost or stolen computer that is locked:** the vault contains only ciphertext. The header holds wrapped keys, not plaintext keys. An attacker needs the password or recovery key.
- **Server-side exposure:** there is no server, no account and no sync in local mode. A breach of the web service cannot reach a desktop vault.
- **Casual inspection of files:** dates, diary text and food are inside AES-256-GCM ciphertext; record ids are keyed HKDF values and do not reveal dates. AAD binds vault id + record id + format version, so records cannot be swapped between days or vaults.
- **Tampering with a copied vault:** GCM authentication fails on modified records; the sealed backup manifest detects a changed record list.

## What it does NOT protect

- **An unlocked computer:** anyone with access to the running app can read the diary. Lock the vault when stepping away; auto-lock is a convenience, not a guarantee.
- **Keyloggers or malware on the machine:** they can capture the password or read keys from memory while unlocked. No app-level encryption can defend against a compromised host.
- **Weak passwords:** an attacker who copies the vault can guess offline. Argon2id (m=65536, t=3, p=1) makes each guess expensive; it does not make guessing impossible. Use a long, unique password.
- **Lost password AND lost recovery key:** the data is permanently gone. Nobody can reset it. Keep the recovery key offline and safe.
- **Deleted records:** there is no global manifest of every date ever written, so a deleted entry is indistinguishable from one that never existed. See `docs/JOURNAL_V2.md`; this is a known limitation, not a hidden feature.
- **Local-delay after wrong passwords:** it slows the UI only. It cannot stop offline attacks on a copied vault.
- **Unsigned installers:** Windows SmartScreen and macOS Gatekeeper warnings are expected. They are not a security guarantee either way; verify the SHA-256 digest on the release page.

## Backup boundaries

Encrypted backup files contain the header and still-encrypted records. They protect against data loss and let the user move to another computer. They do not protect against an attacker who also has the password. The explicit "export readable text" option writes plaintext — treat that file as sensitive and delete it by hand when you no longer need it.


## Platform unlock

## Implemented

- Password unlock and one-time recovery key remain the primary mechanisms in every build.
- Automatic lock on idle, hidden document (sleep / most OS lock screens) and page hide; best-effort clipboard clearing on lock.
- Multiple independent encrypted vaults with opaque ids; portable vaults via encrypted backup export/import.

## Not implemented — blocked, not simulated

| Capability | Status | Reason | Safe alternative |
|---|---|---|---|
| Windows Hello / macOS biometric unlock | **BLOCKED** | A Tauri biometric plugin exists (`@tauri-apps/plugin-biometric` 2.5.0), but secure integration requires storing a vault secret in the platform keystore behind a biometric prompt, adding a Rust plugin and OS-specific permissions, then verifying it on real Windows Hello and Touch ID hardware. None of that hardware is available here, so claiming support would be unverifiable. | Password or recovery key; both remain mandatory fallbacks. |
| Linux secure credential storage | **BLOCKED** | No single portable Linux credential-store API is guaranteed across desktop environments; support would be conditional and needs real desktop testing. | Password or recovery key. |
| Hardware security key / WebAuthn | **BLOCKED** | WebAuthn needs server-side challenge issuance, credential registration and signature verification endpoints plus a credential table. Adding it would change the authentication surface and cannot be verified without real keys. | Existing OPAQUE password/recovery authentication. |

No fake biometric or hardware-key UI is exposed. No platform secret is stored in ordinary configuration files. This document must be updated only after a real platform integration and hardware verification.

## Manifest limitation

Vault audit decrypts and parses every record to detect corruption or tampering. It does **not** detect deletion of a whole set of records or rollback to an older valid snapshot; an authenticated global manifest would be required for that ; attachment manifests do not establish whole-vault rollback protection.

## Optional lightweight NLP (client-side only)

Seven deterministic writing-assist features are integrated in both local desktop and server web modes, all off by default and enabled individually in Settings:

| Feature | Processing location | Privacy evidence |
|---|---|---|
| SymSpell spelling | Unlocked client memory | Curated common-English dictionary, no downloads, no network. Accept/ignore/dismiss are explicit; content is never changed automatically. |
| VADER tone | Unlocked client memory | English only, off by default, `unknown` for uncertain/unsupported languages. Approximate and non-diagnostic; never stored, profiled or sent. |
| TextRank summary | Unlocked client memory | Extractive only; original entry untouched. Copy or explicit save through the encrypted journal source. |
| RAKE tags | Unlocked client memory | Existing/duplicate tags excluded; explicit selection only. |
| BM25 search | Vault-scoped in-memory index | Rebuilt from decrypted entries after unlock; cleared on lock/logout/vault switch. |
| TF-IDF related memories | Vault-scoped in-memory index | Current, deleted and unopened capsule records excluded; results stay in memory. |
| Language check | Unlocked client memory | Returns `unknown` when uncertain; no Hindi/Marathi claim from Devanagari alone; gates English-only tools. |

Boundaries verified by `apps/web/test/nlp-algorithms.test.ts` and `apps/web/test/nlp-integration.test.tsx`, and by local/server NLP Playwright specs: zero external requests, no plaintext persistence of derived data, no telemetry, no sensitive logging, stale results rejected by session generation, and isolation across vault switching. Server writes remain ciphertext-only; no NLP-derived text is transmitted or stored by the API.

