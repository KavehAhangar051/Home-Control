# Reliability Guide — Home-Control-Dashboard

Concise reliability and resilience guide for **Home-Control-Dashboard** (complements `AGENTS.md` and `docs/AI_ACTIONS_FAILURE_REVIEW.md`).

## 1. Resilience Principles
- Handle transient network drops, WebSocket/MQTT disconnects, retries, and missing/stale telemetry safely with clear fallback states (`lib/resilience.ts`, `lib/dynamicRetry.ts`, `lib/asyncScheduler.ts`).
- Keep local state/persistence (`lib/localDb/`, `lib/authSessionBridge.ts`) and UI state predictable across reconnects and reloads.

## 2. Hardware & UI Safeguards
- Follow `docs/AI-HARDWARE-ACTION-BOUNDARY.md` for physical actuators, relays/contactors, locks, and live hardware actions; fail safe when device state or interlock safety is uncertain.
- Preserve UI animations and transitions when **UI animations** are enabled in the dashboard rather than stripping motion for performance.
- Report observed verification results and any skipped checks.

## 3. Integration-point audit — 14 December 2026

- `features/auth/services/authClient.ts` wraps Worker fetches in an `AbortController` deadline and clears its timer in `finally`; the auth session identity is checked before and after the request to prevent stale-session results from being applied.
- `features/settings/services/ota/otaReleaseService.ts` passes through an optional caller `AbortSignal`. The resolver itself does not impose a deadline, so callers must provide cancellation when their UI lifecycle or request budget requires it.
- Static/optional resource fetches in `lib/fonts.ts`, `lib/pixelFont.ts`, `components/reui/emoji-picker.tsx`, `features/settings/services/daily-icons/dailyIconStorage.ts`, `features/iot/workers/sensorStatsWasm.ts`, and `features/iot/components/canvas/wireParticles.worker.ts` do not impose module-owned timeouts. Several intentionally fall back when the asset is unavailable; however, a request that never settles can keep a shared load pending. This is tracked in `docs/TECH-DEBT.md`; do not alter cache/retry or shared-promise behavior without focused verification.
- Settled lighting persistence failures now emit scoped console warnings with the affected analog pin or digital pin set; the lighting engine still treats dispatch and Cloudflare persistence as separate outcomes, and the function remains non-throwing to preserve its existing stop/settle behavior. A warning is not evidence of physical actuation or a successful Worker write.
- Authenticated preference synchronization now logs rejected hydration and returned/thrown save failures with operation context. A rejected hydration also clears its in-flight flag; account-switch cancellation still prevents stale results from being applied. The Worker preference payload and local profile fallback are unchanged.
- No new listener-cleanup, bounded-queue, or live-state lost-update regression was confirmed in this source-level pass. Existing IoT retry, queue, sync, and auth session seams remain unchanged.
- This audit did not exercise a browser, native WebView, broker, Worker, database, or physical device. See the dated verification record in `docs/TESTING.md`.
