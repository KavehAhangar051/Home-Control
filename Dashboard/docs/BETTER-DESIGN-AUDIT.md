# Better Design Audit Guide

This guide defines how AI/SI agents audit UI quality, visual hierarchy, responsiveness, and accessibility in **Home-Control-Dashboard**.

## 1. Priority Order on Conflict
1. Safety & hardware action boundaries (`docs/AI-HARDWARE-ACTION-BOUNDARY.md`)
2. Architecture contract & repository conventions (`.ai-architect/architecture-contract.yaml` and `AGENTS.md`)
3. Design audit rules and relevant UI/design skills (`agents/skills/`)

## 2. Audit Focus Areas
- Layout stability, spacing consistency, and responsiveness across desktop and mobile/Capacitor views.
- Contrast, typography readability, keyboard/screen-reader accessibility, and clear state feedback for smart-home controls.
- Targeted checks (lint, typecheck, tests) and accurate reporting of observed outputs versus skipped checks.
