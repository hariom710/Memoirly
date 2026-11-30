# Releasing Memoirly desktop (manual checklist)

Nothing here is done automatically. The `Desktop build` workflow only creates a **draft** release.

1. Bump `version` in `apps/desktop/src-tauri/tauri.conf.json` and `apps/desktop/package.json` to the release version, and update the expected asset names in `.github/workflows/desktop.yml` and `docs/RELEASE_NOTES_TEMPLATE.md` if the version changed. Commit and push to `main`.
2. Confirm **CI / check** and **Docker smoke** are green on that push. There is no Mobile workflow.
3. Run the desktop workflow manually: https://github.com/hariom710/Memoirly/actions/workflows/desktop.yml → **Run workflow** → branch `main`.
4. Wait for all four jobs (Windows, Linux, macOS arm64, macOS x64). Each log prints the real installer size; the job fails above 30 MB.
5. Tag the tested commit: `git tag v<version> && git push origin v<version>`. This triggers the workflow again and creates a **draft pre-release**.
6. Open https://github.com/hariom710/Memoirly/releases. Check the draft has **exactly five** assets: the Windows exe, the amd64 deb, and the two macOS dmg files. Check their displayed sizes.
7. Edit the notes if needed: confirm which builds are tested (Windows by the author; macOS/Linux not yet), keep the "which Mac file" chooser and the unsigned-installer warnings.
8. Tick **Pre-release** and click **Publish release** by hand. Do not publish from the workflow.
9. After release, test your own Windows installer, paste the Diagnostics output, and ask the macOS/Linux tester to do the same. Update `docs/READY_GATE.md` only after real results arrive.

If a fourth or unexpected asset appears, do not publish — the workflow's verification step should have failed; investigate first.
