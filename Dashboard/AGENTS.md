# AGENTS.md — Home-Control-Dashboard Engineering Guide

## 1. Authority & Precedence
When guidance exists across multiple files in this repository, follow this order:
1. `docs/AI-HARDWARE-ACTION-BOUNDARY.md` (hardware safety and live/physical action limits)
2. `.ai-architect/architecture-contract.yaml` (architectural boundaries and module rules)
3. `AGENTS.md` (this guide)
4. Task-specific skills under `agents/skills/`

Keep `CLAUDE.md` and `.github/copilot-instructions.md` concise entry points that defer to this hierarchy rather than duplicating conflicting rules.

## 2. Project Scope & Architecture
- **Home-Control-Dashboard** spans web dashboard UI, mobile/Capacitor integration, real-time device/WebSocket protocols, voice/AI workflows, and 3D/spatial views.
- Consult `.ai-architect/project-context.md` and `.ai-architect/implementation-plan.md` before introducing new cross-cutting abstractions or changing data/event contracts.
- Keep domain logic modular and well-typed; avoid scattering protocol or device-state rules across UI components.

## 3. Using `agents/skills/` Effectively
- Treat `agents/skills/` as an on-demand library: open only the specific skills needed for the current task.
- Prefer concrete engineering rules and verification steps over verbose boilerplate.

## 4. Hardware & Automation Safety
- Treat physical outputs, power/relay/contactor switching, locks, and live device mutations as high-impact per `docs/AI-HARDWARE-ACTION-BOUNDARY.md`.
- Default to safe read/dry-run/test workflows unless explicit user confirmation is given for live or physical actions.

## 5. Verification & Reporting
- Verify changes with appropriate project checks (lint, typecheck, tests, build checks) before finishing.
- Clearly distinguish observed command outputs from assumptions or skipped checks.

### Release completion contract for AI agents

- The mobile updater discovers **published GitHub Releases**, not bare tags, drafts or workflow artifacts. Native updates require the persistent signing identity documented in `DESIGN.md`.
