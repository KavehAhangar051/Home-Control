# Contributing to Home-Control-Dashboard

Thank you for contributing to **Home-Control-Dashboard**.

## Authority & Safety Order
Before making changes, follow:
1. `docs/AI-HARDWARE-ACTION-BOUNDARY.md` (hardware safety and live/physical action limits)
2. `.ai-architect/architecture-contract.yaml` (architectural contracts and module boundaries)
3. `AGENTS.md` (primary engineering and agent instructions)

## Development Workflow
- Inspect existing files, scripts, and conventions in the repository before modifying code or documentation.
- Keep pull requests or commits focused on a clear goal with minimal, well-typed changes.
- Default to safe simulation, dry-run, and test environments for physical actuators, relays/contactors, locks, and live hardware bridges; never execute unconfirmed physical or production actions.

## Verification Before Finishing
- Run relevant lint, typecheck, and test commands for the areas you modified.
- Clearly report observed check outcomes as well as any checks skipped or unavailable in the environment.
