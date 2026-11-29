# Running Memoirly on a real phone

Everything below is copy-pasteable. **"You"** means commands only you can run (your Expo account, your credentials, your phone). **"Me"** means I can run them in this workspace. Nothing here claims a device test passed — you must paste the on-device Diagnostics output back before that claim can be made.

## 0. What I have already done (me)

- Scaffolded the Expo app, native crypto provider, screens, and Diagnostics screen.
- Added `eas.json` profiles (`development`, `preview`, `production`), a dev-only Android cleartext config, and production HTTPS enforcement in `src/lib/api.ts`.
- Ran `pnpm install`, `pnpm typecheck`, `pnpm lint`, and all Jest/Vitest/Playwright suites successfully in Node.

## 1. Create the Expo / EAS account (you)

1. Sign up at https://expo.dev/signup.
2. Verify your email.
3. Install EAS CLI on your machine:

```powershell
npm install -g eas-cli
eas login
```

`eas login` opens a browser and asks for the account you just created.

## 2. Configure the project (you)

```powershell
cd D:\projets\encripted-daily-dairy\apps\mobile
eas build:configure
```

Choose the existing project when asked (the `slug` is `memoirly`), or create a new one on your Expo account.

## 3. Point the app at your API (you)

A phone cannot reach `localhost` on your PC. Pick one:

### Option A — your PC's LAN IP, HTTP, development only

Find your PC's LAN address:

```powershell
Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -like '192.168.*' -or $_.IPAddress -like '10.*' } | Select-Object -ExpandProperty IPAddress
```

On macOS: `ipconfig getifaddr en0`. On Linux: `hostname -I`.

Edit `apps/mobile/eas.json` and replace `192.168.1.10` with that address:

```json
"EXPO_PUBLIC_API_URL": "http://192.168.1.10:3000"
```

The `development` profile also sets `DEV_CLEARTEXT=1`, which includes `apps/mobile/android/network_security_config.xml` **only in development builds**. Preview and production builds do not include it and reject HTTP.

### Option B — a deployed HTTPS URL

Deploy the API first (see the main README), then set in `eas.json` for every profile:

```json
"EXPO_PUBLIC_API_URL": "https://your-api.example.com"
```

Cleartext is not needed and is not enabled in those builds.

## 4. Start the API so the phone can reach it (you)

```powershell
cd D:\projets\encripted-daily-dairy
pnpm install
pnpm --filter @memoirly/api gen:setup   # only if .env has no OPAQUE_SERVER_SETUP
docker compose up -d
pnpm db:migrate
pnpm --filter @memoirly/api start
```

The API listens on `0.0.0.0:3000`. Allow inbound TCP 3000 through Windows Firewall, and keep the phone on the same Wi-Fi. Check `http://<your-LAN-IP>:3000/health` from the phone's browser returns `{"ok":true}`.

## 5. Build the Android development client (you)

```powershell
cd D:\projets\encripted-daily-dairy\apps\mobile
eas build --profile development --platform android
```

EAS prints a build page with an APK download link and QR code.

## 6. Install the APK (you)

- Open the EAS build page on your phone, download the APK, and allow "Install unknown apps" when prompted; or
- with the phone connected by USB and `adb` installed:

```powershell
adb install path\to\memoirly-dev.apk
```

Launch **Memoirly**. It should show the login screen and reach the API.

## 7. Run the on-device self-test (you)

In the app: **Settings → long-press "Memoirly v1.0.0" → Diagnostics → enter your password only for the audit → Run on-device self-test → Copy results.**

Paste the copied text back to me. **I will not claim any device check passed until you do.** If `ARGON2ID_BENCHMARK=STOP` or the benchmark action appears, do not lower the KDF parameters — send me the output and I will give you the options.

## iOS (you)

iOS development clients require an Apple Developer account and a provisioned device. After `eas build --profile development --platform ios`, install via the EAS QR code. The same `EXPO_PUBLIC_API_URL` rules apply; cleartext HTTP additionally needs an ATS exception, so prefer Option B on iOS.

## Command ownership summary

| Command | Who runs it |
|---|---|
| `pnpm install`, `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build` | me (and you, to verify) |
| `pnpm db:migrate`, `pnpm --filter @memoirly/api start`, `docker compose up -d` | me locally / you on your machine |
| `eas login`, `eas build:configure`, `eas build --profile development --platform android` | **you** (your credentials) |
| APK install and all device tests | **you** (I have no phone or EAS credentials) |
| Pasting Diagnostics output back | **you** |
