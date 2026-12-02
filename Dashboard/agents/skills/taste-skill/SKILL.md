---
name: taste-skill
description: Anti-slop frontend skill for landing pages, portfolios, and redesigns. The agent reads the brief, infers the right design direction, and ships interfaces that do not look templated. Real design systems when applicable, audit-first on redesigns, strict pre-flight check.
---

# Taste Skill

Apply anti-slop visual direction to landing pages, portfolios, and redesigns. Read [references/taste-skill-guide.md](references/taste-skill-guide.md) when this skill is appropriate; it contains the detailed design dials, system selection, layout rules, and pre-flight checks.

## Home-Control Dashboard scope boundary

The upstream skill explicitly excludes dashboards, data tables, and multi-step product UI. Do not use it to redesign the Home-Control Dashboard control interface. Use `improve-app`, `impeccable`, `frontend-ui-engineering`, and the focused `better-*` skills instead. Follow `DESIGN.md` and preserve existing product patterns.
