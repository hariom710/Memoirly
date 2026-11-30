# User guide — local desktop mode (browser dev build today, Tauri later)

## First run

1. Open the app. It offers **Create a local vault**.
2. Choose a password of at least 12 characters. A simple length-based hint appears; no password-strength library is used.
3. A recovery key is shown **once**. Type it again to prove you saved it, then click **I saved it — continue**. Write it down and keep it away from the computer.
4. There is no username and no account. Nobody can reset your password.

## Daily use

- Pick a date, write the diary entry and food log. The status shows **Saving…**, then **Saved**, or **Error**.
- **Lock vault** clears the keys from memory. The app also auto-locks after the idle timeout (1/5/15/30/60 min, set in Settings) and when the document becomes hidden.
- Unlock with the password, or with the recovery key if the password is forgotten. Repeated wrong passwords add a short local delay; this does not protect a copied vault from offline guessing.

## Settings

- **Change password** re-wraps the data key; existing entries are not re-encrypted.
- **Regenerate recovery key** is available after unlock and invalidates the old key.
- **Export encrypted backup** downloads a JSON file with ciphertext only. Store it somewhere safe.
- **Import backup** asks for the backup password, previews added/changed/newer-skipped entries, then imports without overwriting newer records.
- **Export as readable text** produces a plaintext file. Anyone who opens it can read the diary — use it deliberately.
- **Delete vault** requires the password and the typed word `DELETE`. This removes the local data in the dev build. There is no undo.
- **View releases on GitHub** opens the releases page. Long-press the version text for Diagnostics.

## Moving to another computer

Export an encrypted backup on the old computer, install the app on the new one, create a fresh vault there, then import the backup with the **old backup password**. The entries are decrypted in memory and re-encrypted under the new vault's keys. Keep both the old password/recovery key and the new one safe.

## If you lose access

Password lost but recovery key kept: unlock with the recovery key, then change the password. Both lost: the data cannot be recovered by anyone, including the developer.
