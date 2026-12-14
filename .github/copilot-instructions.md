# GitHub Copilot Instructions — Home-Control-Dashboard

Follow `AGENTS.md` as the primary repository guide, `.ai-architect/architecture-contract.yaml` for architectural constraints, and `docs/AI-HARDWARE-ACTION-BOUNDARY.md` for hardware and smart-home safety boundaries.

## Key Expectations
- Keep edits minimal, typed, and consistent with existing Next.js / TypeScript / Capacitor / hardware-integration patterns in the repository.
- Never introduce unverified hardware control commands or bypass safety/confirmation boundaries for physical devices.
- Load targeted guidance from `agents/skills/` only when relevant to the task rather than reading unrelated skills.
- Validate changes with appropriate project checks (lint, typecheck, unit/integration tests) and state exact results.
