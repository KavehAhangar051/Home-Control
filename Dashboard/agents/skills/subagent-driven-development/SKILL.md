---
name: subagent-driven-development
description: Use when executing implementation plans with independent tasks in the current session
---

# Subagent-Driven Development

Use this workflow only when independent implementation tasks can be delegated and subagents are actually available. Read [references/subagent-workflow.md](references/subagent-workflow.md) for dispatch, task handoff, review, and completion details.

## Home-Control Dashboard execution override

- Work directly on `main`; never create branches, worktrees, or pull requests. Ignore generic branch-isolation and whole-branch steps in the reference.
- Parallelize independent research and read-only review only. Do not allow multiple agents to mutate the same working tree concurrently; serialize all writes through one coordinator and verify the combined diff.
- Do not claim to have dispatched subagents unless the runtime actually provides them. If unavailable, execute sequentially and report that limitation.
- Follow `AGENTS.md` and `docs/TESTING.md`; no new tests unless explicitly requested for critical domain/protocol logic, and never use Playwright.
- Preserve hardware behavior, payloads, validation, persistence, Worker/DB contracts, and static-export constraints.
