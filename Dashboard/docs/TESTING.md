# Testing Guide — Home-Control-Dashboard

Concise testing and verification guide for **Home-Control-Dashboard** (complements `AGENTS.md` and `docs/AGENT-BASH-ENVIRONMENT.md`).

## 1. Test & Check Order
1. Start with targeted checks closest to the modified files (focused test files, typecheck, lint) before running broad or end-to-end suites.
2. Inspect `package.json`, `biome.json`, `knip.json`, and `tests/` to confirm exact script names and fixtures before running commands.

## 2. Safety & UI Motion Considerations
- Keep tests and UI previews isolated from live physical hardware endpoints, relays/contactors, locks, and real credentials per `docs/AI-HARDWARE-ACTION-BOUNDARY.md`.
- When **UI animations** are enabled in the dashboard, verify UI/motion behavior without removing or weakening animations solely for performance.

## 3. Reporting
- Clearly report which checks ran, what passed or failed, and any check that could not be executed in the current environment.
