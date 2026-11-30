# Improvements and rough edges (not fixed)

Priority: high before public release, medium later, low optional.

| Priority | Item | Why it remains |
|---|---|---|
| High | Diagnostics screen exists in local mode only; server mode has no long-press diagnostics yet | Phase 2 delivered the local hidden screen; adding the same screen to server mode requires touching the legacy pages and would risk the "server behavior unchanged" constraint. Planned for a later phase. |
| High | `DataSource` interface is implemented by `LocalDataSource`; server pages still call the existing API client directly | Kept server mode byte-for-byte safer. The seam exists for local mode; migrating server pages is a separate, riskier refactor. |
| High | No desktop installers yet | Part B is gated on your CI confirmation after Part A. |
| Medium | The readable export file is not auto-deleted after import | Never delete user data; the user must remove it by hand. |
| Medium | Deleted records have no global manifest | Documented in `docs/VAULT_FORMAT.md`; adding one changes the vault format and must be a deliberate migration. |
| Medium | Web-account encrypted export → desktop import is designed only | `docs/MASTER_PLAN.md` describes it; not built in Part A. |
| Medium | Auto-lock on hidden document uses `document.hidden`; Tauri window-hide behaviour will need verification in Part B | Cannot verify without a real Tauri window. |
| Low | IndexedDB store is labelled dev/test and must never be used in production server mode | Bundle-separation script checks server build does not contain `memoirly-local`; keep that check in CI. |
| Low | Argon2id benchmark on this laptop is ~526 ms median at real parameters; no device results yet | Device thresholds remain unverified until someone pastes Diagnostics from a real desktop. |
