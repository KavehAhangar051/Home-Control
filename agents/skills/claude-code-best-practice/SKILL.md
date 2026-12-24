---
name: claude-code-best-practice
description: Use when configuring agentic engineering for Home-Control, adding Claude Code skills, commands, subagents, hooks, rules, or settings, or when improving how coding agents work in this monorepo (from vibe coding to agentic engineering).
license: MIT
metadata:
  source: "shanraisshan/claude-code-best-practice"
  version: "1.0.0"
---

# Claude Code Best Practice — Home-Control adaptation

Based on [shanraisshan/claude-code-best-practice](https://github.com/shanraisshan/claude-code-best-practice) ("from vibe coding to agentic engineering"). The goal is a **configured engineering system**, not a longer prompt: project memory prevents drift, path-scoped rules enforce conventions automatically, skills load domain knowledge on demand, specialized agents hold focused context, commands turn repeated inner loops into one-call workflows, and hooks/settings enforce behavior deterministically.

## Authority in this repository

Follow [parent AGENTS.md](../../../../AGENTS.md) and [Dashboard AGENTS.md](../../../AGENTS.md), [docs/AI-HARDWARE-ACTION-BOUNDARY.md](../../../docs/AI-HARDWARE-ACTION-BOUNDARY.md), and [VERSIONING.md](../../../VERSIONING.md) before any skill, config, or workflow change. This skill configures **how agents work**; it never weakens canonical policy. Root `CLAUDE.md` files are short adapters that redirect to `AGENTS.md`, not replacements.

## The 4-level journey (adoption order)

| Level | Layer | What changes in practice |
| --- | --- | --- |
| Low | Better prompting + plan mode | Scope the request, name the files, state the checks, plan before non-trivial edits. |
| Medium | `CLAUDE.md` + `.claude/rules/` | Persistent project memory and path-scoped conventions that load automatically. |
| High | `agents/skills/` + `.claude/agents/` | On-demand expertise and constrained, feature-specific subagents. |
| Pro | `.claude/commands/` + hooks + settings | Repeatable inner-loop workflows and harness-enforced safety/formatting. |

Read [references/framework.md](references/framework.md) for the full layer model and adoption order.

## Home-Control layer map

| Concern | Location | Rule |
| --- | --- | --- |
| Canonical policy | `AGENTS.md`, `Dashboard/AGENTS.md` | Never duplicated into adapters or skills. |
| Short adapters | `CLAUDE.md`, `Dashboard/CLAUDE.md`, `Database/CLAUDE.md`, `Hardware/CLAUDE.md` | Keep under 50 lines; redirect to canonical policy. |
| Path-scoped rules | `.claude/rules/*.md` (parent root) | Use `paths:` frontmatter so rules load only for matching files. |
| Domain skills | `Dashboard/agents/skills/<name>/SKILL.md` | One capability per folder; `references/` for depth; include a **Gotchas** section. |
| Specialized agents | `.claude/agents/*.md` | Feature-specific, constrained tools, preloaded skills; avoid generic "qa" agents. |
| Inner-loop commands | `.claude/commands/*.md` | Turn tasks done repeatedly into slash commands with frontmatter. |
| Deterministic enforcement | `.claude/settings.json`, `.claude/hooks/` | Permissions, formatting hook, git-history guard; no sound assets. |

Read [references/frontmatter.md](references/frontmatter.md) for frontmatter fields and [references/hooks-and-settings.md](references/hooks-and-settings.md) for hooks and settings patterns.

## Applying the skill to a task

1. Check the canonical policy first (`AGENTS.md`, module `AGENTS.md`, hardware boundary, versioning, sync architecture) before proposing agent-config changes.
2. Prefer the smallest effective layer: a path-scoped rule for conventions, a skill for reusable expertise, an agent for isolated context, a command for a repeated workflow, a hook only when the harness must enforce it deterministically.
3. Keep every new skill/command/agent scoped to a real Home-Control domain (Dashboard UI, Android voice, release sync) rather than copying generic examples from the upstream repo.
4. Keep `Dashboard/` ↔ `KavehAhangar051/Home-Control-Dashboard` synchronization in mind: root `.claude/` belongs to the parent workspace; `Dashboard/agents/skills/` belongs to the synced child module. Do not edit both copies of a module independently in one task.
5. Verify with the narrowest relevant checks (`typecheck`, `lint`, `format:check`, `version:check`, `docs:check`, JSON/JS syntax of config files) and report exact passes, failures, and skipped checks.

## Gotchas (highest-signal failure points)

- **Adapters are not policy.** Never copy `AGENTS.md` into `CLAUDE.md` or a skill; add a short pointer instead. Conflicts must resolve in favor of `AGENTS.md`.
- **Skill descriptions are triggers, not summaries.** Write "use when ..." so the model knows when to load the skill; put progressive detail in `references/`, not in a wall of text.
- **Do not railroad agents.** Give goals, constraints, and quality checks, not brittle step-by-step scripts for creative or investigative work.
- **Settings beat prose for deterministic rules.** Put permission and history guards in `.claude/settings.json` + hooks rather than "NEVER ..." paragraphs in markdown.
- **No blanket permissions, no secrets.** Scope `permissions.allow` to documented checks; put `ask` on destructive or release-affecting commands; never commit tokens, private settings, or signing material.
- **No live hardware from agent workflows.** Voice, hooks, and commands stay with simulations and read-only inspection; an acknowledgement never proves physical actuation.
- **No Playwright MCP or sound-asset hooks.** The dashboard's design workflow excludes Playwright and the upstream repository's audio hooks add binary assets unrelated to this project.
- **MCP servers are opt-in.** Do not add `npx`-launched MCP servers that fetch packages at runtime unless the user explicitly requests that integration.
- **Version and release metadata are not skill targets.** Do not bump `Dashboard/version.json` or create tags for agent-configuration changes that do not alter shipped runtime artifacts.

## References

- [references/framework.md](references/framework.md) — 4-level journey, layer responsibilities, and adoption order.
- [references/frontmatter.md](references/frontmatter.md) — frontmatter fields for rules, skills, commands, and agents.
- [references/hooks-and-settings.md](references/hooks-and-settings.md) — hooks, settings hierarchy, and Home-Control enforcement choices.
