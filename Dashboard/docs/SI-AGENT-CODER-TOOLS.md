# SI Agent Coder Tools Guide

Tool selection and execution rules for **Home-Control-Dashboard** (complements `AGENTS.md` without repeating global rules).

- Inspect targeted files/symbols and check `package.json`, `biome.json`, `knip.json`, and `docs/AGENT-BASH-ENVIRONMENT.md` before running commands.
- Select relevant skills per `agents/skills/SKILLS-GUIDE.md`.
- Run narrow checks first (typecheck, lint, targeted tests), then broader suites when shared state or protocols change; report exact outcomes.
