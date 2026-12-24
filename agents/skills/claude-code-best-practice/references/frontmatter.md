# Frontmatter field reference (distilled)

Summarized from the upstream `best-practice/` guides (`claude-skills.md`, `claude-commands.md`, `claude-subagents.md`, `claude-memory.md`). Consult the [upstream repository](https://github.com/shanraisshan/claude-code-best-practice) for the full, frequently updated tables.

## Path-scoped rules (`.claude/rules/*.md`)

| Field | Purpose |
| --- | --- |
| `paths` | Glob list (relative to the primary working directory) that activates the rule only for matching files. |

Keep rules short and non-conflicting with `AGENTS.md`; a rule refines canonical policy for its paths, it does not restate it.

## Skills (`SKILL.md`)

| Field | Purpose |
| --- | --- |
| `name` | Skill identifier used for invocation. |
| `description` | Trigger text for the model ("use when ..."), not a summary. Kept concise. |
| `user-invocable` | `false` hides from `/` and makes the skill background knowledge for agents. |
| `paths` | Auto-activation globs (optional). |
| `allowed-tools` / `disallowed-tools` | Tool budget while the skill is active. |
| `context` / `agent` | `context: fork` runs the skill in an isolated subagent; `agent` selects its type. |
| `model` / `effort` | Opt-in model or effort override for the invocation. |

Skills are folders: keep `SKILL.md` short, move depth to `references/`, `examples/`, or `scripts/`, and include a **Gotchas** section of project-specific failure points.

## Commands (`.claude/commands/*.md`)

| Field | Purpose |
| --- | --- |
| `description` | What the command does; shown in autocomplete. |
| `argument-hint` | Expected arguments in autocomplete. |
| `disable-model-invocation` / `user-invocable` | Control manual vs automatic invocation. |
| `allowed-tools` / `disallowed-tools` | Tool budget for the command turn. |
| `model` / `effort` / `context` / `agent` | Optional execution overrides. |

Use commands for inner-loop workflows you repeat; keep them thin orchestrators that point at canonical docs, rules, and agents.

## Agents (`.claude/agents/*.md`)

| Field | Purpose |
| --- | --- |
| `name` | Agent identifier. |
| `description` | When the agent should be delegated to. |
| `tools` / `allowedTools` | Explicit constrained tool set. |
| `model` / `color` | Optional model choice and UI color. |

Prefer feature-specific agents with preloaded relevant skills over generic "backend engineer" or "qa" agents. State the agent's authority boundary explicitly (read-only vs edit, allowed Git actions, hardware safety).
