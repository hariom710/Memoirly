# Memoirly master plan — four products from one codebase

Status: **Architecture baseline and historical decisions.** Current implementation status is maintained in FEATURE_EXPANSION_PLAN.md. Historical design statements below are not current verification. Nothing here is a deploy approval.

## 1. The four products

| Product | Data lives | Login | Built with | Where |
|---|---|---|---|---|
| Web app | My PostgreSQL server, ciphertext at rest | Username + password via OPAQUE | React + Vite, Fastify API | existing `apps/web`, `apps/api` — **behavior unchanged** |
| Windows desktop | One fixed app-data folder on the PC, encrypted | Password only | Tauri 2 + WebView2 | `apps/desktop` |
| macOS desktop | One fixed app-data folder on the Mac, encrypted | Password only | Tauri 2 + WKWebView | `apps/desktop` |
| Linux desktop | One fixed app-data folder on the PC, encrypted | Password only | Tauri 2 + WebKitGTK | `apps/desktop` |

The desktop apps are local-only: no server, no account, no username, no sync, no conflict UI, no network requests. The user cannot choose the live-data folder. Encrypted export/import is the only way to back up or move data. The web app stays server-based and is deployed later by the owner only.

Release assets are exactly four installer files (no zip/AppImage/rpm/msi/blockmap/updater/checksum):
`Memoirly-Setup-<version>-windows-x64.exe`, `memoirly_<version>_amd64.deb`, `Memoirly-<version>-macos-arm64.dmg`, `Memoirly-<version>-macos-x64.dmg`.
GitHub shows a SHA-256 digest per asset and adds source archives automatically; neither is controlled here. Installers are unsigned; Windows SmartScreen and macOS Gatekeeper warnings are expected and will be documented.

## 2. Folder layout and reuse

```
apps/api        Fastify API, OPAQUE server, Postgres state/rate store — web only, unchanged
apps/web        React UI with server, local browser and Tauri build entries
packages/crypto EXISTING primitives: Argon2id, HKDF-SHA-256, AES-256-GCM, wrap/unwrap, recovery key
packages/shared EXISTING zod schemas and wire types — web only
packages/vault  NEW (Part A Phase 1): framework-free local vault, stores, backup format, contract tests
apps/desktop    NEW (Part B, CI-built only): Tauri 2 shell, Rust blob store, capabilities
docs/           existing docs stay intact; new desktop/threat/release docs added in Part A/B
.github/workflows/ ci.yml, docker-smoke.yml, desktop.yml; mobile/EAS workflows permanently removed
```

Reuse: all cryptography comes from `packages/crypto` through its `CryptoProvider` interface (`argon2id`, `hkdfSha256`, `encrypt`/`decrypt` with AAD, `importAesGcmKey`), plus `generateRecoveryKey`/`encodeRecoveryKey`/`decodeRecoveryKey`. No new primitive is invented. `CryptoProvider` has no standalone HMAC method; the date-to-record-id mapping will use **HKDF-SHA-256 with the date as `info` under a dedicated id subkey** — HKDF is HMAC-based, so this is a keyed pseudorandom derivation using an existing primitive, not a new one. This choice is recorded here and must be applied consistently.

`packages/crypto` does not export its AAD-aware raw blob helper, so `packages/vault` owns its byte format and calls `provider.encrypt/decrypt(key, iv, plaintext, aad)` directly. Argon2id settings are read from the vault header at unlock time and validated against explicit bounds before use; nothing is hardcoded at unlock.

## 3. UI split: one UI, two data sources

A build-time constant `VITE_MODE` (`server` default, `local` for desktop) selects one of two implementations of a single `DataSource` interface. Components use only that interface; they never import API/OPAQUE code in local mode or vault code in server mode.

- **ServerDataSource** wraps the existing `apps/web/src/lib/api.ts`, OPAQUE login/register/recovery pages, `session.ts`, outbox/draft/conflict logic, and `backup.ts` server export. This path and its tests stay unchanged.
- **LocalDataSource** wraps `packages/vault` with a dev/test-only IndexedDB `VaultStore`. It implements create/unlock/recovery/lock, read/write/delete/list by date, change password, recovery rotation, encrypted backup export/import, and readable export. No username, sign-up, sync or conflict code.

Server-mode screens remain in place for server builds; local-mode screens are separate and selected at build time. Static mode constants and separate entry points make the bundler eliminate the other mode's code; a runtime `if` is not sufficient. A script and CI step will fail if the bundles leak cross-mode code (`packages/vault`/Tauri in web; `@serenity-kit/opaque`, its WASM, API client, sync/conflict in local).

Local mode: strict CSP, no CDN, no analytics, no network requests, no PWA service-worker registration. Auto-lock on idle and on document hide. A local delay after repeated wrong passwords is cosmetic only — an attacker with a copy of the vault can guess offline at full speed.

## 4. Vault format (`packages/vault`)

**Header** (versioned, stored as one blob): format version; random 128-bit vault id; Argon2id parameters (memory `m`, passes `t`, lanes `p`, hash length 32, 16-byte salt); DEK wrapped by the password-derived KEK; the same DEK wrapped by the recovery key. KDF parameters come from the header, never from code defaults at unlock.

**Key hierarchy:** password → Argon2id → KEK; random 256-bit DEK; HKDF subkeys for content encryption, food encryption, metadata and record ids. Keys live in memory only while unlocked; `lock()` clears them. Recovery key is generated once with `generateRecoveryKey`, shown once, and accepted only after the user re-enters it.

**Record (one per day):** stored id = HKDF-SHA-256(id-subkey, vault id, `record-id/<YYYY-MM-DD>`), so the id does not reveal the date. Bytes = `version byte | iv(12) | ciphertext+tag`; AES-256-GCM with a fresh random IV on every write; AAD binds vault id, record id and format version, preventing day/vault swapping. The date, diary text, food log and updated timestamp are all inside the ciphertext.

**Calendar index:** decrypt-all-on-unlock versus a separate encrypted index was to be decided by a benchmark of 3,650 daily records over 10 years. Decision rule: if decrypting 3,650 records on unlock is comfortably below the Argon2id unlock cost, skip the extra index blob — fewer moving parts and no second integrity surface. **Measured on this machine (2026-11-29, Node reference provider, 3,650 records): write 900 ms, decrypt-all 316 ms.** Decrypt-all is well below the Argon2id unlock cost, so **no index blob is added**. Details in `docs/JOURNAL_V2.md`.

**Visible metadata on disk:** record count, approximate per-record sizes, file modification times, and the app-data folder name. Vault id, dates, entry text and food are not visible. Whether deleted records can be detected: without a manifest, deletion is indistinguishable from a missing record; no manifest is planned unless the benchmark or backup-import requirement proves one necessary — this will be stated honestly in the docs.

**VaultStore contract:** `getHeader`, `putHeader`, `getRecord`, `putRecord`, `deleteRecord`, `listRecordIds`, atomic `batch`. In-memory store, dev IndexedDB store and future Tauri file store must all pass one shared contract suite, including crash simulation mid-batch.

**API:** `createVault`, `unlockWithPassword`, `unlockWithRecoveryKey`, `changePassword` (re-wrap DEK only; never re-encrypt records), `regenerateRecoveryKey` (requires unlock), `readEntry`, `writeEntry`, `deleteEntry`, `listDates`, `lock`.

**Backup:** one versioned file containing the header, all still-encrypted records, and an integrity check. Import validates schema, version, size limit and integrity; previews added/changed/skipped; never silently overwrites a newer record; works into a fresh store. A separate, explicitly warned "export readable text" option is the only plaintext output. Design-only for later: importing a web account's encrypted export into desktop using the web password would need the web envelope's KDF parameters and wrapped DEK; it can reuse `unlockVaultWith`-style derivation from `packages/crypto` and re-wrap into a local vault. Not built in Part A.

## 5. Tauri design (Part B, CI-built only)

Tauri 2 shell with identifier `io.github.hariom710.memoirly`, one window, no release devtools, placeholder icons clearly marked. **All cryptography stays in TypeScript**; Rust sees only opaque bytes, never passwords or keys. Rust commands: read/write/delete/list/atomic-batch of named blobs in one fixed app-data folder, plus save/open backup through OS file dialogs. No general filesystem, shell, http or opener access; minimal capabilities; updater disabled.

Storage choice between SQLite and plain files with atomic write (temp → fsync → rename) will be justified in Part B; user-only permissions on Unix (0700/0600), single-instance lock, vault copy before format migrations. Windows NSIS per-user installer with WebView2 bootstrapper strategy stated; macOS dmg for arm64 and x64; Linux deb for amd64 with declared dependencies. Uninstall keeps user data; manual deletion documented. Rust builds and cargo tests run locally where supported and in GitHub Actions.

## 6. Release workflow and gates (Part B)

New `Desktop build` workflow: `workflow_dispatch` plus `v*` tag triggers; matrix Windows x64, Ubuntu amd64, macOS arm64 and x64 (runner/target approach and minute cost to be verified live). Steps: frozen-lockfile install, local-mode build, bundle-separation check, `cargo fmt/clippy/test`, installer build, rename to exactly the five names, print sizes, fail above 30 MB, fail if any unexpected file type would be uploaded. On a tag: create a **draft, Pre-release** only, with notes stating Windows tested by author, macOS/Linux not tested, which Mac file to pick, and unsigned-app warnings. Final step asserts exactly four assets. Existing CI and Docker smoke workflows stay green; the mobile workflow was permanently removed.

## 7. Verification and checkpoints

After each Part A phase: run typecheck, lint, build (both modes once they exist), Vitest across packages, and Playwright (ports 3000/5173 checked and reported before E2E), then commit. Phase 4 runs the suites twice more for stability, pushes to main, and stops. Part B starts only after the owner replies with GitHub CI results.

Verified-by-real-run, waiting-for-manual-check, and not-tested-anywhere are kept separate in every report. No deploy, no Docker locally, no paid services, no signing keys, no phone work. Mobile-exclusive code was permanently removed only after the owner explicitly overrode the earlier no-deletion rule.

## Status after Part A (Phases 0–4)

Built and verified locally: `packages/vault` (19 tests), the dev/test local mode in `apps/web`, both bundle entries, the bundle-separation check, local-mode E2E, and all pre-existing server-mode suites. Measured: 3,650-record decrypt-all 316 ms; desktop-mode bundle 327 KB (98 KB gzip JS); Argon2id browser median ~526 ms.

Still unverified or not built: installed-app behavior on WebView2/WKWebView/WebKitGTK, macOS/Linux installers, release publication, production deployment. The native mobile app no longer exists.

## Historical status after Part B implementation

Built in the repo: `apps/desktop` Tauri 2 skeleton (identifier `io.github.hariom710.memoirly`, placeholder generated icons, no devtools in release), Rust blob-store commands (read/write/delete/list/batch/clear + backup save/open) with atomic temp-file+fsync+rename writes, user-only Unix permissions, path-traversal rejection and Rust tests; a Tauri-backed TypeScript `VaultStore`; a separate `build:tauri` frontend entry; strict CSP and a minimal capability; updater disabled (docs only); the `Desktop build` workflow with four native runners, 30 MB size gate, exactly-four-assets check and a draft pre-release created only on `v*` tags.

**At that historical checkpoint, not built locally:** Rust and installers compile only on GitHub Actions; no local Tauri CLI install was performed. The four installers and real desktop behaviour are **NOT VERIFIED** until the workflow runs and the user pastes real results. Runner choice: `macos-15` (arm64) and `macos-15-intel` (x64), no cross-compilation; this repository is public, so standard runner minutes are free (private repos would consume included minutes then charge per minute).


For current journal framing and backup bounds see JOURNAL_V2.md. For security boundaries see SECURITY_CHECKLIST.md. For release status see READY_GATE.md.
