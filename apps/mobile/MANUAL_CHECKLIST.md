# Manual device + cross-client checklist

Run these on a real phone/tablet with the development client installed (see [DEVICE_SETUP.md](DEVICE_SETUP.md)). Record PASS/FAIL for each. **Nothing here has been run by me on a device.**

## Maestro (automated, you run)

```powershell
# Install Maestro once: https://maestro.dev/docs/getting-started
adb devices                                  # your device must appear
maestro test apps/mobile/maestro/flow.yaml
```

The flow uses stable `testID`s and visibility assertions, with no fixed sleeps. If you rerun it, delete the `maestrocheck` account or change the username in `flow.yaml` first.

## Manual cross-client flow

1. **Register on mobile** — open the app, choose a username/password. The recovery key is shown once. Copy it offline and tick *I saved it*.
2. **Write on mobile** — open today's date, type a unique sentence in the diary field, wait for `Saved`.
3. **Kill and reopen** — force-stop the app, launch it again. It must show the Login/Unlock screen, not cached plaintext.
4. **Unlock** — enter the password. The same sentence must reappear.
5. **Log in on web with the same account** — open `http://localhost:5173` (or your deployed web URL), sign in, open today. The sentence must decrypt there too.
6. **Write on web** — add a second sentence on the same day and wait for autosave.
7. **Mobile receives it** — reopen the diary on mobile (or reload the day). Both sentences must appear and decrypt.
8. **Change password on web** — Settings → change password → log out. Log in on mobile with the **new** password; both entries must still decrypt.
9. **Recovery-key login** — log out on both clients, use `/recovery` (web) or the recovery screen (mobile) with the saved key. The entries must decrypt.
10. **Airplane mode** — go offline on mobile, edit today's entry. The status must show `Offline — queued`. Reconnect; status returns to `Saved`.
11. **Conflict** — edit the same day on web and on offline mobile, then reconnect. Mobile must show a visible conflict warning and keep its local version. Note which version won.
12. **Background auto-lock** — background the app, wait for the configured timeout, reopen. It must ask for the password (or biometrics) and show no readable content in the app switcher preview.
13. **Screenshot block** — attempt a screenshot / screen recording; it must be blocked on Android/iOS as configured.
14. **Diagnostics** — Settings → long-press *Memoirly v1.0.0*, run the self-test, copy the output and paste it back for review.

## What to report back

- The full Diagnostics output (PASS/FAIL per vector, min/median/max ms, device model/OS).
- PASS/FAIL for each numbered item above.
- Any benchmark STOP action text, verbatim. Do not lower KDF parameters to make the benchmark pass.
