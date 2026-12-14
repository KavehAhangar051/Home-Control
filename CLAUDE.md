# CLAUDE.md — Quick Entry Point

`AGENTS.md` is the authoritative engineering and agent guide for **Home-Control-Dashboard**. Follow it alongside `.ai-architect/architecture-contract.yaml` and `docs/AI-HARDWARE-ACTION-BOUNDARY.md`.

## Priority Order on Conflict
1. Safety & hardware action boundaries (`docs/AI-HARDWARE-ACTION-BOUNDARY.md`)
2. Architecture contract & repository conventions (`.ai-architect/architecture-contract.yaml` and `AGENTS.md`)
3. Task-specific skills in `agents/skills/` (load only relevant skills for the task)

## Core Working Rules
- Read relevant files before editing; keep changes scoped to the request.
- Treat physical actuators, relay/contactor outputs, power/HVAC/lock controls, and production device states as high-impact: default to dry-run, simulation, or code/config proposals unless explicit confirmation and safe test boundaries are established.
- Run relevant lint, typecheck, and test checks before concluding code changes, and report any unexecuted checks clearly.
