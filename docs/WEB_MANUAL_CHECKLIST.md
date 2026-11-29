# Manual web checklist (do this yourself)

Run this at **http://localhost:5173** (dev) and repeat the key parts at **http://localhost:3000** (production-style single origin, API serves the built SPA). Start both with `pnpm db:start` then `pnpm dev`; for the production-style URL stop `pnpm dev` and run `NODE_ENV=production pnpm --filter @memoirly/api start`.

What to see / what counts as a failure is listed for each step.

1. **Register** — open `/register`, choose a username and a 12+ character password. **See:** a "Save your recovery key" screen. **Fail:** any error toast, or landing on login without the key screen.
2. **Save recovery key** — copy the base32 key somewhere safe, tick **I saved it**, click **Continue to login**. **See:** login form. **Fail:** the key cannot be copied or the continue button does nothing.
3. **Write diary + food** — log in, fill **Diary entry** and **Food log** for today. **See:** status becomes `Saved` after ~0.8 s. **Fail:** `Saved offline`, a warning, or text disappears.
4. **Calendar mark** — look at today's day cell. **See:** it has the lavender "written" modifier. **Fail:** still red/empty.
5. **Edit + autosave** — change one word and wait. **See:** status returns to `Saved`; reload (or log out/in) and the edit persists. **Fail:** old text returns.
6. **Logout / login** — click **Log out**, then sign in again. **See:** the same entry text. **Fail:** plaintext shown while logged out, or login fails.
7. **Wrong password** — log out, try the wrong password. **See:** "Incorrect username or password". **Fail:** login succeeds, or a different/blank error.
8. **Change password** — Settings → enter current + new password → **Change password**. **See:** "Password changed…". Log out and log in with the **new** password; entry still decrypts. **Fail:** new password rejected or entry unreadable.
9. **Recovery-key login** — log out, open `/recovery`, enter username + saved key. **See:** diary entry decrypts. **Fail:** "Incorrect username or recovery key".
10. **Auto-lock** — leave the tab idle past the timeout (15 min by default) or switch away and back. **See:** login/unlock screen, no diary text visible. **Fail:** diary stays readable.
11. **Export backup** — Settings → **Export diary**. **See:** a downloaded `memoirly-<user>.json`. **Fail:** no download or file is empty. Note: the current web export is **decrypted JSON**, not ciphertext — do not treat it as an encrypted backup.
12. **Import it back** — **NOT IMPLEMENTED in the web UI yet.** Mark this `N/A (no control)`. The equivalent verified path is the API-level backup/restore drill in [BACKUP_RESTORE.md](BACKUP_RESTORE.md).

## Privacy check (DevTools, both URLs)

13. **Network** — open DevTools → Network, perform register/login/write/read. **See:** no request body contains your diary text or password. `/api/auth/*` bodies contain OPAQUE messages only; `/api/entries/*` bodies contain base64url ciphertext. **Fail:** plaintext or a password field appears in any request/response body.
14. **Application** — DevTools → Application → Cookies / Local Storage / IndexedDB. **See:** cookies hold the session id and CSRF token only; IndexedDB holds ciphertext in the outbox. **Fail:** any plaintext, password, KEK/DEK, or raw CryptoKey material is visible.

Record PASS/FAIL per item for both URLs and paste the result back. Do not mark anything PASS you did not click through.
