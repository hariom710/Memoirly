# Cross-client manual checklist

Status legend: **WEB ONLY SO FAR** means the second client has not been run on a phone; do not mark these PASS until mobile is genuinely available.

1. **WEB ONLY SO FAR — register on one client, open the other.** Register in the web browser at `http://localhost:5173`; save the recovery key. Open the other client (mobile app or second browser profile) and log in with the same username/password. **See:** the same account, no entries yet. **Fail:** unknown user or auth error.
2. **WEB ONLY SO FAR — write, then open on the other.** Write a unique sentence on client A, wait for `Saved`. On client B, log in and open today. **See:** the sentence decrypts. **Fail:** empty textarea or decryption error.
3. **WEB ONLY SO FAR — write on the second, confirm on the first.** Write a second sentence on client B; reload client A. **See:** both sentences present. **Fail:** client A shows only its own text.
4. **WEB ONLY SO FAR — change password on one, log in on the other.** Change the password on A; log out; log in on B with the **new** password. **See:** entries still decrypt. **Fail:** new password rejected or ciphertext unreadable.
5. **WEB ONLY SO FAR — recovery-key login.** Log out on B, use `/recovery` (web) or the recovery screen (mobile) with the saved key. **See:** entries decrypt. **Fail:** "Incorrect username or recovery key".
6. **WEB ONLY SO FAR — conflict warning.** Edit the same day on A and B without syncing between them (use airplane mode on B if it is a phone), then reconnect B. **See:** a visible conflict warning and B keeps its local version. **Fail:** silent overwrite.

Automated equivalents already passing in Node/Chromium: full web register → write → logout → login → change password → login; recovery-key login; version conflict; offline outbox sync; web↔shared-provider decrypt in both directions. Those do **not** prove phone behavior.

Record PASS/FAIL per item and paste back. Nothing here counts as device-verified without real on-device output.
