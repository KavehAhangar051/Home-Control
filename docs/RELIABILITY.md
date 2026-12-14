# Reliability Guide

Reliability principles for **Home-Control-Dashboard** (complements `AGENTS.md` and `docs/AI-HARDWARE-ACTION-BOUNDARY.md`).

## Core Reliability Rules
- Handle network disconnects, WebSocket/MQTT interruptions, retries, and stale state gracefully without breaking UI responsiveness or active UI animations when enabled.
- Keep physical actuators, relays/contactors, locks, and live hardware commands fail-safe per `docs/AI-HARDWARE-ACTION-BOUNDARY.md`.
- Validate changes with targeted tests and checks and report exact outcomes and skipped checks.
