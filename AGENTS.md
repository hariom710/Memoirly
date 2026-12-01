# Memoirly Agent Rules

## Planning and workflow

- Follow `docs/FEATURE_EXPANSION_PLAN.md` as the source of truth.
- Inspect before implementing; read only relevant code and documentation.
- Do not repeatedly read unchanged files; minimize token usage and unnecessary tool calls.
- Keep intermediate responses concise; do not repeat completed work.
- Prefer targeted edits over full-file rewrites; extend existing files where appropriate.
- Follow DRY, KISS and YAGNI; avoid unnecessary files, dependencies and abstractions.
- Reuse existing code; never duplicate functionality.

## Product and safety constraints

- Preserve encryption, backward compatibility and offline desktop operation.
- Support Web, Windows, macOS and Linux only.
- No native mobile code, telemetry or mandatory external services.
- Preserve the 30 MB installer size gate.
- No unrelated deletion or refactoring.
- No deployment, tags or publishing without approval.

## Verification and reporting

- Run targeted tests during implementation and all applicable full verification before completion.
- Update existing documentation and status matrices as work progresses.
- Never fabricate test results.

## Mandatory final report

Every task must end with a full report covering:

- Completed work.
- Changed files.
- Dependencies.
- Architecture.
- Security and privacy.
- Compatibility.
- Actual test and build results.
- Code reuse.
- Decisions and assumptions.
- Blockers.
- Pending work.
- Git status.
- Manual actions required.
- Next steps.

Provide the report even when the task fails. Mark non-applicable sections as N/A with a reason, and clearly distinguish implemented, automatically tested, manually verified and pending functionality.
