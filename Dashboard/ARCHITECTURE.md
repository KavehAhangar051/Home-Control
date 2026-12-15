# Architecture Map

A fast, implementation-oriented map of **Home-Control-Dashboard**. Open the contract and task-specific module first; avoid reading historical plans as if they described runtime behavior.

## Runtime and data flow

```text
app routes/layout
  └─ feature screens (dashboard, settings, lighting)
      ├─ shared UI/components + feature hooks/stores
      └─ domain services/adapters
           ├─ local persistence (browser storage / IndexedDB)
           ├─ device transports (MQTT / local WebSocket / BLE bridges)
           └─ optional remote persistence/auth service
```

The web UI and Capacitor shell share the TypeScript app. Firmware, broker, Worker, and native platform implementations are external boundaries. An acknowledgement from one boundary is evidence only for that boundary, not proof that a physical device acted.

## Module boundaries

| Layer | Owns | Must not own |
| --- | --- | --- |
| `app/` | URL routes, root providers/layout, metadata, global styles | IoT protocol/state implementations |
| `features/<domain>/` | Domain state, selectors, components, hooks, services | Private implementation details of another feature |
| `components/` | Reusable presentation, accessible controls, motion, visualization | Device safety or transport policy |
| `lib/` | Cross-feature primitives, persistence, platform adapters, shared contracts | Feature-specific orchestration unless explicitly exported as a boundary |
| `docs/`, `rust/`, `assemblyscript/` | Specifications, operational guidance, specialized compute | Runtime behavior unless wired into app/build paths |

Feature entry points (`features/*/index.ts`) and explicit `public/` modules are the supported cross-feature API. Avoid importing another feature's private implementation. `knip.json` checks dependency cycles; Oxlint's `anti-slop/no-cross-feature-private-imports` guards private feature boundaries.

## Directory map

- `app/` — App Router pages, root layout, PWA endpoints, global CSS, `/editorial`.
- `features/auth/` — local/remote session and access control.
- `features/dashboard/` — shell, runtime composition, navigation and dashboard view.
- `features/iot/` — device models, stores, transports, workflows, spatial/canvas interfaces.
- `features/lighting/` — lighting-specific controls and behavior.
- `features/settings/` — user/system settings, platform features, updater UI.
- `components/` — shared UI, charts, motion and editorial primitives.
- `lib/` — reusable hooks, local DB, audio, notifications, Capacitor and versioning.
- `tests/` — focused Node tests and architectural/release contracts.
- `scripts/`, `tools/` — build, format, docs, release and lint helpers.
- `agents/skills/` — task procedures; `docs/` — maintained specs and operational guides.

## Invariants and entry points

1. Hardware safety and confirmation rules: [`docs/AI-HARDWARE-ACTION-BOUNDARY.md`](docs/AI-HARDWARE-ACTION-BOUNDARY.md).
2. Layer/ownership contract: [`.ai-architect/architecture-contract.yaml`](.ai-architect/architecture-contract.yaml).
3. RTL root and localization helpers: `app/layout.tsx`, `lib/i18n.tsx`, `lib/persianText.ts`.
4. Static output selection: `next.config.ts` (`GITHUB_PAGES` and `CAPACITOR_BUILD`); static exports cannot rely on request-time server behavior.
5. Local UI state and durable remote state are separate; distinguish local save, remote persistence, transport dispatch, and physical actuation outcomes.
6. Tests and static checks are defined in `package.json`; check their exact scope before choosing verification.

## Find by task

| Task | Start here |
| --- | --- |
| Dashboard UI/motion | `app/`, `features/dashboard/`, `components/`, `DESIGN.md` |
| Device transports/protocols | `features/iot/`, `docs/websocket-protocol-esp32.md`, `docs/websocket-protocol-keys-events.md` |
| Auth/settings/persistence | `features/auth/`, `features/settings/`, `lib/localDb/` |
| Capacitor/mobile | `capacitor.config.json`, `lib/capacitor/`, `docs/native/` |
| Voice/audio | `lib/audio/`, `docs/VOICE-AI-GUIDE.md`, `docs/smart-home-voice-intelligence.md` |
| Tests and checks | `tests/`, `package.json`, `docs/TESTING.md` |
