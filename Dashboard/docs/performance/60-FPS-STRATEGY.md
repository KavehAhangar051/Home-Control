# 60 FPS Rendering and Motion Strategy

## Goal and realistic guarantee

The dashboard targets **at least 60 FPS on capable hardware**, and follows the browser's native display cadence above 60 Hz. A shared, demand-driven scheduler batches the custom cursor, Canvas and Workflow gestures, scripted camera motion, the Spatial view, and Canvas wire effects into display frames. Composited Canvas pans interpolate between camera samples without a 60 FPS hold or extra main-thread animation work. End-of-gesture commits still apply immediately so final positions are never lost.

The scheduler no longer skips refresh opportunities to enforce 60 FPS. It does not replay missed frames or guarantee a minimum presented frame rate on a slow device, a blocked main thread, or a throttled browser. The dashboard animation preference in Settings (پایداری) still controls whether animations play.

Workspace navigation keeps its directional entry and exit motion, but only the workspace is captured; the sidebar, dock, and header stay live. Interrupted transitions release their snapshots and cannot overwrite a newer navigation choice. Browser-native snapshot support is not required for the directional entrance animation.

## Frame budgets

| Refresh rate | Time available per frame |
|---|---:|
| 60 Hz | 16.67 ms |
| 90 Hz | 11.11 ms |
| 120 Hz | 8.33 ms |
| 144 Hz | 6.94 ms |

The entire frame budget is shared by JavaScript, React rendering/commit, style calculation, layout, paint, raster, compositing, browser work, and other pages/processes. A 16.67 ms target is not a JavaScript budget. Keep interaction-triggered main-thread work short enough to leave room for browser rendering.

Average FPS alone is insufficient. Review dropped/partially presented frames, frame-time distribution, long tasks, and the interaction that caused the work.

## Free Canvas frame-budget work (11 December 2026)

The Free Canvas camera path is optimized as a DOM/compositor scene, not treated as a generic GPU scene:

- Pan/zoom keeps the existing `translate3d(...)` / `scale(...)` world-plane path. A world-space spatial grid narrows viewport culling to intersecting cells; container dimensions are cached by `ResizeObserver`, and the culling observer ignores nested segment-card mutations.
- The camera transform updates on display frames, but viewport culling is gated by a 64 CSS-pixel screen-space movement threshold (bounded for compact viewports). The 0.65-viewport overscan absorbs the small delay; geometry/active-state mutations and resizes still rebuild immediately. This avoids repeating spatial queries and DOM visibility diffs for every animation frame.
- Once that threshold is crossed, the spatial query and DOM visibility diff are deferred to `requestIdleCallback` with a 24ms timeout (16ms timer fallback). Only one cull job can be pending; it consumes the newest camera viewport. Node/geometry mutations and viewport resizes cancel pending work and refresh synchronously. The overscan window is preserved so deferred culling does not wait until a card reaches the viewport edge.
- Gesture input listens to `pointerrawupdate` when supported (otherwise `pointermove`) and still coalesces camera writes to one latest input per animation frame. The event listener does no layout reads or DOM writes.
- Do not toggle `will-change` on the full text-bearing world plane at gesture start/end. Keep its transform path stable and retain the transform hint only on the small dot-grid layer, preventing large-layer promotion/demotion work at the motion boundaries. Redundant `backface-visibility: hidden` hints were removed from the camera and grid; their transform paths remain unchanged.
- Eligible pan-only inertia and programmatic camera flights use matching WAAPI transform keyframes on the world plane and dot grid, holding each sample until the next 60 FPS tick. On interruption, sample the computed transform matrix and synchronize the viewport ref before handing control back to pointer/zoom input.
- Pre-reveal only a bounded spatially indexed corridor before compositor flights; preserve it across node/size mutations and reconcile at the final viewport. Pass the full camera viewport, including zoom, to both preparation and cleanup callbacks. Long paths and unsupported WAAPI cases retain the existing rAF path.
- Direct pointer drag and pinch/focal zoom remain on the current pointer/rAF path in this phase. Native scroll is not a CSS toggle: the current canvas uses pointer capture, `touch-action: none`, and a zero-sized transformed plane, so native scrolling requires a separately measured scrollport/world-coordinate design.
- During node/group drag, stable SVG edges subscribe only to their two endpoint IDs. Unrelated edges are not reconciled on every transient geometry frame.
- Active wire particles stay in the OffscreenCanvas worker. Geometry messages are latest-only (one in flight), transferred buffers are recycled, Rust/WASM memory and JS scratch arrays are reused, and unchanged particle tracks/bounds are retained.
- Each phase normalizes wrapped progress and its fade envelope once, then batch-samples all track positions into a reusable typed array; the same coordinates feed the glow and core passes. Canvas CSS geometry is updated only when the values actually change.
- Keep per-frame wire-particle sampling in the existing worker and JavaScript typed-array path: each phase interpolates one pair from 25 cached samples per track, so this is small, CPU-resident work. Rust/WASM remains reserved for rebuilding equal-arc tracks when geometry changes; do not add a WebGPU compute dispatch or CPU readback for this sampler without a measured win.
- Treat a WebGPU particle renderer as a measured, optional scaling path—not a default replacement. Prototype it only if real-device traces show OffscreenCanvas2D command generation or particle rasterization is a meaningful frame bottleneck at high track counts. Compare the same scene on physical Android WebView and desktop Chromium, including p50/p95 frame time, dropped frames, CPU scripting, and GPU memory. Keep immutable track data resident on the GPU between frames, reuse pipelines/buffers, and avoid GPU-to-CPU readback. The existing 24/48/96-track CPU benchmark compares scalar and batched sampling only; it is not evidence for GPU rendering performance.
- WebGPU must remain feature-detected and optional: this project still targets Safari/iOS Safari 16.4+ and Firefox 113+, WebGPU is not Baseline across browsers and is restricted to secure contexts. A future worker renderer must handle missing `navigator.gpu`, a null adapter, device loss, and pipeline/setup failures by retaining the existing Canvas2D fallback.
- Keep interactive segment/group cards in the DOM for focus, accessibility, and hit testing. WebGPU/WebGL is reserved for genuinely mesh-like scenes; moving semantic cards to a GPU canvas would require a second interaction/accessibility model. Do not add permanent layer hints to the Canvas text plane.

The CodSpeed suite now includes spatial culling (10,000 nodes), transient edge-notification fan-out (2,000 wires), cached particle bounds, reusable transfer buffers, and particle frame command generation. These measure CPU-side work and allocation behavior; they do **not** prove that the browser presented every frame on time.

For real device acceptance, record the same Canvas scenarios on a physical Android WebView and desktop Chromium:

1. Enable Chrome DevTools **Rendering → Frame rendering stats** and **Paint flashing**; use the **Performance → Frames** track to distinguish fully presented, partially presented, and dropped frames.
2. Record 10 seconds each of idle animation, continuous pan, wheel/pinch zoom, single-node drag, and group drag with 100+ nodes and active wires.
3. Compare p50/p95 frame duration, dropped/partially presented frames, main-thread scripting, style/layout, paint/raster and GPU memory. At 60 Hz, the presentation deadline is 16.67 ms; do not substitute requestAnimationFrame callback cadence or CodSpeed Simulation for presented FPS.
4. Repeat on a thermally settled mid-range Android device with the same viewport, scene and animation preference. Preserve the full visual quality and the user's animation setting.

References: [Chrome DevTools rendering diagnostics](https://developer.chrome.com/docs/devtools/rendering/performance), [Chrome Performance frame analysis](https://developer.chrome.com/docs/devtools/performance/reference/), [MDN Canvas optimization](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API/Tutorial/Optimizing_canvas), and [MDN OffscreenCanvas](https://developer.mozilla.org/en-US/docs/Web/API/OffscreenCanvas).


## Motion engineering rules

1. Prefer transform (translate/scale/rotate) and opacity for high-frequency motion. These are the most consistently compositor-friendly properties.
2. Treat filter, clip-path, color, gradients, shadows, borders, and SVG effects as conditional costs. Their acceleration varies by browser, element size, and GPU; profile them on low-powered devices before using them in dense or continuous motion.
3. Do not animate layout-affecting properties (width, height, top, left, margin, padding) in high-frequency paths unless the layout impact is isolated and measured.
4. Keep high-frequency pointer values in refs or MotionValues where possible. Avoid routing every pointer event through React state; coalesce visual state updates to requestAnimationFrame when React rendering is genuinely needed.
5. Never write synchronous persistence, perform graph-wide scans, or do unrelated computation in a per-frame callback. Commit persistent state at interaction boundaries.
6. Do not apply will-change globally. Layer promotion consumes GPU memory and can make weak devices slower; use it only for short-lived, measured cases.
7. Use the existing Motion runtime and native View Transition integration. Do not add overlapping animation libraries or repeat the broad motion/react-m migration: the 18 Nov 2026 Turbopack experiment increased the homepage client graph by 10,134 compressed bytes and was reverted.
8. Preserve meaningful transitions and micro-interactions. If a device struggles, first reduce nonessential ambient/decorative work and expensive effects; do not remove essential state feedback or interaction affordances.
9. Treat the dashboard animation setting as the explicit user choice: when enabled, preserve full motion even if the OS reports `prefers-reduced-motion`; when disabled, suppress motion. Device capability must never silently override this setting.
10. Avoid animating large numbers of independent elements simultaneously. Stagger decorative entrances where appropriate, but never delay urgent device-state feedback.

## Existing motion & rendering inventory

- `components/MotionProvider.tsx`: async `LazyMotion` with `domMax`; all 134 Motion calls already use `m.*` rather than monolithic `motion.*`. Retain `domMax` because layout and drag features are active.
- `lib/performanceTier.ts` & `lib/hooks/use-performance-tier.ts`: `MotionProvider` mounts the zero-idle-CPU tier observer and applies `html[data-perf-tier="full" | "lite"]` in a layout effect before paint. The `lite` tier is active only when the user disables animations; the Settings hardware card exposes logical CPU cores and the effective visual tier for diagnostics. No FPS preference or 30 FPS mode remains, and weak hardware never triggers an automatic visual downgrade.
- `features/iot/components/DashboardStyles.tsx` & `styles/themeStyles.ts`: static CSS rules stay memoized on `(isDark, animationsEnabled)` while dynamic theme/accent custom properties diff and apply directly via `document.documentElement.style.setProperty(...)` (`requestAnimationFrame`-coalesced on slider drags), eliminating full `<style>` tag re-parsing at 60 FPS.
- `features/iot/services/mqtt/init.ts`, `createSegmentsSlice.ts`, `useAutoOffTimer.ts`, `usePinOperations.ts` & `DashboardContext.tsx`: MQTT `pin_update` digital/PWM/timer telemetry coalesces into a single `requestAnimationFrame` `useIoTStore.setState` commit; `useAutoOffTimer` uses a single-pin selector (`state.autoOffRemaining[pin]`); slice setters short-circuit on reference equality; `usePinOperations` avoids global `useState` churn on clicks/PWM ticks; and `DashboardActionsContext` isolates stable callbacks from readiness state updates.
- `lib/asyncScheduler.ts`, `useCloudflarePush.ts`, `buildEspConfig.ts`, `useCloudflareInit.ts`, `canvasStorage.ts`, `workflowStorage.ts` & `useTrellisWorkspaceController.ts`: `JSON.stringify` config diffing and browser `localStorage` persistence are coalesced and deferred into `requestIdleCallback` slices (with automatic `pagehide` / `visibilitychange` flush guarantees), keeping 60 Hz slider, drag, and edit frames free of synchronous serialization stalls.
- `useWorkflowRuntime.ts`, `WorkflowStudio.tsx`, `DashboardWorkspace.tsx`, `IoTWorkspace.tsx` & `WorkspaceSection.tsx`: workflow countdown timers share one consolidated 1s ticker; DAG evaluation scopes strictly to referenced pins; non-pin workflow nodes receive a stable empty pin map to preserve `React.memo`; heavy workspace display mode (`grid | trellis | canvas`) and Settings panel switches use `useDeferredValue`; and actively dragged Canvas/Workflow nodes apply scoped `willChange: "transform"` only while dragging.
- `components/motion/action-swap-variants.ts` & `action-swap.tsx`: `"full"` tier uses the expressive blur/roll/cascade variants; `"lite"` tier shifts to compositor-only transform + opacity variants when explicitly enabled in Settings.
- `components/motion/dock.tsx`: the stationary Dock shell no longer forces an additional `transform-gpu` promotion. Its active pill retains a scoped transform hint because that element actually moves; the shell keeps its existing translucent backdrop appearance. The backdrop filter may still require browser-managed compositing/raster resources.
- `ExpandableTabs` / `MobileDockNav`: non-critical `WorkspaceSection` chunk preloading waits until the panel entrance has settled and the browser is idle; the Custom Macros chunk is warmed through a retryable single-flight loader on pointer and keyboard-focus intent. Active panel dimensions arrive through `ResizeObserver` border-box metrics (with a legacy DOM-size fallback), and a nested layout projection counter-scales panel contents. The existing spring, blur, shadow, panel entrance, drag and tab animations remain intact; verify frame-time and paint cost on physical mobile hardware.
- `components/motion/color-picker.tsx`: uses `useSpring`/`useTransform`/`MotionValue` for cursor thumb and pendulum loupe without React state loops on drag; panel reveal avoids blur in `"lite"` tier.
- Color-picker panel children animate with compositor-friendly `transform`/`opacity` but do not retain explicit `will-change` hints after their entrance settles; the browser can manage promotion without pinning every open-panel child in GPU memory.
- `components/motion/range-slider*.tsx`: drives fill and thumb transforms via `MotionValue` + `useSpring`.
- `components/motion/theme-toggle.tsx` and `components/motion/theme-toggle-config.ts`: theme changes use native View Transitions without synchronous `document.body.offsetHeight` forced reflow. When dashboard animations are enabled, the selected Circle blur, Circle or Rectangle reveal remains full fidelity in both performance tiers; the short-lived Circle blur snapshot alone receives a scoped `will-change: filter` hint. No idle page-wide GPU layer is forced, and the hint is released with the View Transition cleanup.
- Canvas & Workflow gestures (`useSheetViewportGestures.ts`, `useCanvasNodeInteractions.ts`, `useWorkflowInteractions.ts`, `useWorkflowStudio.ts`): pointer move, resize, wheel zoom, 2-finger pinch zoom, and touch scroll-child `scrollTop` writes are coalesced to `requestAnimationFrame`; pending touch-scroll deltas flush on pointer completion and pinch handoff; transient viewport changes avoid per-frame `localStorage` serialization; node drag tilt updates non-inherited `rotate`/`translate` without forcing React parent re-renders.
- Infinite background loops (`usePageVisibility.ts`, `app/globals.css`, `CanvasWiresLayer.tsx`, `WorkflowWiresSvg.tsx`): hidden tabs pause CSS keyframes; Canvas and Workflow wire particles use `CompositedBezierParticle`, which samples cubic Bezier paths only when geometry changes and animates equal-distance `translate3d`/opacity keyframes through the Web Animations API. The shared component pauses its animations while the document is hidden and respects the explicit dashboard animation preference. These transform/opacity animations are compositor candidates; actual compositor promotion remains browser-dependent. The explicit `"lite"` tier continues to suppress decorative wire particles when the user selects reduced animation settings.

## Mobile lifecycle and diagnostics guardrails

- The custom cursor puts the latest mouse or pen sample on the next display frame. Its secondary tilt and scale still ease separately, so the cursor tip does not trail the input. Touch never animates the custom cursor.
- Grid group swipes compare the touch-down and release coordinates without a per-move handler. Canvas viewport bounds are not measured while scrolling a descendant or unrelated panel, since neither can move the viewport itself.

- On Capacitor Android, use the App plugin `pause` event as the early `Activity.onPause` signal and `resume` to restore visibility; retain `appStateChange` as a coarse lifecycle fallback and browser `visibilitychange` for web. Coalesce duplicate signals through the shared page-visibility state so CSS keyframes, Dissolve rendering, Wake Lock, and MQTT presence do not each invent their own lifecycle.

- The Dissolve WebGL stage must not reuse GPU handles after `webglcontextrestored`: restoration invalidates prior programs, shaders, VAOs, buffers and textures. Until a complete resource-rebuild path exists, hide the lost WebGL canvas and use the existing Canvas2D renderer for the remainder of the stage lifetime; keep grain visuals and animation timing intact.

- Imperative Canvas camera motion (fit-view, smooth zoom, inertia and drag tilt) must share `data-dashboard-motion` as its single preference gate. Never add a second OS `prefers-reduced-motion` check; when the dashboard setting is enabled, preserve the full interaction motion even if the OS preference requests reduced motion.

- The user's `animationsEnabled` setting is the single authority for Motion runtime behavior. Every nested `MotionConfig` must preserve `reducedMotion="never"` when enabled and `"always"` when disabled; do not add `useReducedMotion()` or `reducedMotion="user"` as a second gate. This is required so OS-level reduced-motion settings do not silently disable animations the user explicitly enabled in Dashboard Settings.

- Treat `visibilitychange`, `pagehide`, `freeze`, `pageshow`, and `resume` as overlapping browser lifecycle signals. Apply one idempotent visibility transition so duplicate hidden events cannot emit repeated MQTT offline presence commands; visible restoration must still call the existing throttled MQTT resume controller.
- Keep the Long Animation Frame observer where available and collect the Long Tasks API as a separate compatibility signal on browsers that expose it. Do not add a permanent `requestAnimationFrame` polling loop or use these diagnostics to silently downgrade the user's explicit animation preference.
- Label event-timing maxima as diagnostic approximations, not official INP. The Long Task blocking contribution is the sum of `max(duration - 50ms, 0)` per observed task and must not be reported as official TBT.
- Browser support for Long Tasks and LoAF varies; unsupported entries are omitted through `PerformanceObserver.supportedEntryTypes`. No runtime metric is claimed without a Lighthouse/CrUX/device capture.

## Verification protocol

Use equivalent Chromium desktop (`1440x900`) and mobile (`390x844`, 4x/6x CPU throttle or simulated weak-device tier) sessions for comparisons. Cover:

- First dashboard render, initial hydration, and actual network chunk requests (verifying `@dnd-kit/react` loads only for Grid).
- Grid, Trellis, Canvas, and Workflow workspace switching (`AnimateView` / View Transitions).
- Canvas & Workflow node drag, resize, wheel zoom, pinch zoom, and wire connections.
- Rapid device-state changes while wires, perimeter sparks, and UI transitions run.
- Settings Stability (animation enable/disable and the 60+ FPS target label), ThemeToggle View Transition, and `content-visibility: auto` scrolling.

## Acceptance criteria

- On a 60 Hz target device, common interaction scenarios sustain smooth ~60 FPS with minimal dropped-frame bursts, and high-frequency gestures trigger zero per-frame `localStorage` writes or forced full-DOM reflows.
- On higher-refresh displays (`90/120/144 Hz`), covered loops can use all available display callbacks without catch-up bursts.
- Performance tiering never silently disables animations, transitions, or visual fidelity on low-end devices; `"lite"` mode activates strictly when the user disables animations (`animationsEnabled === false`).



## GPU-first rendering and LUT roadmap

The dashboard uses a GPU-first strategy for visual work, not a claim that every browser operation can execute exclusively on the GPU. React, DOM construction, event handling, application state, and layout still require CPU work.

### Implemented GPU-first & LUT infrastructure

- `lib/gpuLut.ts`: precomputed typed-array LUTs eliminate repeated per-frame CPU math across color/palette generation (`themeStyles.ts`), HSV→RGB & hex formatting (`color-picker.tsx`), Gaussian wave crests (`range-slider-wave.tsx`), cubic easing and frame-delta physics decay (`sheetViewportAnimator.ts`, `use-cursor-listeners.ts`), and cubic Bezier Bernstein basis sampling (`composited-bezier-particle.tsx`).
- `lib/gpuDisplay.ts` & `lib/hooks/use-gpu-display.ts`: probes native display resolution, `devicePixelRatio`, GPU backend (`webgpu`/`webgl2`/`webgl`/`2d`), and display refresh rate (`60/90/120/144/165/240/360 Hz`) via a one-shot 14-frame `requestAnimationFrame` pass, synchronizes `--display-dpr`/`--display-fps`/`--display-pixel` CSS variables, provides `snapToDevicePixel` for crisp native-DPR transforms, and exposes a WebGL2 `TEXTURE_3D` LUT uploader (`upload3dColorLutTexture`).
- `components/motion/composited-bezier-particle.tsx`: Canvas and Workflow Bezier signal particles pre-sample cubic curves through `sampleEqualArcCubicBezier` (with a bounded keyframe cache) and animate equal-distance `translate3d`/opacity WAAPI keyframes on compositor layers with one shared visibility pause listener and the explicit dashboard animation preference.
- `app/globals.css`, `styles/view-transitions.css`, `theme-toggle-config.ts`, `sheetViewportAnimator.ts`, `CanvasWorkspace.tsx`, `WorkflowStudio.tsx`, `loader.tsx`, `loader-shapes.tsx`, `range-slider-*.tsx`, `expandable-tabs.tsx`, and card/node components: keyframes and active transforms use 3D transforms (`translate3d`/`scale3d`/`rotate3d`, `backface-visibility: hidden`), `Percent` loader uses native-FPS `rAF` + `scaleX` instead of 25fps `setInterval`, `Metaballs` animates GPU `x` instead of SVG `cx`, interactive cards/nodes avoid CPU `width`/`height`/`box-shadow` transitions, and collapsible panels isolate layout via `contain: layout style`.
- Hot-path layout & async hardening: `use-portal-target.ts` replaces `document.body` `MutationObserver({ subtree: true })` with an O(1) portal registry wired to `DashboardMain.tsx`; `use-slider.ts`, `color-picker.tsx`, and `useSheetViewportGestures.ts` cache bounding rects across active drag/pinch/wheel frames; `lib/i18n.tsx` removes per-render `JSON.stringify`/`JSON.parse`; and `lib/asyncScheduler.ts` (`yieldToMain` + `scheduleIdleStorageWrite`) moves interactive storage writes (`createUiSlice.ts`, `lib/fonts.ts`, `useTrellisWorkspaceController.ts`, `AmbientManager.ts`) and full-config serialization (`buildEspConfig.ts`) off active UI frames.
- Global shell GPU/VRAM offload: `CustomCursor` moves 3D tilt/scale easing into its paced LUT rAF loop (zero CSS transition thrashing, cached DPR, isolated SVG VRAM layer); `.animate-pulse`/`.animate-ping`/`.animate-spin`/`.animate-node-spark*` promote onto isolated VRAM layers in `globals.css`; `.cn-tooltip-content` in `reui-nova.css` uses 3D GPU transforms; `lib/audio/index.ts` detaches global unlock capture listeners once primed; `nodeMotion.ts` switches pan inertia to LUT + 3D transforms; and `TrellisSegmentTile`/`TrellisSegmentView`/`Input`/`Select`/`Toggle` drop CPU `box-shadow` transitions.
- Framework, bundler, CSS & browser platform flags: `next.config.ts` keeps `experimental.inlineCss: false` to preserve external cacheable CSS and enables `cssChunking: "graph"`, `scrollRestoration`, `optimizeServerReact`, SWC `removeConsole` (preserving `error`/`warn`), `poweredByHeader: false`, expanded `optimizePackageImports`, and Turbopack DCE/CJS tree-shaking/cross-module constant inlining/chunking priority flags; `package.json` targets Tailwind v4 evergreen `browserslist` (`ES2022` and `"strict": true` in `tsconfig.json`); `app/layout.tsx` sets `viewport.colorScheme`, `appleWebApp`, PWA icons, and MQTT/Cloudflare `preconnect` hints; `app/globals.css` adds Houdini `@property` tokens, `interpolate-size: allow-keywords`, `overscroll-behavior: none`, `touch-action: manipulation`, and `prefers-contrast` / `forced-colors` rules; `asyncScheduler.ts` adds `scheduler.postTask` + `freeze` flush; `resilience.ts` prefers native `AbortSignal.timeout()`; `cloudflare/api.ts` uses Fetch `priority: "high"` + bounded `keepalive`; `usePageVisibility.ts` handles bfcache `pageshow`, `resume`, and `pagehide`; `lib/audio/context.ts` requests `latencyHint: "interactive"`; and `gpuDisplay.ts` exposes wide-gamut (`color-gamut`), HDR (`dynamic-range`), and `webgpu` attributes on `<html>`.
- Runtime telemetry, SSG shell & platform ergonomics: `features/dashboard/components/layout/DashboardClientEntry.tsx` renders `DashboardShell` directly (with hydration-safe post-mount `workspaceDisplayMode` restoration in `useCrossTabSync`) so static export prerenders real shell HTML; `lib/perfObserver.ts` (`usePerfObserver`) records LoAF, INP (`event`), LCP, and CLS with zero DOM overhead on `window.__dashboardPerf`; `app/manifest.ts` + `public/sw.js` + `lib/hooks/use-pwa.ts` provide offline-capable PWA installability; `lib/hooks/use-wake-lock.ts` integrates `navigator.wakeLock` for wall tablets; and `lib/hooks/use-cross-tab-sync.ts` synchronizes theme, display mode, and preferences live across browser tabs via `BroadcastChannel` + `storage` events.
- First-paint optimization & transfer compression: `next.config.ts` sets `compress: true` + `cssChunking: "graph"` while keeping CSS external and cacheable (`experimental.inlineCss: false`);; `scripts/compress-export.mjs` emits `.br` (Brotli q=11) and `.gz` (Gzip level=9) sidecars for `.html`/`.css`/`.js`/`.json`/`.webmanifest`/`.svg`/`.txt` in `out/` alongside `scripts/serve-compressed.mjs`; and `DashboardContainer.tsx` dynamically defers non-critical chunks (`DeferredPlatformRuntime`, fine-pointer `CustomCursor`, `ScrollToTopButton`, and idle-warmed `ToastNotification` + `lib/audio`) until after First Paint (`requestAnimationFrame` + `scheduleIdleTask`).

### 3D LUT WebGL2 surfaces

- `upload3dColorLutTexture` (`lib/gpuDisplay.ts`) and the WebGL 2 3D LUT surface pipeline (`GPU-RENDERING.md`) remain scoped for dedicated decorative GPU surfaces without distorting interactive semantic UI colors, text contrast, or user theme palettes.

### Verification status

- Source-level change only: no browser performance trace or compositor-layer inspection has been captured for this branch.
- Confirm actual compositor promotion, frame-time distribution, and GPU memory in Chromium DevTools before describing the new particle animation as verified GPU execution.

## Workflow edge hover transitions

- Workflow edge hover previously transitioned SVG `stroke` and `stroke-opacity` on the main Bezier path and endpoint circles, which can trigger repeated SVG paint work.
- The edge now keeps its base stroke stable and cross-fades a destructive-color overlay using `opacity`. This is compositor-friendly, but SVG layer promotion and GPU execution remain browser-dependent; verify with paint flashing and a performance trace on target browsers.
- The selected edge retains its existing visual state. The hover treatment is not a guarantee that the entire SVG scene is GPU-only.

## WebGL 2 LUT surfaces

- The opt-in WebGL 2 3D LUT foundation is documented in `GPU-RENDERING.md`. It is intended for decorative image surfaces only and is not mounted in the dashboard shell.
- LUT surfaces redraw on source/LUT/size changes rather than maintaining a continuous frame loop. They create contexts near the viewport, cap backing-store dimensions, and retain an original-image fallback.
- Do not count the renderer as a dashboard-wide GPU migration until a real surface is integrated and its GPU memory, context count, frame time, color output, and context restoration are profiled on target hardware.

## Current measurement status

- **Turbopack pre-optimization baseline:** 7,411 graph records, 58 homepage `/` client JS outputs (**2,880,282 B raw / 1,164,449 B compressed**).
- **Turbopack post-optimization snapshot:** 7,415 graph records, 58 homepage `/` client JS outputs (**2,890,766 B raw (+10,484 B) / 1,168,296 B compressed (+3,847 B)** — zero extra client chunks added).
- **Historical live browser verification (headless Chromium 1440x900 & 390x844, before removing the 30 FPS option):** Verified `perfTier="full"` steady ~60 Hz (`16.6–16.8 ms`) rAF cadence, the former FPS selector toggling `data-perf-tier` between `"lite"` and `"full"`, zero synchronous `localStorage` spam during Canvas & Workflow Studio wheel zoom bursts, imperative `--drag-tilt` rotation without parent re-renders during node drag, zero horizontal overflow on `390x844` mobile, and clean `bun run build` static export. The FPS selector and its `lite`-tier entry path have since been removed; the `lite` tier now follows only the animation enable/disable setting.


## Resource lifecycle — Dissolve stage teardown

- Keep one shared rendering stage while the root provider is mounted; do not allocate a new full-viewport canvas per burst.
- On provider unmount, cancel the pending RAF and all bursts before disposing textures and the shared stage.
- Remove resize and visualViewport listeners, unsubscribe DPR observers, remove SVG filter DOM, zero backing stores, and detach both overlay canvases.
- Delete WebGL VAO, buffers and program while the context is valid; explicitly lose the context only when the stage lifetime has ended.
- Reset the stage singleton after teardown so a later mount can recreate it. Preserve the existing Canvas2D fallback and full-fidelity grain rendering during normal operation.


## Capacitor native visibility bridge

`usePageVisibility` publishes `dashboard:pagevisibilitychange` for Android Activity pause/resume because a native lifecycle transition may not immediately update `document.hidden`. Wire particles subscribe to this event and pause/resume their existing timeline; the custom cursor cancels its paced loop on pause. Browser `visibilitychange` remains supported as the web fallback. This preserves foreground animation choreography and prevents background rendering work.


## Idle compositor-hint release

The header marquee releases its explicit `will-change: transform` hint while hovered (its animation is paused), when the dashboard motion preference is disabled, and when the page is hidden. This avoids retaining an idle compositor layer without changing the animation's timing or appearance while it is running.


## Optional fourth accent rendering cost

The global fourth-accent cycle animates one registered CSS color token only. Its alpha variants derive from that token through `color-mix()` on supporting browsers; older browsers retain the precomputed primary-color fallback. The cycle runs for 30 seconds with two 250ms interpolation windows and pauses when the document is backgrounded by the shared page-visibility lifecycle. This reduces the number of inherited animated custom properties and the fraction of time spent interpolating, but color changes still require style/paint work for elements consuming the token. Do not describe this path as GPU-composited. A true compositor-only cross-fade is appropriate only for isolated decorative elements that can be represented as two pre-painted layers with opacity; it is not a drop-in replacement for text, borders, icons and arbitrary backgrounds throughout the dashboard. Validate with matched Chrome Performance traces and Paint Flashing on the same device.


## Motion interaction hot-path guardrails

- Keep `CenterMorphModal` animation targets stable across unrelated modal form/status re-renders; its center-fold clip-path and timing remain unchanged.
- In the DOM/WAAPI `PageTransition` fallback, measure container geometry only for the pointer-relative `iris` preset. Other presets must not trigger an unused synchronous layout read.


## Mobile Dock interaction hot path

- Animate ExpandableTabs shell and tab sizing through Motion layout projections (transform-based FLIP) rather than per-frame CSS `width`/`height` interpolation. Keep the panel/bar and tab content scale-corrected with nested layout projections.
- Gate layout measurement with stable `layoutDependency` values tied to effective shell dimensions and active tab sizing. Unrelated MobileDockNav re-renders must not cause fresh geometry measurement.
- Preserve the existing springs, shared pill, panel enter/exit, drag, RTL and explicit dashboard animation preference. No global `will-change` promotion or reduced visual tier is introduced.

- Keep Dock label measurement keyed to item IDs and label text. Active route/panel updates must reuse stable measurement refs and avoid repeated `offsetWidth` reads or `ResizeObserver` re-registration when labels are unchanged.


## Canvas wire activity and particle-track invalidation

- Stable SVG wire paths are isolated from live pin telemetry. Each wire subscribes only to its own GPIO state, so a pin transition updates the affected path instead of rebuilding the full SVG list.
- The batched particle renderer has a separate shallow-selected list of active wire geometries. Unrelated pin updates preserve the previous list reference; when the active set changes, only the track/metrics snapshots update.
- Equal-arc particle tracks are cached by immutable Bezier-geometry identity in a `WeakMap`. Moving or resizing a node creates new geometry only for affected wires; unchanged wires reuse their packed samples. Weak keys allow removed geometry snapshots and their cached tracks to be collected.
- The particle frame loop and visibility listeners remain mounted while the active geometry set changes. Only track/metrics refs are refreshed in a layout effect, so replacing a wire set neither restarts the loop nor resets the 1300ms cycle or its two phase offsets. The 24 output intervals, equal-arc sampling, radii, opacity envelope, accent color, and DPR cap remain unchanged; both renderers now draw on paced frames.
- CodSpeed's 2026-12-06 cold-build baseline for 96 tracks was 22.7ms in Simulation; its flamegraph attributed 20.9ms (92.16%) to `sampleEqualArcCubicBezier`. The wire-particle benchmark now also measures repeated lookups for 96 stable geometry objects so the cache-hit path can be compared independently. This synthetic benchmark does not substitute for a browser frame-time trace.
