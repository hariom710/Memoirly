# Backup and restore drill

Private journal payloads in database backups are ciphertext; backups also contain account/authentication metadata and wrapped keys, not raw passwords or unwrapped KEK/DEK — but they do reveal which dates have entries and their sizes. Keep the stable OPAQUE setup and recovery credentials separately; a database backup alone cannot decrypt anything.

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

## Local daily-capable backup (script, not scheduled)

Set `DATABASE_URL` to your local database (the script refuses any non-localhost host), then run:

```powershell
pnpm db:backup
# BACKUP=C:\Users\Hp\memoirly-data\backups\memoirly-20261129-180000.dump
```

Every run writes a timestamped `pg_dump -Fc` file. The newest 7 stay in `backups\`; older dumps are **moved** to `backups\archive\` rather than deleted, so nothing is lost. Nothing is scheduled by this repo — run it yourself or add your own Windows Task Scheduler entry. To see what is archived and how much space it uses (listing only, no deletion), run `pnpm db:list-archive` and prune by hand when you choose.

Restore into a fresh local database:

```powershell
$env:DATABASE_URL='postgres://memoirly:memoirly@127.0.0.1:5433/memoirly'
psql "$env:DATABASE_URL" -c 'CREATE DATABASE memoirly_restore'
$env:RESTORE_URL='postgres://memoirly:memoirly@127.0.0.1:5433/memoirly_restore'
pg_restore --no-owner --clean --if-exists -d "$RESTORE_URL" "C:\Users\Hp\memoirly-data\backups\memoirly-20261129-180000.dump"
```

Then point a staging instance at `RESTORE_URL`, run `pnpm db:migrate` (idempotent), log in and decrypt an entry to prove the dump is usable. Do not restore over a database you still need.

## Lost or regenerated OPAQUE_SERVER_SETUP

At startup the API stores a SHA-256 fingerprint of `OPAQUE_SERVER_SETUP` in Postgres (only the hash — never the setup value). If the fingerprint changes while accounts exist, the API logs a loud error and production refuses to start unless `ALLOW_OPAQUE_SETUP_CHANGE=1` is deliberately set for one restart (that records the new hash so later starts are clean); every existing account would be unable to log in after such a change. The fallback file `C:\Users\Hp\memoirly-data\opaque-setup.sha256` (override with `OPAQUE_FINGERPRINT_FILE`) is only used when the database is unreachable.

Schedule backups (Neon has point-in-time recovery; still export a `pg_dump` periodically) and test a restore after every migration change. Never store the dump in the app repo.


## Desktop backups

Use encrypted export/import and verify restore into a fresh vault. Automatic desktop backups and retention are reported implemented; verify settings and platform behavior. Browser mode does not provide the same automatic file backup. See JOURNAL_V2.md for limits. Never confuse readable exports with encrypted backups.
