# Mobile next steps (nothing here has been started)

The web app and API are verified locally. **No phone or native build has been tested.** Pick one of the three options below. All commands are to be run by you, by hand, on this machine or on Expo's servers — this repository does not start any of them.

Common prerequisite for (a) and (b): an Expo account (`expo login`) and an Android device with USB debugging enabled. The API must be reachable from the phone; for a local build use `adb reverse tcp:3000 tcp:3000` and leave the API running on port 3000 (development profile in `apps/mobile/eas.json` uses `http://192.168.1.10:3000`; adjust that LAN IP or the reverse tunnel to match your machine).

## (a) Expo cloud build (EAS) — recommended if you want a device test without installing an SDK

**Steps**
1. Replace `SET_EXPO_PUBLIC_API_URL_BEFORE_BUILD` in `preview` and `production` in `apps/mobile/eas.json` with your real HTTPS API URL (see [DEPLOY_RAILWAY.md](DEPLOY_RAILWAY.md)). Leave the `development` profile pointing at your LAN/dev URL.
2. `cd apps/mobile && npm install -g eas-cli && eas login && eas build:configure` if prompted.
3. `eas build --profile development --platform android` (a development client needed for local diagnostics), then install the resulting APK on the phone (`eas build:view <build-id>` gives the URL; scan the QR or use `adb install`).
4. Start the dev server: `pnpm --filter @memoirly/mobile start --dev-client`, point the phone at it, then run the on-device Diagnostics screen and paste its output back.
5. Only later, if you decide to ship: `eas build --profile production --platform android`. Do not submit to any store without an explicit decision.

**Cost / risk:** no local Android SDK, so near-zero local disk; Expo's free tier has a limited monthly build quota (check current pricing). Your source is uploaded to Expo's servers; credentials/signing live there. A cloud build still needs a physical phone for the device tests. **Proves:** the native bundle and `react-native-libsodium` compile, the app installs and launches, and — once you paste Diagnostics output — native Argon2id KATs, benchmark ≤3 s, SecureStore, biometrics, SQLite and the in-app auth flows on real hardware. It does not prove the phone-browser/PWA path.

## (b) Local Android build with Android Studio — full control, largest footprint

**Steps**
1. Install Android Studio, Android SDK Platform 35/36 + build-tools, JDK 17, and accept SDK licenses (`sdkmanager --licenses`); enable USB debugging on the phone and connect it.
2. Set `ANDROID_HOME`/`JAVA_HOME`, verify `adb devices` shows the phone.
3. `cd apps/mobile && pnpm exec expo run:android --device` (builds a development client locally with Gradle).
4. `adb reverse tcp:3000 tcp:3000` while the API runs on port 3000, then `pnpm --filter @memoirly/mobile start --dev-client` and open the app on the phone.
5. Run the same on-device Diagnostics and paste the output back. Optionally run Maestro flows once a device is connected.

**Cost / risk:** **about 8–14 GB of disk** for Android Studio, SDK platforms/build-tools, JDK and Gradle caches (plus several GB of downloads and 20–60 minutes for the first build). This is the option you previously declined because of disk space. It keeps source and signing local but uses significant CPU/disk and can break on SDK version drift. **Proves:** the same native/KAT/SecureStore/biometrics/SQLite/Maestro items as (a), with full local control and no cloud upload.

## (c) Skip mobile for now — web only

**Steps:** none. Keep using the web app at `:5173` and `:3000` and leave mobile gates open.

**Cost / risk:** zero disk and zero cloud usage. The risk is that every Section C item in [READY_GATE.md](READY_GATE.md) stays **NOT TESTED**, so the gate cannot say READY and no mobile functionality may be claimed. The web app still works; phone/native behaviour remains unverified.

**Proves:** nothing beyond the existing web verification.

## What is still missing regardless of option

Paste real on-device output for: Argon2id KATs + byte identity, median benchmark ≤3 s at 64 MB/t=3/p=1, web-fixture decryption, SecureStore audit (no plaintext at rest), biometrics and enrolment-change fallback, SQLite round trip, background auto-lock / app-switcher preview, Maestro flows. The phone-browser/PWA checklist in [PHONE_BROWSER_TEST.md](PHONE_BROWSER_TEST.md) is a separate, browser-only path and is also still untested.
