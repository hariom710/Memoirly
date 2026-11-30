# Updater — documentation only, DISABLED

The Tauri updater is **disabled** in `apps/desktop/src-tauri/tauri.conf.json` (`plugins.updater.active: false`). No signing keys are generated or committed. No update endpoint is configured and no update checks are made at runtime.

Users download a new installer manually from https://github.com/hariom710/Memoirly/releases, verify the SHA-256 digest GitHub displays next to the asset, and install over the old version. The app-data folder (and therefore the diary) is preserved by the NSIS per-user installer and by the macOS/Linux packages; uninstalling does not delete user data by default.

Re-enabling the updater later would require signing keys, a paid service or a maintained update endpoint, and a deliberately reviewed decision. Do not enable it as part of this project.
