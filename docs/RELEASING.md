# Releasing Memoirly desktop (manual checklist)

Nothing here is done automatically. The `Desktop build` workflow only creates a **draft** release.

1. Bump `version` in `apps/desktop/src-tauri/tauri.conf.json` and `apps/desktop/package.json` to the release version, and update the expected asset names in `.github/workflows/desktop.yml` and `docs/RELEASING.md` if the version changed. Commit and push to `main`.
2. Confirm **CI / check** and **Docker smoke** are green on that push. There is no Mobile workflow.
3. Run the desktop workflow manually: https://github.com/hariom710/Memoirly/actions/workflows/desktop.yml → **Run workflow** → branch `main`.
4. Wait for all four jobs (Windows, Linux, macOS arm64, macOS x64). Each log prints the real installer size; the job fails above 30 MB.
5. Tag the tested commit: `git tag v<version> && git push origin v<version>`. This triggers the workflow again and creates a **draft pre-release**.
6. Open https://github.com/hariom710/Memoirly/releases. Check the draft has **exactly four** assets: the Windows exe, the amd64 deb, and the two macOS dmg files. Check their displayed sizes.
7. Edit the notes if needed: confirm which builds are tested (only mark platforms tested with actual evidence), keep the "which Mac file" chooser and the unsigned-installer warnings.
8. Tick **Pre-release** and click **Publish release** by hand. Do not publish from the workflow.
9. Before publishing, test your own Windows installer, paste the Diagnostics output, and ask the macOS/Linux tester to do the same. Update `docs/READY_GATE.md` only after real results arrive.

If an unexpected asset appears, do not publish — the workflow's verification step should have failed; investigate first.


## Release notes template

This is a **draft pre-release**. Publishing is done by hand after checking the four assets below.

## Assets (exactly four)

| File | Who it is for | Tested? |
|---|---|---|
| `Memoirly-Setup-<version>-windows-x64.exe` | 64-bit Windows | Pending installed-app evidence |
| `memoirly_<version>_amd64.deb` | 64-bit Debian/Ubuntu | **NOT tested yet** — please report results |
| `Memoirly-<version>-macos-arm64.dmg` | Apple Silicon Macs | **NOT tested yet** — a friend will test later |
| `Memoirly-<version>-macos-x64.dmg` | Intel Macs | **NOT tested yet** — a friend will test later |

GitHub shows a SHA-256 digest next to each asset. Verify it before installing. GitHub also adds its own source archives automatically; those are not app installers.

## Which Mac file do I download?

Apple menu → **About This Mac**. If it says **Chip: Apple M1/M2/M3/M4** (or later), download `macos-arm64.dmg`. If it says **Processor: Intel**, download `macos-x64.dmg`.

## Unsigned installers — expected warnings

These installers are **not code-signed** (no paid certificate was purchased). On Windows, SmartScreen may say "Windows protected your PC": choose **More info** → **Run anyway** only after verifying the digest. On macOS, right-click the app and choose **Open**; if it is blocked, go to **System Settings → Privacy & Security** and use **Open Anyway**. These warnings are expected and are not a claim of safety.

## Local-only app

No server, no account, no sync. Your diary stays in one fixed app-data folder on your computer. Encrypted export/import is how you back up or move to another machine. See `docs/INSTALL.md` and `docs/INSTALL.md` in the source archive or repository.
