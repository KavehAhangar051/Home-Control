# Agent Domain Guide

This guide defines domain responsibilities and boundaries for AI/SI agents working on **Home-Control-Dashboard**.

## 1. Priority Order on Conflict
1. Safety & hardware action boundaries (`docs/AI-HARDWARE-ACTION-BOUNDARY.md`)
2. Architecture contract & repository conventions (`.ai-architect/architecture-contract.yaml` and `AGENTS.md`)
3. Domain rules in this guide and task-specific skills (`agents/skills/`)

## 2. Core Domains
- **Dashboard & UI Layer:** Next.js / React / TypeScript components, controls, and state views; keep device protocol parsing and hardware safety rules out of presentation components.
- **Mobile & Native Layer:** Capacitor platform bridge, device APIs, and mobile build configurations; keep platform-specific guards isolated and verified.
- **Realtime & Hardware Control:** WebSocket/MQTT transports, microcontroller/ESP32 bridges, and physical actuators; strictly enforce `docs/AI-HARDWARE-ACTION-BOUNDARY.md` (defaulting to dry-run/simulation and requiring explicit confirmation for live/physical actions).
- **Voice, AI & Spatial Modules:** Voice recognition/intelligence, automation workflows, and 3D/spatial visualizations; validate inputs, fallback states, and test coverage.

## 3. Verification & Reporting
- Verify changes with targeted lint, typecheck, and test checks relevant to the touched domain, and report exact outcomes and any skipped checks.
