# Security checklist

Evidence for each item is the automated test named below; run `pnpm test` in `apps/api` to reproduce. Manual items are for you to confirm before the gate can say READY.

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
| `pnpm audit --prod` | PASS (documented) | 4 moderate advisories (glob, minimatch), 0 high/critical; dev-tooling transitive paths | Decide whether to force-upgrade dev tooling later |

Known, accepted risks (not fixed): a stranger can still slow an account globally by repeatedly failing (the per-account delay is capped at 3 s and never hard-locks); the account-wide control is intentionally a delay, not a lock. See READY_GATE.md for release gates.
