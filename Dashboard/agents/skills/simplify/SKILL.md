---
name: simplify
description: Simplify recently modified code for clarity and consistency while preserving observable behavior and repository-specific conventions.
---

# Simplify

Review only code changed for the current task unless the user explicitly requests a broader refactor. Prefer readable, explicit code over clever compression.

## Workflow

1. Read and follow the repository-root `AGENTS.md`; it takes precedence over generic style advice.
2. Inspect the changed code in context and identify duplication, unnecessary nesting, redundant state, one-use abstractions, and comments that merely restate the code.
3. Make the smallest behavior-preserving improvements. Preserve public contracts, hardware constraints, payloads, validation, persistence, accessibility, RTL, and performance safeguards.
4. Do not impose conventions from another repository or an external generic guide when they conflict with this project's established patterns.
5. Run the repository-required lint, format, and typecheck gates after the complete batch. Do not claim a simplification is safe without checking the actual diff and verification output.

## Home-Control Dashboard boundaries

- Follow `AGENTS.md` and `docs/TESTING.md`.
- Work directly on `main`; do not create branches or worktrees.
- Do not add tests unless the project owner explicitly requests critical domain/protocol coverage.
- Never use Playwright or add temporary/UI-detail tests.
- Preserve hardware behavior, MQTT/WebSocket payloads, GPIO validation, stores, persistence, Worker/DB contracts, and static export.
- For Add Segment, keep the existing form hook as the single owner of form state, validation, and segment creation. Preserve modal focus lifecycle, inertness, scroll lock, radio semantics, lazy loading, and design-system primitives.
