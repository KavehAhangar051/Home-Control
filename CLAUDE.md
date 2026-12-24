# Claude Code — Home-Control parent workspace

This is an adapter, not canonical policy. Read [AGENTS.md](AGENTS.md) in full before inspecting, editing, testing, committing, or publishing anything here. For synchronization, read [SYNC_ARCHITECTURE.md](SYNC_ARCHITECTURE.md); for Dashboard/Native releases, read [Dashboard/VERSIONING.md](Dashboard/VERSIONING.md); before touching a module, read that module's own `AGENTS.md` (`Dashboard/`, `Hardware/`, `Database/`).

## Agentic configuration (`.claude/`)

- `rules/` — path-scoped conventions loaded automatically for matching files.
- `skills/` — thin bridge to the project skill catalog in `Dashboard/agents/skills/`.
- `agents/` — feature-specific subagents with constrained tools and preloaded skills.
- `commands/` — repeatable inner-loop workflows (`/verify`, `/ui-audit`, `/voice-audit`, `/sync-audit`, `/pr-review`).
- `hooks/` + `settings.json` — deterministic formatting and Git-history safety enforcement.

Start with [Dashboard/agents/skills/SKILLS-GUIDE.md](Dashboard/agents/skills/SKILLS-GUIDE.md) and load only skills matching the task; [claude-code-best-practice](Dashboard/agents/skills/claude-code-best-practice/SKILL.md) documents this harness itself.

## Verification

Install with `bun ci` in `Dashboard/` (or at the parent workspace root). Use the narrowest relevant checks first: `bun run typecheck`, `bun run lint`, `bun run format:check`, `bun run version:check`, `bun run docs:check`. `bun run build` is for release-impacting changes. Report exact passes, failures, and skipped checks; never claim a build, device test, or release that was not executed.
