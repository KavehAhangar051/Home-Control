# Development Reset Guide — Home-Control-Dashboard

Safe environment and workspace reset rules for **Home-Control-Dashboard** (complements `AGENTS.md` and `docs/AGENT-BASH-ENVIRONMENT.md`).

## 1. Safe Reset Workflow
- Pull latest `main` before starting work or resetting local state so parallel changes are not lost.
- Prefer scoped resets (specific caches, build artifacts, or local dev state) over destructive git/filesystem commands unless explicitly requested.

## 2. Hardware & Reporting
- Never trigger unconfirmed live hardware commands or device flashes per `docs/AI-HARDWARE-ACTION-BOUNDARY.md`.
- Report exact command outcomes and any skipped checks.
