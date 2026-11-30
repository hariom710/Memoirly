# Ready-to-deploy gate

Nothing here is a deploy approval. **Do not deploy until every release gate below is PASS.**
The native mobile app has been permanently removed; only Web, Windows, macOS and Linux remain.

## A. Verified by real runs or user-pasted CI

| Item | Status | Evidence |
|---|---|---|
| Typecheck, lint, production build (incl. PWA service worker) | PASS | `pnpm typecheck`, `pnpm lint`, `pnpm build` |
| Crypto unit + vectors (Argon2id, HKDF, AES-GCM, wrong password, tamper, rewrap) | PASS | Vitest 14/14 |
| API integration + security: bearer sessions, refresh rotation/reuse, StateStore memory/Postgres/Redis, web cookies, config guards, CSRF, headers, input caps, log redaction, password-change revocation, per-client throttle, 50-request atomic limiter, explicit proxy trust, DB-backed OPAQUE fingerprint | PASS | Vitest 51/51; [SECURITY_CHECKLIST.md](SECURITY_CHECKLIST.md) |
| Web unit + PWA vector, dirty-draft rule, outbox state machine, backup validation/preview | PASS | Vitest 20/20 |
| Local vault contract + vectors + backup round trip | PASS | Vitest 19/19 |
| Web E2E on production-style single origin | PASS | Playwright 16/16 |
| Local desktop-mode E2E (zero API requests) | PASS | Playwright 1/1 |
| Real offline-conflict path: reconnect refetch keeps B's draft, both versions shown, three resolutions, outbox empty, reload/lock survival | PASS | `apps/web/e2e/offline-conflict.spec.ts` (6 tests) |
| Encrypted backup export/import with preview and tamper/size/version rejection | PASS | `apps/web/e2e/backup-import.spec.ts` (4 tests) + vault tests |
| Local environment (DB, 5/5 migrations, env vars, OPAQUE setup, `/health`, web) | PASS | `pnpm check:local` 12/12 |
| Backup/restore drill on **local** Postgres | PASS | `RESTORED_LOGIN=PASS DECRYPT=PASS` |
| Local backup script and archive listing | PASS | `pnpm db:backup`, `pnpm db:list-archive` |
| Rust `cargo fmt --check`, `cargo clippy -D warnings`, `cargo test` | PASS | 4 Rust blob-store tests |
| Local Windows NSIS bundle | PASS | 2,325,003 bytes (2.22 MiB) |
| CI / check and Docker smoke | PASS (user-pasted) | commit `954984e` |
| Desktop build #4: four installers under 30 MB | PASS (user-pasted) | Windows 2.2 MB, deb 4.23 MB, macOS arm64 3.08 MB, macOS x64 3.16 MB |

Clean-environment proof: `.env` moved aside, fresh database, API suite run three times → 40/40 each at that stage.

## B. Waiting for your manual check

| Item | Status | Where |
|---|---|---|
| Manual web checklist items 1–14 on both `:5173` and `:3000` | **AWAITING** | [WEB_MANUAL_CHECKLIST.md](WEB_MANUAL_CHECKLIST.md); machine-probed earlier, but click through again after the export/import change. |
| Local desktop checklist on `http://localhost:4174` | **AWAITING** | [LOCAL_MODE_CHECKLIST.md](LOCAL_MODE_CHECKLIST.md). |
| Responsive web in a phone browser / PWA install | **AWAITING** | [PHONE_BROWSER_TEST.md](PHONE_BROWSER_TEST.md); this is the **web app on a phone**, not a native app. No `adb` or phone output yet. |
| Cross-client checklist 1–6 with two web profiles | **WEB PASS, HUMAN CONFIRMATION AWAITING** | [CROSS_CLIENT_CHECKLIST.md](CROSS_CLIENT_CHECKLIST.md). |
| Installed Windows app + Diagnostics output | **AWAITING** | Install the CI artifact, long-press version text in Settings, paste output. |
| Installed macOS arm64/x64 and Linux apps | **AWAITING** | Testers to report. |

## C. Not tested anywhere

- Installed-app runtime behavior on WebView2, WKWebView and WebKitGTK.
- macOS/Linux installer launch, data folder permissions and uninstall behavior.
- Production-class backup/restore drill (Neon/Railway) — only local drill done.
- Real deployment of the web app (explicitly not performed).
- No native mobile app exists, so there are no mobile/device items.

## Release gates — all must be PASS before deploying or publishing

1. Backup/restore drill on **production-class Postgres** — NOT DONE (local PASS).
2. Manual web + privacy checks on both URLs — AWAITING.
3. Responsive web / PWA on a phone browser — AWAITING.
4. Windows installed-app Diagnostics output pasted — AWAITING.
5. macOS arm64/x64 and Linux tester results — AWAITING.
6. Draft release created from a `v*` tag with exactly five assets and checked sizes — NOT DONE.
7. Manual publish of the pre-release after verifying notes and assets — NOT DONE.
8. Web deployment by the owner (if desired) — NOT DONE.

**Current verdict: NOT READY for a public release or deployment.** Gates 1–8 remain open; CI build success alone is not enough.
