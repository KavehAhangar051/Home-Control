# Agent Guide

Engineering entry point for **Home-Control-Dashboard**: a Persian RTL smart-home dashboard built with Next.js App Router, React, TypeScript, and Capacitor.

## Authority and safety

1. `docs/AI-HARDWARE-ACTION-BOUNDARY.md` — physical-device and live-action safety.
2. `.ai-architect/architecture-contract.yaml` — module boundaries and invariants.
3. This guide — repository conventions and verification.
4. `agents/skills/SKILLS-GUIDE.md` and the matching skill — task-specific methods.

Read the safety boundary and contract before changing live hardware behavior. Prefer simulations and read-only inspection; never imply a Worker acknowledgement proves actuation. Preserve existing device protocols and user data unless a task explicitly requires a compatible migration.

## Working rules

- Sync current work with the latest `main` before editing. Work on the assigned branch; push it and open a PR to `main` when direct `main` work is unavailable. Review and merge only as authorized.
- Keep diffs scoped. Follow nearby conventions; use TypeScript types at module boundaries, feature-local code for feature-specific behavior, and `lib/` only for genuinely shared runtime helpers.
- Keep presentation in `components/` and route composition in `app/`; device protocols, state, and actions belong in feature/domain services, not presentational components.
- Respect Persian RTL, keyboard/accessibility behavior, and reduced-motion support. Do not remove or weaken UI motion when the user's animation setting enables it.
- Never commit credentials, signing keys, local environment files, generated build output, or hardware dumps. `.env.example` may contain names and safe defaults only.
- Treat historical plans, reports, and archived specs as non-authoritative unless their status says current. Prefer implementation, active contracts, and maintained guides.

## Repository map

| Path | Responsibility |
| --- | --- |
| `app/` | Next.js routes, root layout, metadata, global styles |
| `features/` | Auth, dashboard, IoT, lighting, and settings domains |
| `components/` | Shared UI, motion, charts, and visual primitives |
| `lib/` | Shared hooks, persistence, platform bridges, and utilities |
| `tests/` | Node-based regression tests and contract checks |
| `docs/` | Protocols, safety, architecture, operations, and testing guides |
| `agents/skills/` | On-demand task skills; read only the relevant skill(s) |
| `scripts/`, `tools/` | Build, validation, and maintenance utilities |
| `rust/`, `assemblyscript/` | Optional/native and WebAssembly compute code |

## Release completion contract for AI agents

- The mobile updater consumes published GitHub Releases, not bare tags, drafts, or workflow artifacts. Native updates require the persistent signing identity documented in `DESIGN.md`.

## Verification

Install from the committed Bun lockfile (`bun ci`). Use the narrowest relevant checks, then broaden as the change warrants:

```sh
bun run typecheck
bun run lint
bun run lint:ox
bun run format:check
bun run test
bun run docs:check
```

`bun run build` creates the production app/export and may compile WebAssembly; run it for release/deployment-impacting changes. Do not run checks against live devices or production credentials. Report exact passes, failures, and skipped checks; do not call an unavailable check successful.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
