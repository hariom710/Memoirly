# Cross-client checklist — web only

The native mobile app has been permanently removed. The second client here means either a second browser profile or the local desktop build (which is local-only and does not sync with the web server). Do not claim cross-client web behavior from a single browser profile.

| # | Check | Expected |
|---|---|---|
| 1 | Register in one browser profile, open `http://localhost:5173` in a second profile, log in with the same username/password | Same account, no entries yet |
| 2 | A writes an entry; B reloads/logs in | B decrypts the same sentence |
| 3 | B appends a line; A reloads/logs in | A sees both sentences |
| 4 | Change password in A; B logs in with the new password | B decrypts entries |
| 5 | Recovery-key login on B | Entries decrypt |
| 6 | B offline edit, A edits same day, B reconnects | Conflict warning appears, B keeps local text, all three resolutions work, outbox empty afterward |

Automated equivalents pass in `apps/web/e2e/` against the real API and in `apps/web/e2e-local/` for the local vault. Those do not prove a human clicking through two independent clients, so mark PASS here only after doing it yourself.
