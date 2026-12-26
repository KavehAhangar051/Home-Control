# Next.js and React Capability Audit — 2026-12-04

## Current stack and active capabilities

Declared package versions:
- Next.js: `^16.4.6`
- React / React DOM: `^19.2.1`
- React Compiler plugin: `^1.0.0`

The project already uses a substantial part of the current performance stack:

| Capability | Current state | Assessment |
|---|---|---|
| App Router | In use | Static shell and route composition use the App Router |
| Server Components / Client Components | In use | Static route shell stays server-rendered; interactive dashboard boundaries are client components |
| Static export | In use | `output: "export"` outside development / HMR-disabled workflows |
| React Compiler | Enabled for production builds | `compilationMode: "infer"`; avoid blanket manual memoization |
| Turbopack | In use for dev/build | Analyzer snapshot is part of CI |
| Package import optimization | In use | Configured for Motion, Zustand, DnD Kit, Base UI, Animate UI, and Trellis packages |
| Tree shaking / unused import removal | Enabled | Multiple Turbopack optimization flags are active |
| CSS chunking | Graph mode | Keeps CSS output split by dependency graph |
| Dynamic imports / Suspense | In use | Heavy workspace sections and platform-only UI are deferred |
| Runtime performance observation | In use | LCP, CLS, Event Timing, Long Tasks, and Long Animation Frames are observed lazily in diagnostics mode |
| Static bundle analysis | In use | `next analyze --output` exports a JSONL graph in CI |

Relevant configuration is in `next.config.ts`; the runtime observer is `lib/perfObserver.ts`.

## Capabilities deliberately not adopted

### Server Actions, ISR, request-time APIs, and Proxy

These are not suitable for the current static-hosting architecture. Static export has no request-time Next.js server to execute Server Actions, ISR revalidation, request-dependent route handlers, or middleware/proxy behavior. Introducing them would require an explicit server deployment and architecture change, not just enabling a Next.js flag.

Reference: https://nextjs.org/docs/app/guides/static-exports

### Cache Components, `use cache`, and Partial Prerendering

These are not prioritized while the dashboard is deployed as a fully static export. Their main benefit is caching and streaming dynamic server-rendered work; this project currently has no persistent Next.js request-time server. Revisit only if deployment moves to a supported Next.js server runtime.

### React `Activity`

Adopted selectively for lightweight Modules, Automations and Settings panels. Unvisited tabs are gated until first selection; previously visited panels remain under `Activity` to preserve in-progress form state while React cleans up their Effects when hidden. Do not extend this pattern to Canvas, Spatial or Trellis workspaces without memory/GPU profiling: those workspaces own expensive rendering, animation, timers and GPU resources.

### React `useOptimistic`

Not used as a replacement for the current pin-control flow. Zustand remains the authoritative client state, while MQTT acknowledgements and command reconciliation govern device state. The existing `useOptimisticPinState` tracks pending commands without creating a competing optimistic source of truth. A migration would need a concrete interaction-level benefit and an explicit acknowledgement/rollback design.

### React `useEffectEvent`

Not used as a blanket migration. It is useful for specific long-lived event subscriptions that need the latest props/state without resubscribing. Apply only where an actual stale-closure or subscription-churn problem is identified.

### Next `useReportWebVitals`

Not currently used. The project already has a deferred custom `PerformanceObserver` for LCP, CLS, Event Timing, Long Tasks, and Long Animation Frames. Its `inpWorstMs` is explicitly an in-session worst-event approximation, not the official field INP metric. If official INP and attribution are required, prefer the maintained `web-vitals` implementation rather than expanding a hand-written metric algorithm.

Reference: https://web.dev/codelabs/measuring-inp

### Next Image Optimization

The project explicitly sets `images.unoptimized: true`, which is appropriate for static export without a Next image-optimization server. Use build-time image optimization or a CDN loader if image weight becomes a measured bottleneck.

## Recommended adoption order

1. Keep React Compiler and the current Turbopack optimization flags; do not add manual `memo` / `useMemo` indiscriminately.
2. Profile the real Android WebView workload before changing animation, Canvas, or state architecture.
3. Use the existing LCP/CLS/LoAF/Long Task observer plus a maintained `web-vitals` INP implementation if accurate INP reporting is needed.
4. Optimize the specific dynamic chunk or render path identified by the next bundle/trace report.
5. Reconsider server-only Next.js features only alongside a deliberate move away from static hosting.

## Measurement boundary

The 2026-12-04 bundle baseline shows a 32.2% reduction in root dashboard render-dependent compressed output versus the December 1 artifact. It does not establish a 32.2% improvement in runtime speed. See [BUNDLE-BASELINE-2026-12-04.md](./BUNDLE-BASELINE-2026-12-04.md).


## React Activity and lazy feature activation

`Activity mode="hidden"` preserves a mounted subtree's state, but it is not itself a lazy-loading boundary: children still render in the hidden mode. For tab panels backed by `next/dynamic` / retryable lazy imports, gate the child until first activation, then retain it inside `Activity`. The Modules and Automations workspaces use this pattern so the initial tab is immediately available, unvisited tabs do not fetch their feature chunk, and visited forms retain their drafts. Confirm the network behavior with a browser trace; the static bundle report alone does not measure when a dynamic chunk is requested.


## Settings panel lazy activation

The Settings workspace now uses the same first-visit activation pattern as Modules and Automations. The initial active panel is mounted immediately; other settings panels are not mounted until selected. Visited panels remain under React `Activity` to preserve drafts. React's documentation confirms hidden Activity children still render at lower priority and their Effects are cleaned up, so the child gate is necessary to defer first-time module loading. Verify actual client chunk requests on Android WebView before assigning a measured performance gain.

## Headless Developer Optimization Tooling (`web-vitals`, `perfume.js`, `@react-three/fiber`)

All three packages are integrated strictly as headless, lazy-loaded developer optimization hooks under `window.__dashboardPerf` (zero user-facing UI and zero initial-bundle overhead in normal production sessions; auto-active in development, `?diagnostics=1`, or `localStorage.dashboard_perf_diagnostics="1"`):
- **`web-vitals/attribution`** (`lib/webVitalsMonitor.ts`): Official Core Web Vitals (`LCP`, `INP`, `CLS`, `FCP`, `TTFB`) with ratings and element/subpart attribution via `window.__dashboardPerf.getReport().webVitals`.
- **`perfume.js`** (`lib/perfumeMonitor.ts`): RUM Navigation Timing, network/device capability classification, storage estimates, and User Timing marks (`window.__dashboardPerf.startMark`, `endMark`, `runPerfumeProbe`, plus automatic `dashboard_spatial_init` timing in `SpatialWorkspace.tsx`).
- **`@react-three/fiber`** (`lib/r3fDiagnostics.ts`): Dynamically loaded only when `await window.__dashboardPerf.probeR3f()` is invoked; runs an offscreen single-frame R3F reconciler/WebGL capability probe (`gl.info`, GPU renderer, software-GL detection) and immediately disposes the root and GL context.

