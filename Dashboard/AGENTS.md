# AGENTS.md — Home-Control-Dashboard Engineering Guide

## 1. Authority & Precedence
When guidance exists across multiple files in this repository, follow this order:
1. `docs/AI-HARDWARE-ACTION-BOUNDARY.md` (hardware safety and live/physical action limits)
2. `.ai-architect/architecture-contract.yaml` (architectural boundaries and module rules)
3. `AGENTS.md` (this guide)
4. Task-specific skills under `agents/skills/` (guided by `agents/skills/SKILLS-GUIDE.md`)

Always read `agents/skills/SKILLS-GUIDE.md` and follow the repository rules before starting development or edits. Keep `CLAUDE.md` and `.github/copilot-instructions.md` concise entry points that defer to this hierarchy rather than duplicating conflicting rules.

## 2. Project Scope, UI/UX & Motion Quality
- **Home-Control-Dashboard** spans web dashboard UI, mobile/Capacitor integration, real-time device/WebSocket protocols, voice/AI workflows, and 3D/spatial views.
- Consult `.ai-architect/project-context.md` and `.ai-architect/implementation-plan.md` before introducing new cross-cutting abstractions or changing data/event contracts.
- Keep domain logic modular and well-typed; avoid scattering protocol or device-state rules across UI components.
- **UI/UX & Animation Preservation:** Never degrade UI/UX quality, visual polish, animations, or transitions for performance when **UI animations** are enabled in the dashboard. Preserve animations and transitions as much as possible when UI animations are active, and only scale back or optimize safely when explicitly appropriate or disabled.

## 3. Using `agents/skills/` & External Research
- Always read `agents/skills/SKILLS-GUIDE.md` and actively use skills from `agents/skills/` during development—there is no restriction on using skills whenever helpful for the task.
- Use web search when helpful to gather accurate, up-to-date technical information and apply those findings to produce higher-quality, more professional engineering results.
- Keep chat explanations concise, high-signal, and focused on the work at hand.

## 4. Team Sync, Git Workflow & Hardware Safety
- **Sync Before Starting:** Multiple collaborators work in parallel on different parts of the repository. Always pull/fetch the latest `main` before starting any work, edit, or task so changes build on the latest state and minimize conflicts.
- **Commit / Push / Fast PR Merge:** Commit and push changes to `main` when possible; if direct push to `main` is not possible or team workflow favors faster conflict avoidance during parallel work, open a pull request targeting `main`, review it promptly, and merge it into `main` quickly.
- **Hardware & Automation Safety:** Treat physical outputs, power/relay/contactor switching, locks, and live device mutations as high-impact per `docs/AI-HARDWARE-ACTION-BOUNDARY.md`. Default to safe read/dry-run/test workflows unless explicit user confirmation is given for live or physical actions.

## 5. Verification & Reporting
- Verify changes with appropriate project checks (lint, typecheck, tests, build checks) before finishing.
- Clearly distinguish observed command outputs from assumptions or skipped checks.
