# Privacy — local desktop mode

- **No server, no account, no username, no signup, no sync, no conflict UI.** All of those remain only in server mode.
- **No network requests** from the local build. No CDN, no analytics, no telemetry, no updater calls. The Playwright local E2E asserts zero API and zero external requests during a full session.
- **No service worker** in local mode (the PWA plugin is omitted from the desktop build).
- **Data never leaves the computer except through an explicit export.** Encrypted export writes ciphertext and wrapped keys; readable export is an explicit, clearly warned option that writes plaintext.
- **Storage:** one dev/test IndexedDB database in the browser build (`memoirly-local`), later one fixed app-data folder in Tauri. The user cannot choose the live-data location.
- **Diagnostics** are local-only today (hidden behind a long-press on the version text in Settings). They show PASS/FAIL vectors, a benchmark and a plaintext scan; they upload nothing.
- **Clearance:** uninstalling the desktop app must keep the data folder by default. Manual deletion instructions will be in `docs/INSTALL.md` (Part B).
