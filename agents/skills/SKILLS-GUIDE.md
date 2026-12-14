# Skills Guide — `agents/skills/`

This guide explains how AI/SI agents discover, select, maintain, and create skills under `agents/skills/` in **Home-Control-Dashboard**.

## 1. On-Demand Usage Rule
- `agents/skills/` is an on-demand reference library, not a mandatory pre-read list.
- Load only the 1–3 skills directly relevant to the current task so context stays focused and accurate.

## 2. Priority Order on Conflict
1. Safety & hardware action boundaries (`docs/AI-HARDWARE-ACTION-BOUNDARY.md`)
2. Architecture contract & repository conventions (`.ai-architect/architecture-contract.yaml` and `AGENTS.md`)
3. Skill instructions in `agents/skills/<skill-name>/`

## 3. Adding or Updating Skills
- Keep each skill scoped to a clear capability or engineering practice with concrete steps and constraints.
- Avoid duplicating global repository rules inside every skill; reference `AGENTS.md` and `docs/AI-HARDWARE-ACTION-BOUNDARY.md` when hardware safety or cross-cutting conventions apply.
- Report what was verified or tested after modifying skill files or guides.
