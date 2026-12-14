# Better Design Workflow Guide

This guide outlines how AI/SI agents execute UI/UX improvements and design refinements in **Home-Control-Dashboard**.

## 1. Priority Order on Conflict
1. Safety & hardware action boundaries (`docs/AI-HARDWARE-ACTION-BOUNDARY.md`)
2. Architecture contract & repository conventions (`.ai-architect/architecture-contract.yaml` and `AGENTS.md`)
3. Design workflow rules and relevant UI/design skills (`agents/skills/`)

## 2. Workflow Steps
- Inspect existing components, styles, layout tokens, and responsive/mobile constraints before editing UI code.
- Load only the 1–3 UI/design skills relevant to the task (such as layout, typography, colors, accessibility, or motion).
- Avoid breaking device control clarity, accessibility, or hardware safety indicators when refining visual polish.
- Run relevant lint, typecheck, and UI/unit checks and report exact results.
