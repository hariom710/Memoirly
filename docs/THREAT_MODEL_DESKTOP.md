# Desktop threat model — plain and honest

Applies to the local-only desktop mode (`packages/vault` + the local web build; later the Tauri shell in Part B).

## What it protects

- **Data at rest on a lost or stolen computer that is locked:** the vault contains only ciphertext. The header holds wrapped keys, not plaintext keys. An attacker needs the password or recovery key.
- **Server-side exposure:** there is no server, no account and no sync in local mode. A breach of the web service cannot reach a desktop vault.
- **Casual inspection of files:** dates, diary text and food are inside AES-256-GCM ciphertext; record ids are keyed HKDF values and do not reveal dates. AAD binds vault id + record id + format version, so records cannot be swapped between days or vaults.
- **Tampering with a copied vault:** GCM authentication fails on modified records; the sealed backup manifest detects a changed record list.

## What it does NOT protect

- **An unlocked computer:** anyone with access to the running app can read the diary. Lock the vault when stepping away; auto-lock is a convenience, not a guarantee.
- **Keyloggers or malware on the machine:** they can capture the password or read keys from memory while unlocked. No app-level encryption can defend against a compromised host.
- **Weak passwords:** an attacker who copies the vault can guess offline. Argon2id (m=65536, t=3, p=1) makes each guess expensive; it does not make guessing impossible. Use a long, unique password.
- **Lost password AND lost recovery key:** the data is permanently gone. Nobody can reset it. Keep the recovery key offline and safe.
- **Deleted records:** there is no global manifest of every date ever written, so a deleted entry is indistinguishable from one that never existed. See `docs/VAULT_FORMAT.md`; this is a known limitation, not a hidden feature.
- **Local-delay after wrong passwords:** it slows the UI only. It cannot stop offline attacks on a copied vault.
- **Unsigned installers (Part B):** Windows SmartScreen and macOS Gatekeeper warnings are expected. They are not a security guarantee either way; verify the SHA-256 digest on the release page.

## Backup boundaries

Encrypted backup files contain the header and still-encrypted records. They protect against data loss and let the user move to another computer. They do not protect against an attacker who also has the password. The explicit "export readable text" option writes plaintext — treat that file as sensitive and delete it by hand when you no longer need it.
