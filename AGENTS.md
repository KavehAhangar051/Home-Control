# AGENTS.md — Home-Control-Dashboard Engineering Guide

Primary engineering guide for **Home-Control-Dashboard** (Next.js/TypeScript web UI, Capacitor mobile, WebSocket/MQTT & hardware bridges, voice/AI workflows, and 3D/spatial views).

## Precedence
1. `docs/AI-HARDWARE-ACTION-BOUNDARY.md` (hardware safety & physical action limits)
2. `.ai-architect/architecture-contract.yaml` (architectural boundaries)
3. `AGENTS.md` (this guide)
4. `agents/skills/SKILLS-GUIDE.md` & matching skills in `agents/skills/`

## Core Rules
- **Skills & Web Research:** Read `agents/skills/SKILLS-GUIDE.md` and actively use skills from `agents/skills/` without artificial count limits; search the web when external docs or best practices improve accuracy.
- **UI/UX & Motion:** Never reduce UI/UX quality, animations, or transitions for performance when **UI animations** are enabled in the dashboard.
- **Git & Parallel Work on `main`:** Sync/pull latest `main` before editing; commit and push directly to `main`, or open a PR to `main`, review, and merge quickly to avoid conflicts across parallel contributors.
- **Verification & Chat:** Run relevant checks before finishing, report exact results and skipped checks, and keep chat explanations brief and task-focused.

### Release completion contract for AI agents

- The mobile updater discovers **published GitHub Releases**, not bare tags, drafts or workflow artifacts. Native updates require the persistent signing identity documented in `DESIGN.md`.
