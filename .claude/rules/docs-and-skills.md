---
paths:
  - "**/*.md"
  - "Dashboard/agents/skills/**"
---

# Documentation and skills conventions

- `AGENTS.md` (parent and child) is canonical. `CLAUDE.md`, `agents/README.md`, and `.github/copilot-instructions.md` are short adapters that redirect to it; never copy canonical policy into them.
- Keep agent-facing prompt templates aligned with `Dashboard/docs/AGENT-INSTRUCTIONS.md`: role, objective, context, inputs, constraints, process, output format, quality checks, and explicit Git/hardware/verification permissions.
- Skills live in `Dashboard/agents/skills/<name>/SKILL.md` with a trigger-oriented `description`, focused scope, progressive `references/` depth, and a Gotchas section. Do not duplicate global rules inside a skill.
- Use relative links between docs; verify canonical doc links with `npm run docs:check` in `Dashboard/`.
- Historical plans, roadmaps, and audits are non-authoritative unless marked current; when code and docs disagree, the code wins and the doc must be corrected.
