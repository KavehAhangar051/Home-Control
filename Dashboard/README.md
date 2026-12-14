# Home-Control-Dashboard

Home-Control-Dashboard is a smart-home control platform. The Next.js and TypeScript dashboard connects to devices through WebSocket, MQTT, and hardware bridges. Capacitor provides mobile builds, with voice workflows and spatial views also available.

## Project guides
- Engineering rules: `AGENTS.md`, `CLAUDE.md`, and `.github/copilot-instructions.md`
- Hardware safety: `docs/AI-HARDWARE-ACTION-BOUNDARY.md` describes the safe defaults for read-only work and simulation, and when live actions require confirmation.
- Architecture: `.ai-architect/project-context.md`, `.ai-architect/architecture-contract.yaml`, `.ai-architect/implementation-plan.md`, and `ARCHITECTURE.md`
- Skills: `agents/skills/SKILLS-GUIDE.md`

## Releases and updates
The Android updater checks published GitHub Releases. A tag or draft release is not available to the updater.

## Development checks
Check `package.json`, `biome.json`, and `knip.json` for available scripts. Before submitting code changes, run the relevant lint, typecheck, and test commands; include any checks you could not run in your report.
