# Agent Domain Guide

Domain boundaries for **Home-Control-Dashboard** (complements `AGENTS.md` and `.ai-architect/architecture-contract.yaml`).

- **UI & Dashboard (`app/`, `components/`, `features/dashboard/`, `features/lighting/`):** Keep protocol/hardware logic out of UI; preserve UI animations when enabled.
- **Mobile & Native (`capacitor.config.json`, `lib/capacitor/`, `lib/permissions.ts`, `lib/haptics.ts`):** Isolate platform guards and verify mobile build/config impact.
- **Realtime & Hardware (`features/iot/`, `lib/`, `docs/websocket-protocol-*.md`, `rust/`, `assemblyscript/`):** Enforce `docs/AI-HARDWARE-ACTION-BOUNDARY.md`.
- **Auth & Settings (`features/auth/`, `features/settings/`, `lib/authSessionBridge.ts`, `lib/localDb/`):** Keep session, settings, and local sync boundaries consistent.
- **Voice & AI (`lib/audio/`, `docs/VOICE-AI-GUIDE.md`, `docs/smart-home-voice-intelligence.md`):** Handle fallbacks and voice/AI constraints cleanly.
