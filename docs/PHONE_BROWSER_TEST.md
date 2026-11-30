# Phone browser test of the web app (no big install)

## The constraint

Service workers (PWA install) and `crypto.subtle` require a **secure context**: HTTPS or `localhost`. A phone's `localhost` is the phone itself, not your PC, and plain `http://192.168.x.x:5173` is **not** a secure context. So:

- Over LAN HTTP the page may load, but Web Crypto will be unavailable and the entry cannot be decrypted. **Do not mark crypto PASS this way.**
- PWA install will not be offered over LAN HTTP.

Two local-only workarounds follow. Neither weakens production settings.

## Option A — adb reverse (lightest, recommended)

Requires only `platform-tools` (adb, roughly 10 MB) — **not** Android Studio or an emulator. Nothing has been installed for you.

```powershell
# Start the web app on the PC
cd D:\projets\encripted-daily-dairy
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
