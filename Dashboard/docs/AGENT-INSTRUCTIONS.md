# Agent instruction map

This repository contains several agent-facing paths with different purposes. They are not interchangeable.

## Canonical policy

[`AGENTS.md`](../AGENTS.md) is the canonical repository policy for every coding agent. Read it before inspecting, editing, testing, committing, or publishing repository changes.

For release decisions, also read [`VERSIONING.md`](../VERSIONING.md). For structural changes, read [`docs/architecture/INDEX.md`](architecture/INDEX.md) first, then open only the relevant sections of [`ARCHITECTURE.md`](../ARCHITECTURE.md); do not read that file in full.

## Adapters and integrations

| Path | Purpose | Canonical? |
| --- | --- | --- |
| `AGENTS.md` | Repository-wide engineering, safety, verification, Git, and release policy | Yes |
| `CLAUDE.md` | Small adapter that redirects compatible assistants to `AGENTS.md` | No |
| `.github/copilot-instructions.md` | GitHub Copilot adapter/instructions | No |
| `.agents/plugins/` | Installed agent plugin configuration | No |
| `.claude/` (parent workspace root) | Claude Code agentic configuration: path-scoped rules, commands, specialized agents, hooks, and shared settings; adapts to `AGENTS.md` | No |
| `.claude/settings.json` | Repo-local Claude Code permissions (read-only Bun checks allowed, secret/keystore/`package-lock.json` access denied) and `PreToolUse` hook registration | No |
| `.claude/rules/` | Path-scoped Claude Code reminders (`rtl-ui-motion.md`, `hardware-safety.md`, `verification-bun.md`) linking to canonical docs | No |
| `.claude/commands/` | Repo-specific Claude Code slash commands (`/verify`, `/pr-check`) aligned with `AGENTS.md`, `docs/TESTING.md`, and safety contracts | No |
| `.claude/hooks/` | Lightweight `PreToolUse` safety hook (`pre-tool-safety.mjs`) blocking secret/keystore/`package-lock.json` edits and `npm install`/`ci` | No |
| `docs/AGENT-INSTRUCTIONS.md` | Human-readable map of these paths | No |

If an adapter conflicts with `AGENTS.md`, follow `AGENTS.md`. An adapter should point to the canonical policy rather than duplicate it.

## Prompt template contract

Reusable agent prompts must not override canonical policy. Each prompt must state its role, objective, context, inputs, constraints, process, output format, and quality checks. Branch, Git, hardware, and verification permissions must be explicit; missing or conflicting inputs must produce a short clarifying question or a blocked/needs-context status rather than invented facts.

## Parent repository context

`Dashboard/` is synchronised with the parent `Home-Control` repository through subtree history. When this repository is opened inside the parent repository, agents must also read the parent root `AGENTS.md` and `SYNC_ARCHITECTURE.md`. Do not independently edit both copies of the same module.

## Maintenance rule

When adding another assistant integration:

1. Keep the adapter short.
2. Redirect it to `AGENTS.md`.
3. Document its path and purpose in this file.
4. Do not copy the full canonical policy into the adapter.
5. Check new or changed prompt templates against the prompt template contract and its pass/fail checklist.
