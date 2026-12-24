# From vibe coding to agentic engineering — adapted framework

Adapted from [shanraisshan/claude-code-best-practice](https://github.com/shanraisshan/claude-code-best-practice) (`vibe-to-agentic-framework`). The journey is cumulative: each layer builds on the previous one and reduces the chance that a prompt drifts from this repository's architecture and safety contracts.

## The problem being solved

Without structure, every prompt starts from zero: an agent invents endpoints, ignores Persian RTL conventions, picks the wrong state layer, skips verification, or touches live hardware. With a configured harness, the same request lands in the right module, reuses existing primitives, passes the documented checks, and reports what it could not verify.

## 4-level progression

1. **Low — scoped prompting and plan mode.** Name the target files, constraints, and verification gates; plan non-trivial changes before editing. This helps one interaction but creates no lasting project knowledge.
2. **Medium — project memory (`CLAUDE.md`) and path-scoped rules (`.claude/rules/`).** `CLAUDE.md` files load up the directory tree at startup and lazily when descending into a module. Rules with `paths:` globs load only when the agent touches matching files, so conventions are enforced without repeating them in prompts.
3. **High — skills (`Dashboard/agents/skills/`) and specialized agents (`.claude/agents/`).** Skills package domain expertise with progressive disclosure (`SKILL.md` + `references/`). Feature-specific subagents carry preloaded skills and constrained tools, keeping the main context clean and giving separate context windows for review or parallel work.
4. **Pro — commands (`.claude/commands/`), hooks, and settings (`.claude/settings.json`).** Commands encode repeated inner loops (verify, UI audit, sync check). Hooks automate the last 10% (formatting) and block forbidden history operations. Settings enforce permissions deterministically so policy does not rely on prose alone.

## Command → Agent → Skills composition

The highest-value pattern is a thin command that delegates to a specialized agent, which loads only the skills relevant to its domain. In Home-Control this maps to:

- `/ui-audit` → `dashboard-ui-engineer` → `better-layout`, `better-accessibility`, `better-ui`
- `/voice-audit` → `android-voice-engineer` → voice safety gate + native TinyASR templates
- `/sync-audit` → `release-sync-auditor` → `SYNC_ARCHITECTURE.md` + `VERSIONING.md`

Commands stay orchestrators; agents hold the focused context; skills hold the reusable knowledge.

## Monorepo-specific constraints

- `Dashboard/`, `Hardware/`, and `Database/` are bidirectional subtrees of dedicated child repositories. Root `.claude/` belongs to the parent workspace; `Dashboard/agents/skills/` belongs to the Dashboard subtree. Never edit both copies of one module independently in the same task.
- Canonical policy is always `AGENTS.md` (root and child), never a `CLAUDE.md` adapter or a skill.
- Agent configuration changes that do not alter shipped runtime artifacts do not bump product versions or create release tags.
