# Agent Guide

Engineering entry point for **Home-Control-Dashboard**: a Persian RTL smart-home dashboard built with Next.js App Router, React, TypeScript, and Capacitor.

## Authority and safety

1. `docs/AI-HARDWARE-ACTION-BOUNDARY.md` — physical-device and live-action safety.
2. `.ai-architect/architecture-contract.yaml` — module boundaries and invariants.
3. This guide — repository conventions and verification.

Read the safety boundary and contract before changing live hardware behavior. Prefer simulations and read-only inspection; never imply a Worker acknowledgement proves actuation. Preserve existing device protocols and user data unless a task explicitly requires a compatible migration.

## Working rules

- Sync current work with the latest `main` before editing. Work on the assigned branch; push it and open a PR to `main` when direct `main` work is unavailable. Review and merge only as authorized.
- Keep diffs scoped. Follow nearby conventions; use TypeScript types at module boundaries, feature-local code for feature-specific behavior, and `lib/` only for genuinely shared runtime helpers.
- Keep presentation in `components/` and route composition in `app/`; device protocols, state, and actions belong in feature/domain services, not presentational components.
- Respect Persian RTL, keyboard/accessibility behavior, and reduced-motion support. Do not remove or weaken UI motion when the user's animation setting enables it.
- Never commit credentials, signing keys, local environment files, generated build output, or hardware dumps. `.env.example` may contain names and safe defaults only.
- Treat historical plans, reports, and archived specs as non-authoritative unless their status says current. Prefer implementation, active contracts, and maintained guides.
- Keep agent-facing prompt templates aligned with `docs/AGENT-INSTRUCTIONS.md`; make branch, Git, hardware, and verification permissions explicit and escalate missing or conflicting inputs.

## Repository map

| Path | Responsibility |
| --- | --- |
| `app/` | Next.js routes, root layout, metadata, global styles |
| `features/` | Auth, dashboard, IoT, lighting, and settings domains |
| `components/` | Shared UI, motion, charts, and visual primitives |
| `lib/` | Shared hooks, persistence, platform bridges, and utilities |
| `tests/` | Node-based regression tests and contract checks |
| `docs/` | Protocols, safety, architecture, operations, and testing guides |
| `scripts/`, `tools/` | Build, validation, and maintenance utilities |
| `rust/`, `assemblyscript/` | Optional/native and WebAssembly compute code |

## Release completion contract for AI agents

- The mobile updater consumes published GitHub Releases, not bare tags, drafts, or workflow artifacts. Native updates require the persistent signing identity documented in `DESIGN.md`.

## Verification

Install from the committed Bun lockfile (`bun ci`) with Bun 1.4.4 — the version pinned by `packageManager` in `package.json`, `BUN_VERSION` in `netlify.toml` and every workflow. Older Bun releases cannot read `bun.lock` (`Unknown lockfile version`). `package-lock.json` is not used and must not be re-added. Use the narrowest relevant checks, then broaden as the change warrants:

```sh
bun run typecheck
bun run lint
bun run lint:ox
bun run format:check
bun run test
bun run docs:check
```

`bun run build` creates the production app/export and may compile WebAssembly; run it for release/deployment-impacting changes. Do not run checks against live devices or production credentials. Report exact passes, failures, and skipped checks; do not call an unavailable check successful.
