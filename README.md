# Memoirly

**Your memories. Your privacy.**

Your memories deserve a private place. Capture your thoughts, preserve your memories and keep your personal world yours. Memoirly is a privacy-first journaling app: all encryption happens in your browser, and the server only ever stores ciphertext.

## How it works

- **One deployable unit.** In production a single Node container serves both the React SPA and the Fastify API on one origin, so cookies stay `SameSite=Strict; Secure` and no CORS is needed.
- **In development**, Vite (`:5173`) serves the SPA and proxies `/api` to the API (`:3000`). The browser still sees one origin.
- **Crypto stays client-side.** Argon2id derives a KEK, which wraps a random DEK. A recovery key also wraps the DEK. AES-256-GCM subkeys are derived with HKDF for content, food and metadata. The password never reaches the server (OPAQUE).
- **The server sees metadata** — which dates have entries, ciphertext sizes and timestamps. Encrypting dates would break calendar queries, so this is an accepted trade-off.

## Stack

TypeScript end to end: React + Vite, TanStack Query, Zustand, React Hook Form + Zod, Tailwind + Radix, react-day-picker, Web Crypto in a Web Worker, Fastify + Drizzle + PostgreSQL, OPAQUE auth, Vitest + Playwright.

## Local development

```bash
pnpm install
cp .env.example .env
pnpm --filter @memoirly/api gen:setup   # paste output into OPAQUE_SERVER_SETUP
docker compose up -d db                 # persistent Postgres on :5432
pnpm db:migrate
pnpm dev                                # web :5173, API :3000
```

`OPAQUE_SERVER_SETUP` must stay stable: changing it invalidates every existing account.

## Docker (single container)

```bash
docker compose up --build               # Postgres + the Memoirly container on :3000
```

`db` uses a named volume (`memoirly_pgdata`), so entries survive container restarts. `app` runs migrations before starting the server. The image builds the web app and API, installs production dependencies only, runs as a non-root user and exposes one port. `PORT` is read from the environment; `/health` is the container health check.

## Production / any PostgreSQL

`DATABASE_URL` is the only database setting. For Neon, copy the pooled connection string from the Neon dashboard and convert `postgres://` to `postgresql://` if your driver requires it (postgres.js accepts both). For a self-hosted Postgres, use `postgres://user:password@host:5432/memoirly`.

Migrations are a **separate command that must run before the server starts**:

```bash
pnpm db:migrate      # uses DATABASE_URL from .env
pnpm --filter @memoirly/api start
```

In a container or CI, run `node --import tsx apps/api/src/db/migrate.ts` as a deploy step/job, then start the image. Deployment checklist:

1. Provision PostgreSQL and set `DATABASE_URL`.
2. Run the migration command once against that database.
3. Deploy with a stable `OPAQUE_SERVER_SETUP`, `SESSION_SECRET` (32+ random bytes), `PORT` and `NODE_ENV=production`.
4. Terminate TLS at the host/load balancer; the app emits HSTS when `NODE_ENV=production`.

## Environment variables

| Variable | Required | Notes |
|---|---|---|
| `DATABASE_URL` | yes | The only database setting. `postgres://user:pass@host:5432/memoirly`. |
| `OPAQUE_SERVER_SETUP` | yes | Generate once with `pnpm --filter @memoirly/api gen:setup`; never rotate it casually. |
| `SESSION_SECRET` | yes | 32+ random characters. |
| `PORT` | no | Defaults to `3000`. |
| `NODE_ENV` | no | `development` or `production`. |

## Backups

Use `pg_dump "$DATABASE_URL" -Fc -f memoirly.backup`. Backups contain **ciphertext only** — no key material and no passwords — but they do reveal which dates have entries and their sizes. Keep the recovery key separately; a database backup alone cannot decrypt anything.

> **Disposable local cluster:** a throwaway Postgres was used on port `5433` during development (`%TEMP%/opencode/memoirly-pgdata`). It is not durable. `docker compose` uses a persistent named volume on `5432` instead — use that for anything you want to keep.

## Tests

```bash
pnpm typecheck
pnpm test          # crypto + API + web unit tests (needs a Postgres; override with TEST_DATABASE_URL)
pnpm --filter @memoirly/web e2e   # Playwright, against the single-origin production build
```
