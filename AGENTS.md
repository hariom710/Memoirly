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
