# Ready-to-deploy gate

Nothing here is a deploy approval. **Do not deploy until every release gate below is PASS.**

## A. Verified in automated tests (this machine / CI)

| Item | Status | Evidence |
|---|---|---|
| Typecheck, lint, production build | PASS | `pnpm typecheck`, `pnpm lint`, `pnpm build` |
| Crypto unit + vectors (Argon2id, HKDF, AES-GCM, wrong password, tamper, rewrap) | PASS | Vitest 14/14 |
| API integration (bearer sessions, refresh rotation/reuse, lockout, StateStore memory/Postgres/Redis, web cookie flow) | PASS | Vitest 24/24 |
| Web unit + PWA vector | PASS | Vitest 4/4 |
| Mobile logic (auth, lock/unlock, outbox ciphertext-only, conflict, vectors, diagnostics, URL policy) | PASS | Jest 13/13 |
| Web E2E on production-style single origin: register → recovery key → write → logout → login → decrypt → change password → login → recovery-key login → conflict → offline sync | PASS | Playwright 6/6 |
| Local environment (DB reachable, migrations, env vars, OPAQUE setup, `/health`, web) | PASS | `pnpm check:local` |
| Backup/restore drill on **local** Postgres | PASS | `RESTORED_LOGIN=PASS DECRYPT=PASS` |
| Docker smoke test | PASS | GitHub Actions run (not local — Docker is absent here) |
| Expo web target serves HTTP 200 | PASS | `expo start --web`, HTTP 200 |

## B. Verified by you manually (waiting for your confirmation)

| Item | Status | Where |
|---|---|---|
| Manual web checklist (register, save key, write diary+food, calendar mark, autosave, logout/login, wrong password, change password, recovery login, auto-lock, export/privacy check) | **AWAITING** | [WEB_MANUAL_CHECKLIST.md](WEB_MANUAL_CHECKLIST.md) |
| Web import-back of backup | **N/A — not implemented in web UI** | same checklist, item 12 |
| Phone browser / PWA install via `adb reverse` | **AWAITING** | [PHONE_BROWSER_TEST.md](PHONE_BROWSER_TEST.md) |
| Cross-client register/write/decrypt/change-password/conflict | **WEB ONLY SO FAR** | [CROSS_CLIENT_CHECKLIST.md](CROSS_CLIENT_CHECKLIST.md) |

## C. Not verified on a device

| Item | Status |
|---|---|
| Native Argon2id KATs and byte identity on phone | **NOT TESTED** |
| Argon2id benchmark (median ≤3 s at 64 MB/t=3/p=1) | **NOT TESTED** |
| Web-fixture decryption on phone | **NOT TESTED** |
| SecureStore audit / no plaintext at rest on phone | **NOT TESTED** |
| Biometrics and enrolment-change fallback | **NOT TESTED** |
| SQLite round trip on phone | **NOT TESTED** |
| Auto-lock on background / hidden app-switcher preview | **NOT TESTED** |
| Maestro flows on a connected device | **NOT TESTED** |

Reason: native phone testing needs a locally built development client (~8–14 GB of Android SDK/JDK/Gradle disk) which you explicitly declined for now. No phone output has been pasted.

## Release gates — all must be PASS before deploying

1. Backup/restore drill on the **actual production-class Postgres** (local drill PASS; Neon not done).
2. Recovery-key login on both clients (web automated PASS; phone NOT TESTED).
3. Password change on one client, login on the other (web automated PASS; phone NOT TESTED).
4. Cross-client decrypt both directions (WEB ONLY SO FAR).
5. Argon2id benchmark median ≤3 s on a low-end Android (NOT TESTED).
6. Manual web + privacy checks on both URLs (AWAITING).
7. On-device Diagnostics output pasted and all KATs PASS (NOT TESTED).

**Current verdict: NOT READY TO DEPLOY.** Items in section B and C are open.
