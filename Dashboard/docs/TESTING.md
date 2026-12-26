# Testing and Verification

Use [`AGENTS.md`](../AGENTS.md) for repository rules and [`package.json`](../package.json) for authoritative script definitions. CI uses Bun 1.4.4 and Node.js 24 for dashboard quality checks.

## Commands

Install exactly from the committed lockfile, then choose checks relevant to the changed surface:

```sh
bun ci
bun run typecheck
bun run lint
bun run lint:ox
bun run format:check
bun run test
bun run docs:check
```

`bun run build` creates production output and may compile WebAssembly; reserve it for build/deployment-impacting changes. `bun run verify:ci` aggregates broad checks, including tests and dependency/cycle analysis. Inspect `package.json` before using aggregate commands because their scope can change.

## What each check covers

| Check | Scope |
| --- | --- |
| `typecheck` | TypeScript, no emit |
| `lint` | Biome lint over app, components, features, and lib |
| `lint:ox` | Oxlint rules, including architecture/anti-slop rules |
| `format:check` | Repository formatting contract |
| `test` | Node regression tests in `tests/*.test.mjs` |
| `docs:check` | Canonical documentation links and release/content contracts |
| `knip:check` | Unused exports/files/dependencies and dependency cycles |
| `build` | Production Next.js output plus configured WASM/export steps |

## Safety and reporting

- Never point automated tests or previews at production credentials, live MQTT brokers, or physical relays/locks/HVAC. Follow [`AI-HARDWARE-ACTION-BOUNDARY.md`](AI-HARDWARE-ACTION-BOUNDARY.md).
- Use focused tests for the changed behavior, then run broader static checks as appropriate. Do not treat a skipped, unavailable, or resource-aborted command as a pass.
- Report exact commands and outcomes. Visual changes also need RTL, keyboard, responsive, and reduced-motion review; hardware behavior still needs isolated simulation or authorized device validation.
