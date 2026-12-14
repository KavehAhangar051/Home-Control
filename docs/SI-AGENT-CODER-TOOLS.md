# SI Agent Coder Tools Guide

This document defines how Software Intelligence (SI) and coding agents should select tools, inspect repository state, load skills, and verify changes in **Home-Control-Dashboard**.

## 1. Discovery & Context Gathering
- Prefer targeted file and symbol inspection over broad scans or unverified assumptions.
- Check `AGENTS.md` and `.ai-architect/` (`project-context.md`, `architecture-contract.yaml`, `implementation-plan.md`) before making cross-module changes.
- Check `docs/AGENT-BASH-ENVIRONMENT.md` and `package.json` to confirm available runtimes, package managers, and verification scripts before running shell commands.

## 2. Targeted Skill Selection (`agents/skills/`)
- `agents/skills/` contains specialized skills (architecture, UI/design, performance, security, testing, debugging, and domain modules).
- Select only the 1–3 skills directly relevant to the active task; avoid loading unrelated skills into context.
- Follow `agents/skills/SKILLS-GUIDE.md` when creating, updating, or organizing skills.

## 3. Safe Editing & Hardware Boundary
- Before modifying hardware, WebSocket device protocols, or voice/automation action pipelines, review `docs/AI-HARDWARE-ACTION-BOUNDARY.md`.
- Keep diffs focused on the requested feature, bugfix, or refactor; avoid unrelated churn across documentation or build artifacts.

## 4. Verification Before Completion
- Run the narrowest relevant checks first (typecheck, lint, targeted tests), then broader suite checks when changes touch shared state, protocols, or build pipelines.
- Explicitly report what passed, what failed, and any check that could not be run in the current environment.
