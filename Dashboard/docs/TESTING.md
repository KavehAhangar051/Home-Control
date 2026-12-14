# Testing Guide

Testing and verification rules for **Home-Control-Dashboard** (complements `AGENTS.md`, `package.json`, `biome.json`, and `knip.json`).

## Test Strategy
- Start with targeted unit/integration tests, typecheck, and lint/static checks for touched modules before running broader suites.
- Keep tests isolated from live physical hardware and production credentials; respect `docs/AI-HARDWARE-ACTION-BOUNDARY.md`.
- Preserve UI animation behavior when testing animated dashboard flows, and report exact pass/fail results and skipped checks.
