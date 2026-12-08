# Next cycle implementation specs

This directory holds the implementation-ready specifications for the current development cycle. Each document is scoped to one deliverable, states its acceptance criteria, and names the exact files expected to change.

These documents are planning artifacts, not architecture records. When a workstream ships, record the verified behavior in `ARCHITECTURE.md` (via `docs/architecture/INDEX.md`) and close the related row in `docs/TECH-DEBT.md`. Do not leave a shipped behavior described only here.

## Scope of this cycle

| # | Workstream | Specification | Primary outcome |
|---|---|---|---|
| 1 | Runtime performance and frame ownership | `RUNTIME-PERFORMANCE-EXECUTION.md` | Coalesced interaction frames, honored `animationsFps`, hidden-tab animation suspension |
| 2 | In-app diagnostics surface | `DIAGNOSTICS-PANEL-SPEC.md` | One read-only panel that attributes faults across firmware, transport, broker, Worker and runtime |
| 3 | Sensor analytics productization | `SENSOR-ANALYTICS-EXECUTION.md` | Per-sensor 24-hour statistics, freshness, thresholds and CSV export |
| 4 | Android install and update clarity | `ANDROID-UPDATE-EXPERIENCE-SPEC.md` | Artifact selection guidance, checksum guidance, in-app update and rollback visibility |
| 5 | Legacy contract reconciliation | `LEGACY-CONTRACT-RECONCILIATION.md` | Each of the 10 failing legacy assertions receives an owner decision and an action |

## Execution order and dependencies

```
5. Legacy contract reconciliation  ──┐  (unblocks a trustworthy green baseline)
1. Runtime performance            ──┤
2. Diagnostics panel              ──┼──> 4. Android update experience
3. Sensor analytics               ──┘
```

- Workstream 5 should start first. Shipping new behavior on a suite with 10 known-failing assertions makes every later regression ambiguous.
- Workstream 4 reuses the runtime, transport and version readings defined by workstream 2. Do not implement a second version-reading path inside the OTA section.
- Workstreams 1 and 3 are independent of each other and can run in parallel.

## Rules that apply to all five workstreams

1. **No unrequested features.** Each specification lists what is in scope and what is explicitly out of scope. Do not widen the scope mid-implementation.
2. **Unified dashboard primitives only.** No raw `<select>`, `<input type="checkbox">`, `<input type="time">`, or browser-native `title="..."` tooltips. Use `Select`, `Checkbox`, `TimeInput`, `Tooltip`, `Toggle` and `DashboardSlider`.
3. **Measurement before claims.** No document, commit message or pull request may claim a performance gain that was not measured under the procedure in `docs/performance/RUNTIME-EFFICIENCY-ROADMAP.md`.
4. **Verification gate.** `bun run check` must pass before every pull request. Lint, typecheck, Knip and Oxlint findings must not increase.
5. **File size discipline.** Keep new modules in the 200–300 line range, with roughly 400 lines as the hard ceiling. Split by responsibility rather than growing an existing file.
6. **No new `: any` or `as any`.** No empty `catch {}` blocks. Every new network or bridge call declares an explicit timeout and a bounded failure path.
7. **Persian UI copy, English code and documentation.** User-facing strings follow the existing dashboard tone; identifiers, comments and these specifications stay in English.
