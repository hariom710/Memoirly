# Installing Memoirly desktop

Installers are published as a GitHub **pre-release**. Download only from https://github.com/hariom710/Memoirly/releases. Each release page shows a SHA-256 digest next to every asset; verify it first.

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

The app uses one fixed app-data folder: Windows `%APPDATA%\memoirly-desktop`, macOS `~/Library/Application Support/memoirly-desktop`, Linux `~/.local/share/memoirly-desktop`. Uninstalling **keeps** this folder by default. To delete the diary permanently, make an encrypted backup first if needed, then remove that folder by hand after uninstalling.

## First run

See `docs/USER_GUIDE_DESKTOP.md`: create a vault, save the recovery key (shown once), then write entries. The app is local-only — no account, no server, no sync.
