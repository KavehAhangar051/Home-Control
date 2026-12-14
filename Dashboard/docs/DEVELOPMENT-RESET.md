# Development Reset Guide

Safe recovery steps for local environment or build/cache issues in **Home-Control-Dashboard** (complements `AGENTS.md` and `docs/AI-HARDWARE-ACTION-BOUNDARY.md`).

## Safe Recovery Workflow
1. Pull or sync latest `main` before resetting or re-running checks so parallel team changes are not lost.
2. Prefer targeted cache/build cleanup and dependency/check commands from `package.json`, `biome.json`, and `knip.json` over destructive git commands.
3. Never run unconfirmed live device/hardware resets or destructive repository commands without explicit approval.
4. Report exact commands run, observed outcomes, and any skipped checks.
