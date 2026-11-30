# Local vault format — honest notes

Applies to `packages/vault` and every `VaultStore` implementation (memory, dev IndexedDB, future Tauri file store).

## What is stored

- One header blob: format version `1`, 16-byte random vault id, Argon2id parameters `m/t/p/hashLength` and a 16-byte salt, the random 256-bit data key wrapped under a password-derived KEK, and the same data key wrapped under the recovery key. **Unlock reads the KDF parameters from the header and validates them** (`m` 8192–262144, `t` 1–10, `p` 1–8, hash length 32, salt exactly 16 bytes) — nothing is hardcoded at unlock.
- One record per day. The stored id is `HKDF-SHA-256(id-subkey, vault-id, "memoirly/record/<date>/v1")`, so the id does not reveal the date. HKDF is HMAC-based, so this is a keyed derivation using an existing `packages/crypto` primitive — no new primitive was introduced.
- Record bytes: `version byte | iv(12) | ciphertext+tag`, AES-256-GCM via `CryptoProvider.encrypt/decrypt`, fresh IV per write, AAD = `version | vault id | record id`. Swapping records between days or vaults fails authentication. The date, diary text, food log and updated timestamp are all inside the ciphertext.
- Backup file: versioned JSON with the header, all still-encrypted records, and an integrity manifest sealed under the metadata subkey with AES-GCM. There is no separate SHA-256 digest; tampering is detected by GCM authentication of the manifest and of every record during import.

**Visible metadata on disk:** record count, approximate per-record sizes, file modification times, and the app-data folder name. The vault id is in the header but is a random identifier, not a date or username. No plaintext date, diary text, food text, password, key or recovery key is stored.

## Benchmark and calendar decision

3,650 daily records (10 years) measured on this laptop with the Node reference provider: **write 900 ms, decrypt-all 316 ms**. Argon2id unlock at the real parameters costs more than decrypting all records, so the calendar is built by decrypting on unlock. There is **no separate encrypted index blob** — fewer moving parts and no second integrity surface.

## What it does not protect against

- **Offline guessing:** anyone who copies the vault can try passwords offline, as fast as their hardware and Argon2id allow. Argon2id cost is the only defense. Use a long, unique password.
- **Deleted records:** without a manifest of all dates ever written, a deleted record is indistinguishable from one that never existed. **No manifest is included** in this version; this is a known limitation. (The backup integrity manifest covers only the records present in a given backup file; it cannot prove nothing was deleted before the backup was made.)
- **Lost password and lost recovery key:** the data is gone. Nobody can reset it — not the developer, not the app. Keep both safe.
- **Unlocked computer / keyloggers / malware:** once unlocked, keys are in memory and the app can read them. A keylogger captures the password; malware on the machine can read unlocked state. See `docs/THREAT_MODEL_DESKTOP.md` (added in Part A Phase 4).
- **Wrong-password delay:** the local delay after repeated failures slows only the UI. It cannot stop offline attacks against a copied vault.

## Test vectors

`test/vectors.ts` contains fixed header, record-id, record-byte and backup-byte vectors generated with a deterministic test RNG (`scripts/generate-vectors.ts`). They let another implementation verify byte-for-byte compatibility without reading this code.
