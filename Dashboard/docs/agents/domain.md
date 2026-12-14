# Domain Guide for Agents — Home-Control-Dashboard

This guide defines domain expectations for AI/SI agents working on smart-home entities, telemetry, voice/automation controls, and device state in **Home-Control-Dashboard**.

## 1. Priority Order on Conflict
1. Safety & hardware action boundaries (`docs/AI-HARDWARE-ACTION-BOUNDARY.md`)
2. Architecture contract & repository conventions (`.ai-architect/architecture-contract.yaml` and `AGENTS.md`)
3. Domain rules in this guide and relevant `agents/skills/`

## 2. Domain Rules
- Keep entity states, telemetry parsing, and WebSocket/MQTT protocol handling well-typed and decoupled from UI rendering components.
- Handle missing, stale, or out-of-range sensor and device telemetry safely without assuming nominal values.
- Treat physical actuation, power/relay/contactor switching, locks, and safety-critical commands as high-impact per `docs/AI-HARDWARE-ACTION-BOUNDARY.md`.
- Report exact verification results and any unexecuted checks before finishing.
