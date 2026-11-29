# Ready-to-deploy gate

Nothing here is a deploy approval. **Do not deploy until every release gate below is PASS.**
Verdict is kept **NOT READY** until you personally mark the manual and device items PASS.

## A. Verified by real runs on this machine (latest: commits `4007947`…`6112633`, final push pending)

| Item | Status | Evidence |
|---|---|---|
| Typecheck, lint, production build (incl. PWA service worker) | PASS | `pnpm typecheck`, `pnpm lint`, `pnpm build` |
| Crypto unit + vectors (Argon2id, HKDF, AES-GCM, wrong password, tamper, rewrap) | PASS | Vitest 14/14 |
| API integration + security: bearer sessions, refresh rotation/reuse, StateStore memory/Postgres/Redis, web cookies, config guards, CSRF, headers, input caps, log redaction, password-change revocation, per-client throttle, 50-request atomic limiter, explicit proxy trust, DB-backed OPAQUE fingerprint | PASS | Vitest 50/50; details in [SECURITY_CHECKLIST.md](SECURITY_CHECKLIST.md) |
| Web unit + PWA vector, dirty-draft rule, outbox state machine, backup validation/preview | PASS | Vitest 20/20 |
| Mobile logic (auth, lock/unlock, outbox ciphertext-only, conflict, vectors, diagnostics, URL policy) | PASS | Jest 13/13 |
| Web E2E on production-style single origin: register → recovery key → write → logout → login → decrypt → change password → login → recovery-key login → conflict → offline sync → encrypted export/import | PASS | Playwright 16/16 |
| **Real offline-conflict path**: two browser contexts, B offline + A online + reconnect, refetch must not wipe B's draft, both versions shown, Keep mine / Use server / Keep both, outbox empty, conflict survives reload, encrypted pending rows retry after re-login | PASS | `apps/web/e2e/offline-conflict.spec.ts` (6 tests) + real two-context probe on `:3000` (6/6) |
| **Encrypted backup**: export ciphertext + wrapped keys, import into a fresh account, tampered / wrong-format / oversized rejected, readable export stays behind an explicit warning | PASS | `apps/web/e2e/backup-import.spec.ts` (4 tests) + backup unit tests |
| Local environment (DB reachable, 5/5 migrations, env vars, OPAQUE setup present, `/health`, web) | PASS | `pnpm check:local` 12/12 |
| Backup/restore drill on **local** Postgres (fresh dump → restore DB → login + decrypt) | PASS | `RESTORED_LOGIN=PASS DECRYPT=PASS`; re-running `prepare` with an existing username now fails clearly |
| Docker smoke test | PASS (previous commit only) | GitHub Actions at push `997903c`; **not local — Docker is absent**. The newer push has not been confirmed by you yet |
| Expo web target serves HTTP 200 | PASS | `expo start --web`, HTTP 200 (re-run after the mobile decision doc) |
| Local backup script (`pnpm db:backup`) | PASS | timestamped `pg_dump` written to `C:\Users\Hp\memoirly-data\backups`, older dumps moved (not deleted); not scheduled |
| Mobile decision document | PASS (documentation) | [MOBILE_NEXT_STEPS.md](MOBILE_NEXT_STEPS.md) describes EAS, local Android (~8–14 GB) and skipping — none started |

Clean-environment proof: `.env` moved aside, fresh database, API suite run three times → 40/40 each (13.92/13.44/13.28 s) at that stage.

CI / Mobile / Docker smoke were confirmed green by you on `abe0cd0`. The newer commits are **not pushed yet**; their GitHub results must be confirmed after the final push.

## B. Waiting for your manual check (do not mark PASS for you)

| Item | Status | Where |
|---|---|---|
| Manual web checklist items 1–14 on **both** `:5173` and `:3000` | **AWAITING** | [WEB_MANUAL_CHECKLIST.md](WEB_MANUAL_CHECKLIST.md). Machine-probed 14/14 on both URLs earlier, but that was **before** the export/import change — please click through again, especially items 11 and 12. |
| Item 12 — import an encrypted backup into a fresh account in the UI | **AWAITING** (automated PASS) | Automated round trip PASS; your own eyes on the preview/confirm flow still needed. |
| Phone browser / PWA install via `adb reverse` | **AWAITING** | [PHONE_BROWSER_TEST.md](PHONE_BROWSER_TEST.md) — no `adb`, no connected phone. |
| Cross-client checklist 1–6 | **WEB PASS, PHONE AWAITING** | [CROSS_CLIENT_CHECKLIST.md](CROSS_CLIENT_CHECKLIST.md). Items 1–5 PASS on both origins earlier; item 6 PASS on `:3000` **after** the fix (it FAILED before it). No phone output pasted. |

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

Reason: native phone testing needs a locally built development client (~8–14 GB of Android SDK/JDK/Gradle disk), which you explicitly declined. No on-device output has been pasted, so no phone functionality is claimed.

## Release gates — all must be PASS before deploying

1. Backup/restore drill on the **actual production-class Postgres** — NOT DONE (local PASS; Neon not done).
2. Recovery-key login on both clients — web automated PASS; phone NOT TESTED.
3. Password change on one client, login on the other — web automated PASS; phone NOT TESTED.
4. Cross-client decrypt both directions — web automated PASS; phone NOT TESTED.
5. Argon2id benchmark median ≤3 s on a low-end Android — NOT TESTED.
6. Manual web + privacy checks on both URLs — AWAITING.
7. On-device Diagnostics output pasted and all KATs PASS — NOT TESTED.
8. Confirm **CI / check**, **Mobile / check** and **Docker smoke test** are green on GitHub for the newest commit — AWAITING YOUR PASTE (push is done; Docker smoke is a manual `workflow_dispatch` run).

**Current verdict: NOT READY TO DEPLOY.** Sections B and C and gates 1 and 8 remain open.
