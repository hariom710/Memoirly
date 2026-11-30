# Memoirly desktop pre-release

This is a **draft pre-release**. Publishing is done by hand after checking the five assets below.

## Assets (exactly five)

| File | Who it is for | Tested? |
|---|---|---|
| `Memoirly-Setup-1.0.0-windows-x64.exe` | 64-bit Windows | Tested by the author locally before publishing |
| `memoirly_1.0.0_amd64.deb` | 64-bit Debian/Ubuntu | **NOT tested yet** — please report results |
| `Memoirly-1.0.0-macos-arm64.dmg` | Apple Silicon Macs | **NOT tested yet** — a friend will test later |
| `Memoirly-1.0.0-macos-x64.dmg` | Intel Macs | **NOT tested yet** — a friend will test later |

GitHub shows a SHA-256 digest next to each asset. Verify it before installing. GitHub also adds its own source archives automatically; those are not app installers.

## Which Mac file do I download?

Apple menu → **About This Mac**. If it says **Chip: Apple M1/M2/M3/M4** (or later), download `macos-arm64.dmg`. If it says **Processor: Intel**, download `macos-x64.dmg`.

## Unsigned installers — expected warnings

These installers are **not code-signed** (no paid certificate was purchased). On Windows, SmartScreen may say "Windows protected your PC": choose **More info** → **Run anyway** only after verifying the digest. On macOS, right-click the app and choose **Open**; if it is blocked, go to **System Settings → Privacy & Security** and use **Open Anyway**. These warnings are expected and are not a claim of safety.

## Local-only app

No server, no account, no sync. Your diary stays in one fixed app-data folder on your computer. Encrypted export/import is how you back up or move to another machine. See `docs/INSTALL.md` and `docs/USER_GUIDE_DESKTOP.md` in the source archive or repository.
