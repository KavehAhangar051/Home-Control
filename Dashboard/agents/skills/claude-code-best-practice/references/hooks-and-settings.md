# Hooks and settings patterns

Distilled from the upstream `best-practice/claude-settings.md` and `tips/` guidance, adapted to Home-Control.

## Settings hierarchy (highest to lowest)

1. Managed settings (organization-enforced, cannot be overridden).
2. CLI flags.
3. `.claude/settings.local.json` (personal, git-ignored).
4. `.claude/settings.json` (team-shared, committed).
5. `~/.claude/settings.json` (user global).

`deny` always wins over `allow`; array settings such as `permissions.allow` concatenate across scopes. Keep shared settings safety-focused and put personal preferences (model, output style, sound) in local settings.

## Using settings for deterministic behavior

Put harness-enforced rules in `.claude/settings.json` instead of repeating "NEVER ..." in `CLAUDE.md`:

- `permissions.allow`: narrow, documented check commands (typecheck, lint, format, JSON/syntax checks).
- `permissions.ask`: destructive operations (`rm -rf`), Git history changes, release tags, and PR merges.
- `respectGitignore: true`: avoid reading generated build output and local environment files.

## Hooks that fit this repository

| Event | Hook | Why |
| --- | --- | --- |
| `PostToolUse` (`Edit\|Write`) | `format-changed.mjs` | Formats edited Dashboard source files with the repo-pinned Biome so diffs stay clean (the upstream "auto-format the last 10%" pattern). |
| `PreToolUse` (`Bash`) | `guard-git-safety.mjs` | Blocks `git pull`, force-push, history rewrite, and release-tag deletion before execution, matching canonical `AGENTS.md`. |

Hooks read Claude Code's JSON payload from stdin and emit JSON on stdout; failures must be silent or explicit and never corrupt the transcript. Disable all hooks locally with `"disableAllHooks": true` in `.claude/settings.local.json`.

## Deliberately excluded from upstream

- **Audio hook scripts and sound assets.** They add megabytes of binary files unrelated to this project.
- **Playwright MCP.** The dashboard design workflow excludes Playwright.
- **Blanket `Bash(*)` / `Edit(*)` allowlists and personal spinner verbs.** Scope permissions to documented project commands.
- **Runtime `npx`-launched MCP servers.** Keep MCP opt-in to avoid unpredictable network downloads.
