# Backup and restore drill

Backups contain **ciphertext only** — no password, no KEK/DEK, no plaintext — but they do reveal which dates have entries and their sizes. Keep the recovery key separately; a database backup alone cannot decrypt anything.

## Production backup (Neon / any Postgres)

```powershell
$env:DATABASE_URL='postgres://user:pass@host/memoirly?sslmode=require'
pg_dump "$env:DATABASE_URL" -Fc -f memoirly.backup
```

Restore into a fresh database:

```powershell
$env:RESTORE_URL='postgres://user:pass@host/memoirly_restore?sslmode=require'
pg_restore --no-owner --clean --if-exists -d "$RESTORE_URL" memoirly.backup
# or: psql "$env:RESTORE_URL" -c 'CREATE EXTENSION IF NOT EXISTS ...' if needed
```

Point a staging deployment at `RESTORE_URL`, run `pnpm db:migrate` (idempotent), then log in with an existing account and decrypt an entry. If that works, the backup is good.

## Local drill (executed 2026-11-29)

A known account and entry were created against the local database with `apps/api/scripts/backup-drill.ts prepare`, dumped with `pg_dump -Fc`, restored into a fresh `memoirly_restore` database, and `... verify` was run against the restored database. **Result (2026-11-29, local Postgres): `RESTORED_LOGIN=PASS DECRYPT=PASS`.** This proves the dump/restore path locally; it was not run against Neon.

Schedule backups (Neon has point-in-time recovery; still export a `pg_dump` periodically) and test a restore after every migration change. Never store the dump in the app repo.
