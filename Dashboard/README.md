# Home-Control-Dashboard

Smart-home and device control platform combining a Next.js / TypeScript web dashboard, mobile capabilities via Capacitor, real-time device protocols (WebSocket / MQTT / hardware bridges), voice/AI workflows, and spatial/3D views.

## Documentation & Agent Guides
- **Agent & Engineering Rules:** `AGENTS.md`, `CLAUDE.md`, and `.github/copilot-instructions.md`
- **Hardware Safety Boundary:** `docs/AI-HARDWARE-ACTION-BOUNDARY.md` (defaulting to safe read/simulation/dry-run and requiring explicit confirmation for live/physical actions)
- **Architecture & Context:** `.ai-architect/project-context.md`, `.ai-architect/architecture-contract.yaml`, `.ai-architect/implementation-plan.md`, and `ARCHITECTURE.md`
- **Skills Library:** `agents/skills/SKILLS-GUIDE.md`

## Development & Verification
- Check `package.json`, `biome.json`, and `knip.json` for available scripts and static checks.
- Run targeted lint, typecheck, and test commands before concluding code changes, and report exact outcomes and any skipped checks.
