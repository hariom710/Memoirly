# Mobile local verification (no phone, no cloud)

## What was actually run

- `npx expo start --web --port 19006` with `EXPO_PUBLIC_API_URL=http://localhost:3000` → **HTTP 200**, HTML shell served. This verifies that screens/navigation/auth flow and the offline-outbox logic **can load on the web target**.
- `pnpm --filter @memoirly/mobile test` (Jest) → **13/13 pass**: auth flow, lock/unlock fallback, outbox ciphertext-only, conflict warning, Argon2id parameter mapping, shared vectors, diagnostics logic, API URL policy.

**This does NOT test native crypto, SecureStore, biometrics, or SQLite on a device.** The web target uses browser Web Crypto and mocks for native modules; Jest mocks the same modules. None of that is evidence of native correctness.

## What was disabled

- `expo-screen-capture`'s config plugin is **disabled for `--web` only** in `app.config.js` (its plugin entry in `app.json` was left untouched). Reason: under this pnpm layout the plugin loads `expo/build/Expo.fx`, which does not resolve, and web had no screen-capture protection to apply. Native builds keep the plugin.

## Native Argon2id decision (already implemented)

Checked: `react-native-sodium@0.4` (last modified 2022 — abandoned), `react-native-argon2@4` (docs still list RN ≤0.63), `@noble/hashes` (maintained but pure JS, not native), `libsodium-wrappers-sumo` (WASM reference). Chose **`react-native-libsodium@1.7.0`** (maintained Feb 2026, Expo dev-client support, native `crypto_pwhash` with `ALG_ARGON2ID13`). Our parameters fit libsodium exactly: **p=1** (fixed by libsodium), **16-byte salt**, `m=65536 KiB → 67108864 bytes`, `t=3` opslimit, 32-byte output, Argon2 v0x13. A Node test proves its WASM twin is byte-identical to hash-wasm; KATs cover Argon2id, HKDF and AES-256-GCM. KDF parameters, ciphertext format and AAD were not changed.

## Hidden Diagnostics screen (already implemented)

Settings → long-press **Memoirly v1.0.0** → Diagnostics. It runs on-device: Argon2id/HKDF/AES-GCM KATs, decryption of a web-produced fixture, 3× Argon2id benchmark at 64 MB/t=3/p=1 with min/median/max, device model + OS version, encrypt→SQLite→decrypt, and a SecureStore audit for plaintext/password/raw keys. Output is copyable. If median >3 s or it crashes, it prints a STOP message and **does not lower parameters**. Nothing has been run on a device — output must be pasted back before any PASS claim.

## Getting the phone onto the API over Wi-Fi (dev only)

1. Find your PC's LAN IP:
   ```powershell
   Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -like '192.168.*' -or $_.IPAddress -like '10.*' } | Select-Object -ExpandProperty IPAddress
   ```
2. Edit `apps/mobile/eas.json` development profile `EXPO_PUBLIC_API_URL` to `http://<that-ip>:3000`. Keep `DEV_CLEARTEXT=1` in the **development profile only**; preview/production stay HTTPS-only.
3. Windows Firewall → **Windows Defender Firewall → Advanced settings → Inbound Rules → New Rule → Port → TCP 3000 → Allow → check Private only**, uncheck Domain/Public.
4. Phone and PC must be on the same private Wi-Fi. The API must be running (`pnpm dev` or `NODE_ENV=production pnpm --filter @memoirly/api start`).

## Why native phone testing was skipped

You chose **skip native for now**. Expo Go cannot run our custom native crypto modules, so a real phone needs a locally built development client. With Docker unavailable and cloud EAS builds disallowed, that requires Android Studio/SDK/JDK plus Gradle caches: roughly **8–14 GB** of disk. Nothing was installed. Therefore: native crypto, SecureStore, biometrics, SQLite, auto-lock on background, app-switcher hiding and the Diagnostics screen are **NOT TESTED on a device**.

## Still unverified

Everything above that says "on-device": Argon2id benchmark numbers, native KATs, web-fixture decrypt on the phone, SQLite round trip, SecureStore audit, biometric fallback, and all Maestro flows. No claims are made until you paste real output.
