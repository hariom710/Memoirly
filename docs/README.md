# Memoirly documentation

Start with FEATURE_EXPANSION_PLAN.md for current status and approved roadmap. MASTER_PLAN.md records architecture baseline; JOURNAL_V2.md records journal/editor/storage decisions. SECURITY_CHECKLIST.md is the security and threat reference. INSTALL.md is the desktop user guide. BACKUP_RESTORE.md and DEPLOY_RAILWAY.md are operational procedures. READY_GATE.md contains verification and manual checklists. RELEASING.md contains release procedure and notes template.

## Migration from the supplied 22 documents

Keep the nine existing filenames in this package plus this index. Merge and retire the following only after checking repository references (including CI, README, AGENTS.md and scripts):

| Retire | Destination |
|---|---|
| EDITOR_DECISION.md | JOURNAL_V2.md |
| IMPROVEMENTS.md | FEATURE_EXPANSION_PLAN.md / READY_GATE.md |
| CROSS_CLIENT_CHECKLIST.md, LOCAL_MODE_CHECKLIST.md, PHONE_BROWSER_TEST.md | READY_GATE.md |
| PLATFORM_UNLOCK.md, PRIVACY_DESKTOP.md, THREAT_MODEL_DESKTOP.md | SECURITY_CHECKLIST.md |
| USER_GUIDE_DESKTOP.md, UPDATER.md | INSTALL.md |
| RELEASE_NOTES_TEMPLATE.md | RELEASING.md |
| WEB_MANUAL_CHECKLIST.md | READY_GATE.md |
| VAULT_FORMAT.md | JOURNAL_V2.md / SECURITY_CHECKLIST.md |

Preserved outstanding improvements: server diagnostics availability needs verification; legacy server pages may bypass DataSource; readable exports are not automatically deleted; global deletion/rollback detection is limited; web-to-desktop encrypted import parity needs verification; actual Tauri hide/lock behavior and device KDF benchmarks pending; enforce bundle separation. Older “no installers” statement superseded by historical builds.

This is a documentation-only consolidation of uploaded files, not a repository audit. Other repository documents not supplied must be preserved unless independently reviewed. The 22 supplied documents consolidate into 10 files (13 retired originals and one new index). Update all references before retiring files; preserve originals in Git history. No code, tests, CI, deployment or release was changed or executed. Historical measurements are retained as reported, not independently verified.
