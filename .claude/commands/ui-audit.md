---
description: Audit a Dashboard UI change for RTL, 320px-first layout, accessibility, semantic tokens, and motion fidelity.
argument-hint: "[component or feature path]"
---

# Dashboard UI audit

Read `Dashboard/DESIGN.md`, `.claude/rules/dashboard-ui.md`, and `Dashboard/agents/skills/better-layout/SKILL.md`, plus `better-accessibility` and `better-ui` when relevant. Target: `$ARGUMENTS`.

Delegate broad exploration to the `dashboard-ui-engineer` agent when the audit spans multiple views; keep the main context focused on the final findings.

Check only what applies:
- Persian RTL with logical properties and `<bdi dir="auto">` for mixed-direction values.
- 320px minimum width with no horizontal overflow, plus container-query transitions at phone, tablet, and desktop widths.
- Touch targets ≥44px, visible focus, keyboard order, labels/aria on icon-only controls, and reduced-motion support.
- Existing primitives and semantic theme tokens reused; no isolated color literals or duplicated layout systems.
- Motion intact when dashboard animations are enabled.
- No protocol, persistence, or live hardware logic inside presentational components.

Report concrete file:line findings, what you verified by reading source, and what requires manual visual review on a device. Do not claim visual behavior you did not observe.
