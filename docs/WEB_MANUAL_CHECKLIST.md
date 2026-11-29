# Manual web checklist (do this yourself)

Run this at **http://localhost:5173** (dev) and repeat the key parts at **http://localhost:3000** (production-style single origin, API serves the built SPA). Start both with `pnpm db:start` then `pnpm dev`; for the production-style URL stop `pnpm dev` and run `NODE_ENV=production pnpm --filter @memoirly/api start`.

What to see / what counts as a failure is listed for each step.

1. **Register** — open `/register`, choose a username and a 12+ character password. **See:** a "Save your recovery key" screen. **Fail:** any error toast, or landing on login without the key screen.
2. **Save recovery key** — copy the base32 key somewhere safe, then click **I saved it — go to login** (there is no checkbox). **See:** login form. **Fail:** the key cannot be copied or the button does nothing.
3. **Write diary + food** — log in, fill **Diary entry** and **Food log** for today. **See:** after ~0.8 s the status returns to `Autosaves 0.8s after you stop typing.` **Fail:** `Saved offline`, a warning, or text disappears.
4. **Calendar mark** — look at today's day cell. **See:** it has the lavender "written" modifier. **Fail:** still red/empty.
5. **Edit + autosave** — change one word and wait. **See:** status returns to the autosave hint; log out and back in and the edit persists. A **reload ends the in-memory session by design** — re-login after reloading. **Fail:** old text returns.
6. **Logout / login** — click **Log out**, then sign in again. **See:** the same entry text. **Fail:** plaintext shown while logged out, or login fails.
7. **Wrong password** — log out, try the wrong password. **See:** "Incorrect username or password". **Fail:** login succeeds, or a different/blank error.
8. **Change password** — Settings → enter current + new password → **Change password**. **See:** "Password changed…". Log out and log in with the **new** password; entry still decrypts. **Fail:** new password rejected or entry unreadable.
9. **Recovery-key login** — log out, open `/recovery`, enter username + saved key. **See:** diary entry decrypts. **Fail:** "Incorrect username or recovery key".
10. **Auto-lock** — leave the tab idle past the timeout (15 min by default) or switch away and back. **See:** login/unlock screen, no diary text visible. **Fail:** diary stays readable.
11. **Export backup** — Settings → **Export memoir**. **See:** a downloaded `memoirly-<user>-encrypted.json` containing ciphertext and wrapped keys, with no diary text in the file. **Fail:** no download, empty file, or readable diary text inside. The separate **Export as readable text** button produces plaintext JSON and carries a warning — avoid it unless you need a human-readable copy.
12. **Import it back** — in a fresh account open Settings → **Backup file** → choose the encrypted file from step 11. **See:** a preview such as `1 to add`; enter the source account's password (or recovery key) and click **Import entries**; the entry decrypts on the Diary page. **Fail:** the file is rejected, the preview is wrong, a newer saved entry is overwritten instead of skipped, or a conflict is not offered for resolution. This is the web equivalent of the API drill in [BACKUP_RESTORE.md](BACKUP_RESTORE.md).

## Privacy check (DevTools, both URLs)

13. **Network** — open DevTools → Network, perform register/login/write/read. **See:** no request body contains your diary text or password. `/api/auth/*` bodies contain OPAQUE messages only; `/api/entries/*` bodies contain base64url ciphertext. **Fail:** plaintext or a password field appears in any request/response body.
14. **Application** — DevTools → Application → Cookies / Local Storage / IndexedDB. **See:** cookies hold the session id and CSRF token only; IndexedDB holds ciphertext in the outbox. **Fail:** any plaintext, password, KEK/DEK, or raw CryptoKey material is visible.

Record PASS/FAIL per item for both URLs and paste the result back. Do not mark anything PASS you did not click through.
