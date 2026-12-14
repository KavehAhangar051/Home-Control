# Reliability Guide — Home-Control-Dashboard

Concise reliability and resilience guide for **Home-Control-Dashboard** (complements `AGENTS.md` and `docs/AI_ACTIONS_FAILURE_REVIEW.md`).

## 1. Resilience Principles
- Handle transient network drops, WebSocket/MQTT disconnects, retries, and missing/stale telemetry safely with clear fallback states (`lib/resilience.ts`, `lib/dynamicRetry.ts`, `lib/asyncScheduler.ts`).
- Keep local state/persistence (`lib/localDb/`, `lib/authSessionBridge.ts`) and UI state predictable across reconnects and reloads.

## 2. Hardware & UI Safeguards
- Follow `docs/AI-HARDWARE-ACTION-BOUNDARY.md` for physical actuators, relays/contactors, locks, and live hardware actions; fail safe when device state or interlock safety is uncertain.
- Preserve UI animations and transitions when **UI animations** are enabled in the dashboard rather than stripping motion for performance.
- Report observed verification results and any skipped checks.
