# Local mode manual checklist

Run the desktop dev build: `pnpm --filter @memoirly/web build:local && pnpm --filter @memoirly/web preview:local`, then open **http://localhost:4174**. Expected results:

| # | Action | Expected |
|---|---|---|
| 1 | First open | "Create a local vault" screen; no username field anywhere |
| 2 | Try a password under 12 characters | Create button stays disabled; strength hint says "too short" |
| 3 | Create vault | Recovery key appears once; cannot continue until it is re-entered exactly |
| 4 | Write diary + food for a date | Status goes Saving… then Saved |
| 5 | Open DevTools Network, use the app for a minute | Zero `/api/` requests and zero external hosts |
| 6 | Lock and unlock with password | Same entry appears after selecting the same date |
| 7 | Reload the page | Locked screen; data still there after unlock |
| 8 | Unlock with the recovery key | Same entry decrypts (after changing the password if you did that first) |
| 9 | Change password then try the old password | Old password rejected; new password works; entries unchanged |
| 10 | Export encrypted backup | File contains `formatVersion:1` and no diary text |
| 11 | Delete vault, create a fresh one, import that backup with the backup password | Preview shows added/changed/skipped; after import the entry decrypts |
| 12 | Export readable text | Plaintext file appears with the warning; treat it as sensitive |
| 13 | Idle past the chosen auto-lock time, and switch tabs | Vault locks both times |
| 14 | Long-press version text in Settings | Diagnostics shows Argon2id KAT PASS, HKDF/AES-GCM PASS, storage PASS, VaultStore contract PASS, and a median under 3 s |
| 15 | If median > 3 s | Report it; **do not lower KDF parameters** |

Automated coverage: item 1–14 are exercised by `apps/web/e2e-local/local.spec.ts` except idle timing and the human inspection of warnings. Mark PASS here only after you personally click through.
