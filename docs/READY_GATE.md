# Ready-to-deploy gate

Nothing here is a deploy approval. **Do not deploy until every release gate below is PASS.**
The native mobile app has been permanently removed; only Web, Windows, macOS and Linux remain.

## A. Historical evidence (rerun on release candidate)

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
| Manual web checklist items 1–14 on both `:5173` and `:3000` | **AWAITING** | web checklist below; machine-probed earlier, but click through again after the export/import change. |
| Local desktop checklist on `http://localhost:4174` | **AWAITING** | local checklist below. |
| Responsive web in a phone browser / PWA install | **AWAITING** | phone browser checklist below; this is the **web app on a phone**, not a native app. No `adb` or phone output yet. |
| Cross-client checklist 1–6 with two web profiles | **WEB PASS, HUMAN CONFIRMATION AWAITING** | cross-client checklist below. |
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
6. Draft release created from a `v*` tag with exactly four assets and checked sizes — NOT DONE.
7. Manual publish after verifying notes and assets — owner action, not a pre-publication test.
8. Web deployment by the owner (if desired) — separate owner action.

**Current verdict: NOT READY for a public release or deployment.** Pre-publication checks remain open; CI build success alone is not enough.


## Manual web checklist

Historical UI labels and colors below are illustrative; verify current equivalent behavior. Use disposable test accounts and synthetic entries. Never expose real credentials or recovery keys in reports.

Run this at **http://localhost:5173** (dev) and repeat the key parts at **http://localhost:3000** (production-style single origin, API serves the built SPA). Start both with `pnpm db:start` then `pnpm dev`; for the production-style URL stop `pnpm dev` and run `$env:NODE_ENV="production"; pnpm --filter @memoirly/api start`.

What to see / what counts as a failure is listed for each step.

1. **Register** — open `/register`, choose a username and a 12+ character password. **See:** a "Save your recovery key" screen. **Fail:** any error toast, or landing on login without the key screen.
2. **Save recovery key** — copy the base32 key somewhere safe, then click **I saved it — go to login** (there is no checkbox). **See:** login form. **Fail:** the key cannot be copied or the button does nothing.
3. **Write diary + food** — log in, fill **Diary entry** and **Food log** for today. **See:** after ~0.8 s the status returns to `Autosaves 0.8s after you stop typing.` **Fail:** `Saved offline`, a warning, or text disappears.
4. **Calendar mark** — look at today's day cell. **See:** it has the lavender "written" modifier. **Fail:** still red/empty.
5. **Edit + autosave** — change one word and wait. **See:** status returns to the autosave hint; log out and back in and the edit persists. A **reload ends the in-memory session by design** — re-login after reloading. **Fail:** old text returns.
6. **Logout / login** — click **Log out**, then sign in again. **See:** the same entry text. **Fail:** plaintext shown while logged out, or login fails.
7. **Wrong password** — log out, try the wrong password. **See:** "Incorrect username or password". **Fail:** login succeeds, or a different/blank error.
8. **Change password** — Settings → enter current + new password → **Change password**. **See:** "Password changed…". Log out and log in with the **new** password; entry still decrypts. **Fail:** new password rejected or entry unreadable.
9. **Recovery-key login** — log out, open `/recovery`, enter username + saved key. **See:** diary entry decrypts. **Fail:** "Incorrect username or recovery key".
10. **Auto-lock** — leave the tab idle past the timeout (15 min by default) or switch away and back. **See:** login/unlock screen, no diary text visible. **Fail:** diary stays readable.
11. **Export backup** — Settings → **Export memoir**. **See:** a downloaded `memoirly-<user>-encrypted.json` containing ciphertext and wrapped keys, with no diary text in the file. **Fail:** no download, empty file, or readable diary text inside. The separate **Export as readable text** button produces plaintext JSON and carries a warning — avoid it unless you need a human-readable copy.
12. **Import it back** — in a fresh account open Settings → **Backup file** → choose the encrypted file from step 11. **See:** a preview such as `1 to add`; enter the source account's password (or recovery key) and click **Import entries**; the entry decrypts on the Diary page. **Fail:** the file is rejected, the preview is wrong, a newer saved entry is overwritten instead of skipped, or a conflict is not offered for resolution. This is the web equivalent of the API drill in [BACKUP_RESTORE.md](BACKUP_RESTORE.md).

### Privacy check (DevTools, both URLs)

13. **Network** — open DevTools → Network, perform register/login/write/read. **See:** no request body contains your diary text or password. `/api/auth/*` bodies contain OPAQUE messages only; `/api/entries/*` bodies contain base64url ciphertext. **Fail:** plaintext or a password field appears in any request/response body.
14. **Application** — DevTools → Application → Cookies / Local Storage / IndexedDB. **See:** cookies hold the session id and CSRF token only; IndexedDB holds ciphertext in the outbox. **Fail:** any plaintext, password, KEK/DEK, or raw CryptoKey material is visible.

Record PASS/FAIL per item for both URLs and paste the result back. Do not mark anything PASS you did not click through.

## Local manual checklist

Run the desktop dev build: `pnpm --filter @memoirly/web build:local && pnpm --filter @memoirly/web preview:local`, then open **http://localhost:4174**. Expected results:

| # | Action | Expected |
|---|---|---|
| 1 | First open | "Create a local vault" screen; no username field anywhere |
| 2 | Try a password under 12 characters | Create button stays disabled; strength hint says "too short" |
| 3 | Create vault | Recovery key appears once; cannot continue until it is re-entered exactly |
| 4 | Write diary + food for a date | Status goes Saving… then Saved |
| 5 | Open DevTools Network, use the app for a minute | Zero `/api/` requests and zero external hosts |
| 6 | Lock and unlock with password | Same entry appears after selecting the same date |
| 7 | Reload the page | Locked screen; data still there after unlock |
| 8 | Unlock with the recovery key | Same entry decrypts (after changing the password if you did that first) |
| 9 | Change password then try the old password | Old password rejected; new password works; entries unchanged |
| 10 | Export encrypted backup | File contains `formatVersion:1` and no diary text |
| 11 | Using a disposable test vault only, delete it, create a fresh one, import that backup with the backup password | Preview shows added/changed/skipped; after import the entry decrypts |
| 12 | Export readable text | Plaintext file appears with the warning; treat it as sensitive |
| 13 | Idle past the chosen auto-lock time, and switch tabs | Vault locks both times |
| 14 | Long-press version text in Settings | Diagnostics shows Argon2id KAT PASS, HKDF/AES-GCM PASS, storage PASS, VaultStore contract PASS, and a median under 3 s |
| 15 | If median > 3 s | Report it; **do not lower KDF parameters** |

Automated coverage: item 1–14 are exercised by `apps/web/e2e-local/local.spec.ts` except idle timing and the human inspection of warnings. Mark PASS here only after you personally click through.


## Cross-client web checklist

The native mobile app has been permanently removed. The second client here means a second independent browser profile; desktop does not sync with web. Do not claim cross-client web behavior from a single browser profile.

| # | Check | Expected |
|---|---|---|
| 1 | Register in one browser profile, open `http://localhost:5173` in a second profile, log in with the same username/password | Same account, no entries yet |
| 2 | A writes an entry; B reloads/logs in | B decrypts the same sentence |
| 3 | B appends a line; A reloads/logs in | A sees both sentences |
| 4 | Change password in A; B logs in with the new password | B decrypts entries |
| 5 | Recovery-key login on B | Entries decrypt |
| 6 | B offline edit, A edits same day, B reconnects | Conflict warning appears, B keeps local text, all three resolutions work, outbox empty afterward |

Automated equivalents pass in `apps/web/e2e/` against the real API and in `apps/web/e2e-local/` for the local vault. Those do not prove a human clicking through two independent clients, so mark PASS here only after doing it yourself.


## Phone browser checklist

## The constraint

Service workers (PWA install) and `crypto.subtle` require a **secure context**: HTTPS or `localhost`. A phone's `localhost` is the phone itself, not your PC, and plain `http://192.168.x.x:5173` is **not** a secure context. So:

- Over LAN HTTP the page may load, but Web Crypto will be unavailable and the entry cannot be decrypted. **Do not mark crypto PASS this way.**
- PWA install will not be offered over LAN HTTP.

Two local-only workarounds follow. Neither weakens production settings.

## Option A — adb reverse (lightest, recommended)

Requires only `platform-tools` (adb, roughly 10 MB) — **not** Android Studio or an emulator. Nothing has been installed for you.

```powershell
# Start the web app on the PC
# Run from repository root
pnpm db:start
pnpm dev                       # web on :5173, API on :3000

# With the phone connected by USB and USB debugging enabled:
adb reverse tcp:5173 tcp:5173
adb reverse tcp:3000 tcp:3000
```

On the phone, open **http://localhost:5173** in Chrome. Because the origin is `localhost`, it is a secure context: Web Crypto, the service worker and PWA install all work, while traffic is tunneled to your PC.

To install as a PWA: Chrome menu → **Install app** / **Add to Home screen**. Open the installed app and confirm it launches standalone.

Repeat at **http://localhost:3000** for the production-style single origin (start it with `NODE_ENV=production pnpm --filter @memoirly/api start` after stopping `pnpm dev`).

## Option B — LAN IP (limited)

1. Find your PC IP:
   ```powershell
   Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -like '192.168.*' -or $_.IPAddress -like '10.*' } | Select-Object -ExpandProperty IPAddress
   ```
2. Start Vite with `--host 0.0.0.0` (already default in the `apps/web` script), allow TCP 5173 in Windows Firewall **for Private networks only**. This tests the responsive **web app in a phone browser** — there is no native mobile app and no `apps/mobile` directory.
3. Open `http://<PC-IP>:5173` on the phone. Expect layout/navigation to load but **crypto to fail**. This proves only reachability, not correctness.

## What to report back

- Which option you used.
- Whether the PWA installed.
- Whether an entry encrypted on the PC decrypts in the phone browser (Option A only).
- Any console errors, pasted verbatim.

No device result has been provided yet, so nothing here is marked PASS.


## Current release candidate

Not verified. Latest Phase 4C report is partial and unpushed. Re-run full gates on exact commit; confirm installed-app behavior, production-class restore and CI. Do not treat historical PASS as current PASS.
