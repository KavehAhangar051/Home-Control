# Contributing Guide — Home-Control-Dashboard

## 1. Priority Order on Conflict
1. Safety & hardware action boundaries (`docs/AI-HARDWARE-ACTION-BOUNDARY.md`)
2. Architecture contract & repository conventions (`.ai-architect/architecture-contract.yaml` and `AGENTS.md`)
3. Contribution workflow rules in this guide

## 2. Workflow & Scope
- Keep changes focused, modular, and scoped to the requested issue or feature.
- Follow `AGENTS.md` when selecting skills from `agents/skills/` and avoid unrelated edits across docs or dependencies.
- Treat physical actuators, relay/contactor outputs, locks, power/HVAC controls, and live device actions as high-impact per `docs/AI-HARDWARE-ACTION-BOUNDARY.md`.

## 3. Verification Before PR or Push
- Run relevant lint, typecheck, and test checks for the modified modules.
- Report observed test/check results clearly, including any check that could not be executed.
