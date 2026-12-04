# Installing Memoirly desktop

When published, installers are distributed as a GitHub **pre-release**. Download only from https://github.com/hariom710/Memoirly/releases. Each release page shows a SHA-256 digest next to every asset; verify it first.

## Windows

1. Download `Memoirly-Setup-<version>-windows-x64.exe`.
2. Verify the digest: `Get-FileHash .\Memoirly-Setup-<version>-windows-x64.exe -Algorithm SHA256`.
3. Run the installer. It installs per-user, so no administrator rights are needed.
4. **SmartScreen** may say "Windows protected your PC". Click **More info** → **Run anyway** only after verifying the digest. The installer is unsigned because no code-signing certificate was purchased.
5. WebView2 strategy: the NSIS installer uses the **WebView2 Evergreen bootstrapper** (a small download at install time) rather than embedding the runtime, keeping the installer small. An offline machine needs WebView2 installed beforehand.

## macOS

1. Choose the right file: Apple menu → **About This Mac**. **Chip: Apple M1/M2/M3/M4** → `macos-arm64.dmg`; **Processor: Intel** → `macos-x64.dmg`.
2. Verify the digest: `shasum -a 256 ~/Downloads/Memoirly-<version>-macos-<arch>.dmg`.
3. Open the .dmg and drag Memoirly to Applications.
4. **Gatekeeper** may block an unsigned app. Right-click the app → **Open**. If still blocked: **System Settings → Privacy & Security** → **Open Anyway**. This warning is expected, not a security guarantee.

## Linux (64-bit Debian/Ubuntu)

1. Download `memoirly_<version>_amd64.deb`.
2. Verify the digest: `sha256sum memoirly_<version>_amd64.deb`.
3. Install: `sudo apt install ./memoirly_<version>_amd64.deb`. The package declares its WebKitGTK/GTK dependencies.
4. Launch Memoirly from the applications menu.

## Data location and uninstall

The app uses a fixed app-data root (individual vaults may be namespaced): Windows `%APPDATA%\memoirly-desktop`, macOS `~/Library/Application Support/memoirly-desktop`, Linux `~/.local/share/memoirly-desktop`. Uninstalling **keeps** this folder by default. To delete the diary permanently, make an encrypted backup first if needed, then remove that folder by hand after uninstalling.

## First run

See `docs/INSTALL.md`: create a vault, save the recovery key (shown once), then write entries. The app is local-only — no account, no server, no sync.


## User guide

## First run

1. Open the app. It offers **Create a local vault**.
2. Choose a password of at least 12 characters. A local password-strength hint is available.
3. A recovery key is shown **once**. Type it again to prove you saved it, then click **I saved it — continue**. Write it down and keep it away from the computer.
4. There is no username and no account. Nobody can reset your password.

## Daily use

- Pick a date, write the diary entry and food log. The status shows **Saving…**, then **Saved**, or **Error**.
- **Lock vault** clears the keys from memory. The app also auto-locks after the idle timeout (1/5/15/30/60 min, set in Settings) and when the document becomes hidden.
- Unlock with the password, or with the recovery key if the password is forgotten. Repeated wrong passwords add a short local delay; this does not protect a copied vault from offline guessing.

## Settings

- **Change password** re-wraps the data key; existing entries are not re-encrypted.
- **Regenerate recovery key** is available after unlock and invalidates the old key.
- **Export encrypted backup** downloads a JSON file with ciphertext only. Store it somewhere safe.
- **Import backup** asks for the backup password, previews added/changed/newer-skipped entries, then imports without overwriting newer records.
- **Export as readable text** produces a plaintext file. Anyone who opens it can read the diary — use it deliberately.
- **Delete vault** requires the password and the typed word `DELETE`. This removes the selected local vault data; confirm the target before proceeding. There is no undo.
- **View releases on GitHub** opens the releases page. Long-press the version text for Diagnostics.

## Moving to another computer

Export an encrypted backup on the old computer, install the app on the new one, create a fresh vault there, then import the backup with the **old backup password**. The entries are decrypted in memory and re-encrypted under the new vault's keys. Keep both the old password/recovery key and the new one safe.

## If you lose access

Password lost but recovery key kept: unlock with the recovery key, then change the password. Both lost: the data cannot be recovered by anyone, including the developer.


## Manual updates

The Tauri updater is **disabled** in `apps/desktop/src-tauri/tauri.conf.json` (`plugins.updater.active: false`). No signing keys are generated or committed. No update endpoint is configured and no update checks are made at runtime.

Users download a new installer manually from https://github.com/hariom710/Memoirly/releases, verify the SHA-256 digest GitHub displays next to the asset, and install over the old version. The app-data folder (and therefore the diary) is preserved by the NSIS per-user installer and by the macOS/Linux packages; uninstalling does not delete user data by default.

Re-enabling the updater later would require signing keys, a paid service or a maintained update endpoint, and a deliberately reviewed decision. Do not enable it as part of this project.
