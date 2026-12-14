# ARCHITECTURE.md — Fast AI / SI Repo Map

Purpose: Give AI/SI agents a compact, accurate map of **Home-Control-Dashboard** on first read so they open only relevant files and avoid reading unrelated directories or bloated docs.

## 1. System Shape
- **Frontend & App Shell:** Next.js App Router (`app/`), shared UI/motion/visualization building blocks (`components/`), and domain feature modules (`features/`).
- **Shared Utilities, Protocols & Platform Bridges:** Core helpers, WebSocket/device/capability utilities, local persistence, audio/notifications, and Capacitor native bridges (`lib/`).
- **Hardware, Embedded & Compute Modules:** Microcontroller/ESP32/sensor/transport specs and low-level modules (`docs/`, `rust/`, `assemblyscript/`).
- **Agent & Governance Layer:** Root and `.github/` instructions, `.ai-architect/` contracts/plans, and on-demand skills (`agents/skills/`).

## 2. Where To Look by Task Type
| Task Type | Start Here | Usually Skip |
| :--- | :--- | :--- |
| **Dashboard UI, layout, charts, motion** | `app/`, `components/`, `features/dashboard/`, `features/lighting/` | `rust/`, `assemblyscript/`, unrelated `agents/skills/` |
| **IoT, devices, WebSocket, protocols** | `features/iot/`, `lib/`, `docs/websocket-protocol-esp32.md`, `docs/websocket-protocol-keys-events.md` | `components/animate-ui/`, `components/custom-cursor/`, `components/dissolve/` |
| **Auth, user session, settings, sync** | `features/auth/`, `features/settings/`, `lib/authSessionBridge.ts`, `lib/localDb/` | `components/stageshow/`, 3D/visual skills |
| **Mobile / Android / Capacitor** | `capacitor.config.json`, `lib/capacitor/`, `lib/permissions.ts`, `lib/haptics.ts` | unrelated `agents/skills/` |
| **Voice / AI features** | `lib/audio/`, `docs/VOICE-AI-GUIDE.md`, `docs/smart-home-voice-intelligence.md` | unrelated feature folders |
| **Hardware safety & live actions** | `docs/AI-HARDWARE-ACTION-BOUNDARY.md`, `.ai-architect/architecture-contract.yaml` | bulk-reading `agents/skills/` |
| **Tests, linting, static checks** | `tests/`, `package.json`, `biome.json`, `knip.json`, `docs/TESTING.md` | large roadmap/audit docs unless requested |

## 3. Directory Map (High-Signal Paths)
- `app/` — Next.js routes, `layout.tsx`, `page.tsx`, global/theme styles, `download/`.
- `components/` — Reusable UI (`ui/`, `reui/`), headers/layout (`MasterHeader*`, `layout/`), charts/gauges (`charts/`, `gauge/`), motion/effects (`motion/`, `animate-ui/`, `dissolve/`, `custom-cursor/`, `stageshow/`).
- `features/` — Domain slices: `auth/`, `dashboard/`, `iot/`, `lighting/`, `settings/`.
- `lib/` — Shared runtime code: `audio/`, `capacitor/`, `contracts/`, `hooks/`, `localDb/`, `motion/`, `notifications/`, `versioning/`, plus capability, retry, frame/perf, and i18n/text helpers.
- `docs/` — Protocols, testing, security, reliability, hardware boundaries, and task/feature specs.
- `tests/` — Test suites and fixtures.
- `scripts/` & `tools/` — Build, check, and helper scripts.
- `rust/` & `assemblyscript/` — Native/Wasm or specialized compute modules.
- `agents/skills/` — On-demand skills; open only 1–3 matching the active task.
- `.ai-architect/` — `project-context.md`, `architecture-contract.yaml`, `implementation-plan.md`, `decisions/`.

## 4. Reading Rules for AI / SI
1. Check `docs/AI-HARDWARE-ACTION-BOUNDARY.md`, `.ai-architect/architecture-contract.yaml`, and `AGENTS.md` for rules and safety limits.
2. Open 2–4 targeted files matching the task instead of scanning whole trees or reading long historical/roadmap docs upfront.
3. Default to safe inspection/simulation for physical/hardware actions, and report exact check results before finishing.
