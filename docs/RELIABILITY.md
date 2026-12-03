# Reliability

## Integration-Point Audit
| Dependency | Timeout | Circuit breaker | Bulkhead / Bound | Retry policy | Status |
|---|---|---|---|---|---|
| Cloudflare Worker `GET /config` | 8000ms (`AbortController` via `createTimeoutSignal`) | `cloudflareCircuitBreaker` (trips after 3 transient/5xx failures, 30s reset, half-open single probe) | Latest config cached in memory/Zustand store; 4xx never retried/tripped | 3 attempts, 250ms–2000ms exponential backoff + full jitter (skip 4xx & `CircuitOpenError`) | Hardened (Phase 7) |
| Cloudflare Worker `POST /config`, `/pins/:pin`, `/pins/batch` | 8000ms (`createTimeoutSignal`) | Shared `cloudflareCircuitBreaker` fast-fails when OPEN | Serialized single-flight queue on `persistStoreConfigToCloudflare` | Non-idempotent writes do NOT blind-retry; client shows localized fallback status | Hardened (Phases 7 & 9) |
| Archive.org Metadata & Playlist API (`fetchArchivePlaylist`, `fetchTrackUrl`) | 8000ms (`createTimeoutSignal`) | Online-only playlist; dispatches localized `ambientMusicError` when unreachable | Bounded `Math.min(5, playlist.length)` track resolution attempts | No aggressive retry loop; skips unavailable track to next item | Hardened (Phase 7) |
| Ambient Audio Download (`AmbientManager.getPlayableUrl`) | 15000ms (`createTimeoutSignal`) | Falls back to direct streaming URL on cache/download timeout | Uses browser Cache API for single active track | Single attempt; safe fallback | Hardened (Phase 7) |
| Capacitor Local WebSocket (`ws://<ip>:81`) | Handshake governed by OS/WebView socket; falls back to MQTT immediately | Automatic fallback to MQTT when `readyState !== OPEN` or `!isLocal` | Bounded single socket instance managed per `localIp` (`useConnectionStrategy`) | Bounded exponential backoff + full jitter (`1000ms` -> `30000ms`), reset on `onopen` | Hardened (Phase 7) |
| MQTT over WebSocket (`mqtt.connect`) | `reconnectPeriod: 5000` (mqtt.js) | LWT Status topic switches `isLocal` offline cleanly | `pendingStateUpdates` map capped at `MAX_PENDING_PIN_UPDATES = 256` entries + double-buffered rAF flush | Handled by mqtt.js with connection-generation guards on reconnect | Hardened (Phases 7–8) |

## Query & Resource Findings
- **Unbounded queues closed:**
  - `mqtt/init.ts`: `pendingStateUpdates` Map bounded to 256 entries so runaway broker message bursts cannot leak memory before `requestAnimationFrame` flushes.
  - `deviceGatewayAdapter.ts`: `InMemoryDeviceSyncAdapter.dispatchLog` capped at 500 FIFO entries.
  - `lib/resilience.ts`: Per-integration RED latency sample ring buffer fixed at 64 entries (`O(1)` bounded memory).
- **WebView Timeout Compatibility:** Replaced optional `AbortSignal.timeout?.()` (which silently returned `undefined` in older Android WebViews) with explicit `AbortController` + `setTimeout` (`finally` cleanup) via `createTimeoutSignal()`.
- **UI Main-Thread Safety:** MQTT incoming state updates coalesce through double-buffered maps into a single `requestAnimationFrame` Zustand update per animation frame.

## Health Checks & Metrics
- **Deep Health Snapshot (`getCloudflareReliabilityHealth()` / `getReliabilityHealthSnapshot()`):**
  - Reports overall status (`"healthy"` | `"degraded"`) derived from active `CircuitBreaker` state (`CLOSED`, `OPEN`, `HALF_OPEN`) plus per-integration RED metrics (`requests`, `errors`, `retries`, `circuitOpens`, `lastLatencyMs`, `p95LatencyMs`) for `cloudflare`, `archive`, `localWs`, and `mqtt`.
  - Kept strictly in service diagnostics & `debugLog` without cluttering the user dashboard UI.
- **Key Symptom Alerts:**
  - `cloudflareCircuitBreaker` transitioning `CLOSED -> OPEN` emits `debugLog.warn("Resilience", ...)`.
  - Transport offline condition during user pin toggle surfaces clear localized toast feedback and triggers optimistic state rollback.

## Mobile page lifecycle and runtime diagnostics

- Canvas viewport flight, focal zoom, pan inertia and drag-tilt gating must use `document.documentElement.dataset.dashboardMotion`, the same pre-hydration/live marker used by `MotionProvider` and Dissolve. Do not gate these paths with `matchMedia("(prefers-reduced-motion: reduce)")`: the explicit dashboard preference is authoritative. Missing marker defaults to enabled, matching the early bootstrap default.

- `usePageVisibility` treats `visibilitychange`, `pagehide`, Page Lifecycle `freeze`, `pageshow`, and `resume` as overlapping signals for one visibility state. A transition guard updates the shared store and publishes offline presence only once per hidden transition; a restored or resumed visible page still requests MQTT recovery/synchronization. This avoids duplicate offline presence frames when Android emits both visibility and page lifecycle events.
- `window.__dashboardPerf.getReport()` exposes Long Animation Frame data where supported and Long Task counts, worst duration, and summed blocking contribution (`max(duration - 50ms, 0)`) where the Long Tasks API is supported. The blocking sum is diagnostic only; it is not presented as official Total Blocking Time or field INP.
- Browser/device performance values remain unmeasured until captured from Lighthouse, CrUX, or a real-device trace. Source-level diagnostics must not be described as measured performance improvements.

## Deploy vs Release
- **Feature Flags (`lib/featureFlags.ts`):** Runtime feature toggles (such as `audioLocalCache`) separate deployment of static assets from activation.
- **Static Export Deploy (`npm run build` / `.github/workflows/deploy-pages.yml`):** Generates deterministic static artifacts in `out/` with `GITHUB_PAGES=true` basePath compatibility.
- **Expand-Contract Schema Compatibility:** `cloudflare/mappers.ts` retains dual-read backward compatibility for legacy Cloudflare/ESP32 config payloads while writing canonical `1.2.0` payloads, allowing safe zero-downtime firmware/frontend upgrades and rollbacks.


## Mobile blank-screen recovery

- The diagnostics bootstrap is emitted as a parser-executed inline script in the root document, not through React hydration or next/script. It records early script, stylesheet, promise, CSP, and React-boundary errors and mounts a selectable DOM report panel after body exists.
- The bypass-sw=1 recovery path runs in the same early bootstrap. It unregisters only registrations whose scope exactly matches this dashboard, deletes only dashboard-owned CacheStorage prefixes, and performs one reload when the current document was controlled. This remains usable when the dashboard React tree fails before useServiceWorkerRegistration() can mount.
- Motion preference precedence is explicit: the nested `MotionConfig` in `DashboardContainer` must use `reducedMotion="never"` while `animationsEnabled` is true and `"always"` when false. Do not reintroduce `"user"` or `useReducedMotion()` as an independent gate for dashboard workspace transitions; this would let the OS setting silently override the user's in-dashboard choice. The root `MotionProvider` and nested MotionConfig must stay aligned.
- Android Chrome automatically activates a mobile-only compatibility mode before React hydration. Normal CSS animations/transitions and Motion animations follow the explicit dashboard animation setting; the OS media preference does not silently override it. Route/workspace changes use the DOM-based WAAPI compositor fallback, not full-screen native View Transition snapshots. The original beUI theme reveal is the sole exception: while `data-beui-vt` is present, native View Transition snapshots run with the selected Circle blur, Circle or Rectangle animation; all other page/workspace snapshots remain suppressed. Dissolve and toast grain bursts remain enabled through the Canvas2D renderer; only the full-viewport WebGL stage is skipped to avoid the Android Chrome compositor issue. Only `.dissolve-overlay-webgl` canvases are hidden. Theme effect choice is persisted in browser-local preferences; legacy Blinds selections migrate to Circle blur. Temporary compositor hints are scoped to the active theme snapshot and do not keep permanent full-page layers allocated. The setting does not affect layout, device state, Worker configuration or device commands.
- The Service Worker cache namespace is versioned to home-control-pwa-v4 so the next installation cannot silently keep v3 shell/static assets after a code update.


- The compatibility mode is scoped to Android Chrome and viewports below 768px; desktop and other mobile browsers retain the existing visual effects. On Android Chrome, route/workspace changes avoid full-viewport native View Transition snapshots and use WAAPI. The beUI theme toggle is whitelisted through `data-beui-vt` and retains its native snapshot reveal; the WebGL dissolve canvas remains disabled. This is an intentional rendering trade-off for affected Chromium/GPU combinations.


## Motion preference and mobile renderer

- `animationsEnabled` is authoritative: enabled means the complete dashboard motion system runs; disabled means CSS, Motion, WAAPI and Dissolve animations are suppressed. OS `prefers-reduced-motion` does not silently override an explicit dashboard setting.
- The root `data-dashboard-motion` attribute is initialized before hydration from the persisted Zustand preference and then synchronized by `MotionProvider`.
- Android Chrome skips only the full-screen WebGL dissolve stage and uses the existing Canvas2D grain renderer. Native route/workspace View Transition snapshots remain avoided; the explicitly marked beUI theme transition is the sole native snapshot exception, while route/workspace transitions use the existing WAAPI compositor path. This preserves animation choreography while removing the WebGL canvas implicated in the black-screen issue.
