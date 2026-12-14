# AI Architect — Implementation Plan

This document guides AI/SI agents when planning and executing multi-step changes in **Home-Control-Dashboard**.

## 1. Priority Order on Conflict
1. Safety & hardware action boundaries (`docs/AI-HARDWARE-ACTION-BOUNDARY.md`)
2. Architecture contract & repository conventions (`.ai-architect/architecture-contract.yaml` and `AGENTS.md`)
3. Implementation plan & task-specific skills (`agents/skills/`)

## 2. Execution Workflow
- **Scope & Inspect:** Read target files and adjacent modules first; map affected UI, state/protocol, mobile/Capacitor, or hardware layers before editing.
- **Incremental Changes:** Implement small, cohesive changes with clear types and error handling; avoid unrequested refactors across unrelated features.
- **Hardware & Live-Action Safety:** Keep physical actuator control, power/relay/contactor switching, locks, and live device commands behind explicit confirmation and safe simulation/test boundaries per `docs/AI-HARDWARE-ACTION-BOUNDARY.md`.
- **Verification:** Run targeted typecheck, lint, and test checks before marking steps complete, and report any skipped checks explicitly.
