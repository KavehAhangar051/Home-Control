# Skills Guide — `agents/skills/`

How to use and maintain skills in `agents/skills/` for **Home-Control-Dashboard** (complements `AGENTS.md`).

- Read this guide and use relevant skills from `agents/skills/` without artificial count limits when they improve engineering quality.
- Keep individual skills focused on their specific capability and refer to `AGENTS.md` / `docs/AI-HARDWARE-ACTION-BOUNDARY.md` instead of copying global rules.
- Keep agent-facing prompt templates aligned with `docs/AGENT-INSTRUCTIONS.md`: state role, objective, context, inputs, constraints, process, output format, quality checks, and explicit Git/check permissions.
- Use `agents/skills/subagent-driven-development/PROMPT-QUALITY.md` as the maintained example for prompt audits, short/long forms, evaluation cases, and pass/fail checklists.
- Use `agents/skills/claude-code-best-practice/SKILL.md` when configuring agentic engineering (skills, commands, agents, path-scoped rules, hooks, settings) for this repository.
- Use `agents/skills/fmt-modern-formatting/SKILL.md` for C++ formatting and the vendored `{fmt}` library in `Hardware/`.
- Report verification results and skipped checks after skill or guide edits.
