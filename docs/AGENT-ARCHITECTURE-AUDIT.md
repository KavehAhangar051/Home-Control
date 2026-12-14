# Agent Architecture Audit Guide

Audit criteria for agent instructions, skill usage, and boundary alignment in **Home-Control-Dashboard** (complements `AGENTS.md` and `.ai-architect/architecture-contract.yaml`).

- Verify no conflicting rules exist across entry points and `agents/skills/` is used purposefully.
- Confirm hardware/actuation boundaries (`docs/AI-HARDWARE-ACTION-BOUNDARY.md`) and UI-animation fidelity (`AGENTS.md`) are respected.
- Report observed check outputs and any skipped verification steps.
