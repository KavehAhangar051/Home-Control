# Agentic hooks — Home-Control

Configured in [`../settings.json`](../settings.json) and managed by the [claude-code-best-practice](../../Dashboard/agents/skills/claude-code-best-practice/SKILL.md) skill.

| Event | Script | Purpose |
| --- | --- | --- |
| `PostToolUse` (`Edit\|Write`) | [`format-changed.mjs`](format-changed.mjs) | Formats edited Dashboard `app/`, `components/`, `features/`, `lib/` source files with the repo-pinned Biome CLI. |
| `PreToolUse` (`Bash`) | [`guard-git-safety.mjs`](guard-git-safety.mjs) | Blocks `git pull`, force-push, history rewrite, and release-tag deletion as required by the root `AGENTS.md`. |

Both hooks are best-effort and read Claude Code's JSON payload from stdin. To disable all hooks for a personal session, set `"disableAllHooks": true` in `.claude/settings.local.json` (git-ignored). Never place secrets or machine-specific paths in these committed scripts.
