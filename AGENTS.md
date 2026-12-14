# AGENTS.md — Home-Control-Dashboard Engineering Guide

## 1. Authority & Precedence
Always start development by following the repository rules and priority order:
1. `docs/AI-HARDWARE-ACTION-BOUNDARY.md` (hardware safety and live/physical action limits)
2. `.ai-architect/architecture-contract.yaml` (architectural boundaries and module rules)
3. `AGENTS.md` (this guide)
4. `agents/skills/SKILLS-GUIDE.md` and relevant skills under `agents/skills/`

Keep `CLAUDE.md` and `.github/copilot-instructions.md` concise entry points that defer to this hierarchy rather than duplicating conflicting rules.

## 2. Project Scope & Architecture
- **Home-Control-Dashboard** spans web dashboard UI, mobile/Capacitor integration, real-time device/WebSocket protocols, voice/AI workflows, and 3D/spatial views.
- Consult `.ai-architect/project-context.md` and `.ai-architect/implementation-plan.md` before introducing new cross-cutting abstractions or changing data/event contracts.
- Keep domain logic modular and well-typed; avoid scattering protocol or device-state rules across UI components.

## 3. Using `agents/skills/` & Research
- Always read `agents/skills/SKILLS-GUIDE.md` and actively use skills from `agents/skills/` during development without artificial skill-count restrictions when they help deliver better engineering work.
- Search the web for up-to-date technical references, documentation, and best practices whenever external research improves implementation accuracy and quality.

## 4. UI/UX & Motion Quality Rule
- Never degrade UI/UX quality, animations, transitions, or visual polish for performance when **UI animations** are enabled in the dashboard.

## 5. Git Workflow, Sync & Merging on `main`
- Because multiple contributors work in parallel on different areas, always sync/pull the latest changes from `main` before starting edits or development work.
- Commit and push changes to `main` in this repository; if direct push to `main` is not allowed or restricted, open a PR targeting `main`, review it promptly, and merge it quickly to minimize merge conflicts across parallel work.

## 6. Hardware & Automation Safety
- Treat physical outputs, power/relay/contactor switching, locks, and live device mutations as high-impact per `docs/AI-HARDWARE-ACTION-BOUNDARY.md`.
- Default to safe read/dry-run/test workflows unless explicit user confirmation is given for live or physical actions.

## 7. Chat Style, Verification & Reporting
- Keep chat explanations concise, useful, and focused on the task.
- Verify changes with appropriate project checks (lint, typecheck, tests, build checks) before finishing.
- Clearly distinguish observed command outputs from assumptions or skipped checks.
