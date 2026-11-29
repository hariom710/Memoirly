# Deploy to Railway (single container + Neon Postgres)

Run these yourself — I have no Railway/Neon account. Keep `OPAQUE_SERVER_SETUP` stable forever; changing it invalidates every account.

## 1. Create the project and database

1. Sign up at https://railway.com and create a new project.
2. **New → Database → Add PostgreSQL**. Railway provisions a Postgres service.
3. Open that Postgres service → **Variables** → copy `DATABASE_URL`.
4. Create a Neon database at https://neon.tech, copy its pooled `postgres://…` connection string, and use **that** as `DATABASE_URL` if you prefer Neon (the user chose Neon). Railway's own Postgres works identically.

## 2. Generate the stable OPAQUE setup locally

```powershell
cd D:\projets\encripted-daily-dairy
pnpm --filter @memoirly/api gen:setup
```

Copy the printed value. Store it in a password manager — it must never change.

## 3. Deploy the app service

1. **New → GitHub Repo** → select this repository. Railway detects the root `Dockerfile`.
2. In the new service's **Variables**, add:

| Variable | Value |
|---|---|
| `DATABASE_URL` | the Neon/Railway Postgres URL |
| `OPAQUE_SERVER_SETUP` | the value from step 2 |
| `SESSION_SECRET` | 32+ random characters (HMAC key for session hashes) |
| `NODE_ENV` | `production` |
| `PORT` | `3000` |
| `STATE_STORE` | `postgres` |

3. **Settings → Health Check Path**: `/health`. The Dockerfile also has a `HEALTHCHECK` on `/health`.
4. **Settings → Domains → Generate Domain**. Railway terminates TLS and gives you an `https://` URL. The app emits HSTS because `NODE_ENV=production`. Do not enable cleartext HTTP anywhere.

## 4. Run migrations as a separate deploy step

Migrations must run **before** the new container serves traffic. With the Railway CLI:

```powershell
npm install -g @railway/cli
railway login
railway link                      # choose the project + app service
railway run -- pnpm db:migrate    # runs with the service's DATABASE_URL
railway up                        # deploy the image
```

For CI, do the same two commands with a `RAILWAY_TOKEN` secret:

```powershell
railway run -- pnpm db:migrate
railway up --ci
```

## 5. Point the mobile app at it

Edit `apps/mobile/eas.json`, replacing the blocking sentinel `SET_EXPO_PUBLIC_API_URL_BEFORE_BUILD` in `preview` and `production` with your Railway HTTPS domain. The sentinel is deliberate: a release build against it points at an invalid URL and cannot ship by accident. `eas.json` has no comment field in the EAS config schema, so this explanation lives here rather than in that file. Then:

```powershell
cd apps/mobile
eas build --profile production --platform android
```

The mobile app throws at startup if `EXPO_PUBLIC_ENV` is not `development` and the URL is not HTTPS, so a cleartext production build cannot ship.

## 5b. Proxy trust and the OPAQUE setup

Behind **one** reverse proxy (Railway's TLS terminator), set `TRUST_PROXY_HOPS=1` so per-IP throttling and rate limits use the real client IP. With `0` (the default) forwarded headers are ignored and every request appears to come from the proxy. A comma-separated list of trusted proxy addresses is also accepted; the startup log prints the active value. Do not enable this if the API is directly reachable, or clients can spoof `X-Forwarded-For`.

`OPAQUE_SERVER_SETUP` must stay stable: its fingerprint is stored in Postgres, and production refuses to start if it changes (all existing accounts would become unable to log in). Only if you accept that consequence set `ALLOW_OPAQUE_SETUP_CHANGE=1` for one restart — that restart records the new fingerprint, so later starts are clean. The local file at `C:\Users\Hp\memoirly-data\opaque-setup.sha256` is only a fallback when the database is unreachable. Do not enable proxy trust if the API is directly reachable, or clients can spoof `X-Forwarded-For`.

## 6. Verify

```powershell
curl https://<your-domain>/health          # {"ok":true}
curl -I https://<your-domain>/              # strict CSP + HSTS headers
```

Then use the app: register, write an entry, log out, log in, decrypt. Run the on-device Diagnostics screen and paste the output back for review.
