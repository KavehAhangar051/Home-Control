# ARCHITECTURE.md — Fast AI / SI Orientation Map

Use this file at the start of a session or task to understand **Home-Control-Dashboard** quickly and open only the files relevant to your work—avoiding broad repository scans and unrelated files.

## 1. System at a Glance
- **Web Dashboard & UI:** Next.js + React + TypeScript (`app/`, `components/`, `features/`, `lib/`, `styles/`).
- **Mobile & Native Layer:** Capacitor integration and native/mobile docs/config (`capacitor.config.json`, `docs/native/`, `docs/ANDROID-*.md`, `docs/IOS-*.md`).
- **Realtime, Device & Hardware Bridges:** WebSocket/BLE/ESP32/device protocols and safety boundaries (`docs/websocket-protocol-*.md`, `docs/BLE-TRANSPORT.md`, `docs/AI-HARDWARE-ACTION-BOUNDARY.md`).
- **Voice, AI & Spatial Views:** Voice recognition/intelligence, automation workflows, and 3D/spatial features (`docs/VOICE-AI-GUIDE.md`, `docs/smart-home-voice-intelligence.md`, `docs/3D-SPATIAL-VIEW-IMPLEMENTATION-PROMPT.md`).
- **Alternative / Experimental Runtimes:** `rust/` and `assemblyscript/` (touch only when the task targets them).

## 2. Where to Look by Task Type
| Task Type | Read First (Targeted) | Avoid Reading Unless Needed |
| :--- | :--- | :--- |
| **UI, Layout & Styling** | `app/`, `components/`, `features/`, `styles/`, `DESIGN.md` | `rust/`, `assemblyscript/`, unrelated `docs/` |
| **WebSocket / Device Protocols** | `docs/websocket-protocol-esp32.md`, `docs/websocket-protocol-keys-events.md`, `docs/AI-HARDWARE-ACTION-BOUNDARY.md` | UI styling files, `CHANGELOG.md`, `NATIVE-APP-ROADMAP.md` |
| **Hardware & Actuation Safety** | `docs/AI-HARDWARE-ACTION-BOUNDARY.md`, `.ai-architect/architecture-contract.yaml` | Feature/UI files unrelated to device execution |
| **Mobile / Capacitor / Voice / 3D** | `capacitor.config.json`, relevant `docs/*` for that module, `agents/skills/` (only 1–3 matching skills) | Entire `agents/skills/` catalog or large roadmaps |
| **Tests, Lint & Code Quality** | `package.json`, `biome.json`, `knip.json`, `tests/`, `docs/TESTING.md` | `CHANGELOG.md`, `ARCHITECTURE-CONFORMANCE.md` |

## 3. Rules to Prevent Context Waste & Unsafe Actions
- **Open only relevant files:** Inspect specific directories/files for your task instead of loading large docs (`CHANGELOG.md`, `NATIVE-APP-ROADMAP.md`, `ARCHITECTURE-CONFORMANCE.md`) or scanning every skill in `agents/skills/`.
- **Precedence:** Always respect `docs/AI-HARDWARE-ACTION-BOUNDARY.md`, `.ai-architect/architecture-contract.yaml`, and `AGENTS.md`.
- **Hardware safety:** Default to read, simulation, or dry-run for physical actuators, relays/contactors, locks, and live device actions unless explicit confirmation and safe boundaries are established.
- **Verify & report:** Run relevant checks and report exact results along with any skipped checks.
