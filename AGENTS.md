# Memoirly Agent Rules

## Planning and workflow

- Follow `docs/FEATURE_EXPANSION_PLAN.md` as the source of truth.
- Inspect before implementing; read only files relevant to the current task; use targeted searches instead of scanning the entire repository.
- Do not repeatedly read unchanged files or reanalyse completed phases; minimize token usage and unnecessary tool calls.
- Keep intermediate responses concise; do not repeat completed work.
- Prefer targeted edits over full-file rewrites; extend existing files where appropriate; make minimal, focused changes.
- Follow DRY, KISS and YAGNI; avoid unnecessary files, dependencies, documentation and abstractions.
- Reuse existing components, utilities, architecture, tests and code; never duplicate functionality.
- Make reasonable implementation decisions independently within existing project constraints; stop when acceptance criteria are satisfied.
- Do not repeatedly print file contents, diffs or successful command output.

## Product and safety constraints

- Preserve encryption, backward compatibility, offline desktop operation and the premium Apple-inspired design.
- Support Web, Windows, macOS and Linux only.
- No native mobile code, telemetry or mandatory external services.
- Preserve the 30 MB installer size gate.
- No unrelated deletion or refactoring.
- No deployment, tags or publishing without approval; preserve existing Git and release approval rules.
- Never sacrifice security, correctness, privacy, accessibility or offline functionality to save tokens.

## Permanent product rules (AI prohibition)

- Privacy is the highest priority.
- No generative AI integration.
- No external AI providers.
- No AI runtime binaries or large model weights.
- No mandatory external services.
- No telemetry or tracking.
- No transmission of private journal content to external intelligence services.
- Complete offline desktop functionality.
- Maximum installer size: 30,000,000 bytes per supported desktop installer.
- Lightweight local NLP requires a separate implementation instruction.
- Never reintroduce the removed AI architecture without explicit product-owner approval.

## Lightweight local NLP (implemented)

- Seven deterministic, client-side utilities are approved: SymSpell spelling, VADER tone, TextRank summaries, RAKE tags, BM25 search, TF-IDF related memories and language compatibility. All are off by default, enabled individually in Settings, and run only inside the unlocked client.
- Never apply English-only algorithms (spelling, tone) to unsupported languages; return `unknown` when language detection is uncertain and never claim Hindi/Marathi differentiation from Devanagari alone.
- Never modify journal content automatically. Spelling accept/ignore, tag selection, summary saving and related-navigation are explicit user actions.
- Never diagnose, judge, censor, restrict expression, build emotional profiles or trigger external alerts. Tone results are approximate and explained as such.
- Keep all indexes and derived results in memory, scoped to one vault. Cancel and invalidate stale results, and clear on lock, logout and vault switching. Exclude deleted entries and unopened time capsules.
- Curated common-English dictionary; no third-party licence obligations, no downloads. Preserve ciphertext-only server storage and offline operation.

## Verification and reporting

- Run targeted tests during implementation and the full verification gate at phase completion.
- Avoid redundant builds, tests and screenshots.
- Update existing documentation and status matrices as work progresses.
- Never fabricate test results.

## UI/UX Design Standard

All existing and future UI must follow a premium, original Apple-inspired design philosophy.

Use Apple Human Interface Guidelines, fluid interface principles and modern accessible frontend engineering as design references.

Requirements:

- Desktop-first, macOS-inspired application interface.
- Responsive web layouts for smaller screens.
- Clean visual hierarchy and intentional whitespace.
- Shared design tokens for colours, typography, spacing, radii, shadows and motion.
- System font stack; no unlicensed proprietary fonts.
- Consistent rounded components.
- Refined neutral colours and customizable accents.
- Selective gradients and translucent glass materials.
- Collapsible sidebar and contextual toolbars.
- Elegant dialogs, menus, forms and settings.
- Light, dark, system, sepia and AMOLED themes.
- Immediate interaction feedback.
- Natural, interruptible animations.
- Spring motion where genuinely useful.
- Accessible keyboard navigation and focus states.
- Reduced-motion and reduced-transparency support.
- Consistent loading, empty, error and success states.
- No decorative or nonfunctional controls.
- No excessive gradients, shadows, animations or glass effects.
- No generic template-generated appearance.
- No copying Apple's branding, proprietary assets or exact layouts.

Prefer existing components, CSS and dependencies. Use CSS for simple animations. Introduce animation libraries only when justified.

Preserve all functionality, encryption, offline operation and the 30 MB installer gate.

Apply these principles to all new UI immediately. Reserve the comprehensive redesign and visual consistency audit for Phase 6.

Do not introduce native mobile code.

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