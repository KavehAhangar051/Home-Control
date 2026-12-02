---
name: refactor
description: 'Surgical code refactoring to improve maintainability without changing behavior. Covers extracting functions, renaming variables, breaking down god functions, improving type safety, eliminating code smells, and applying design patterns. Less drastic than repo-rebuilder; use for gradual improvements.'
license: MIT
---

# Refactor

Improve existing code structure and readability without changing observable behavior. Use for targeted cleanup, extracting focused functions, improving naming and type safety, and reducing code smells. Read [references/refactor-catalog.md](references/refactor-catalog.md) when detailed examples or the full operation catalog are needed.

## Home-Control Dashboard policy override

Follow `AGENTS.md` and `docs/TESTING.md`. Work directly on `main`; never create branches, worktrees, or pull requests. Do not add tests unless the project owner explicitly requests critical domain/protocol coverage. Never use Playwright or temporary/UI-detail tests. Use existing regression coverage and required lint/format/typecheck gates. Preserve hardware behavior, payloads, GPIO validation, stores, persistence, Worker/DB contracts, and static export. Keep the existing Add Segment overlay below in force when that specific UI is the target.
