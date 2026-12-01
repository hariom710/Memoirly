# Platform unlock capabilities — honest status

## Implemented

- Password unlock and one-time recovery key remain the primary mechanisms in every build.
- Automatic lock on idle, hidden document (sleep / most OS lock screens) and page hide; best-effort clipboard clearing on lock.
- Multiple independent encrypted vaults with opaque ids; portable vaults via encrypted backup export/import.

## Not implemented — blocked, not simulated

| Capability | Status | Reason | Safe alternative |
|---|---|---|---|
| Windows Hello / macOS biometric unlock | **BLOCKED** | A Tauri biometric plugin exists (`@tauri-apps/plugin-biometric` 2.5.0), but secure integration requires storing a vault secret in the platform keystore behind a biometric prompt, adding a Rust plugin and OS-specific permissions, then verifying it on real Windows Hello and Touch ID hardware. None of that hardware is available here, so claiming support would be unverifiable. | Password or recovery key; both remain mandatory fallbacks. |
| Linux secure credential storage | **BLOCKED** | No single portable Linux credential-store API is guaranteed across desktop environments; support would be conditional and needs real desktop testing. | Password or recovery key. |
| Hardware security key / WebAuthn | **BLOCKED** | WebAuthn needs server-side challenge issuance, credential registration and signature verification endpoints plus a credential table. Adding it would change the authentication surface and cannot be verified without real keys. | Existing OPAQUE password/recovery authentication. |

No fake biometric or hardware-key UI is exposed. No platform secret is stored in ordinary configuration files. This document must be updated only after a real platform integration and hardware verification.

## Manifest limitation

Vault audit decrypts and parses every record to detect corruption or tampering. It does **not** detect deletion of a whole set of records or rollback to an older valid snapshot; an authenticated global manifest would be required for that and is deferred until attachments land in Phase 4.
