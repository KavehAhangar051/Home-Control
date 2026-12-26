# Runtime Efficiency Roadmap

## Objective

Reduce avoidable main-thread CPU work, transient allocations, memory retention, and interaction latency in Home Control Dashboard without reducing visual fidelity, animation quality, MQTT reliability, or ESP32 control responsiveness.

This roadmap is evidence-driven. A technique is retained only when profiling or a representative benchmark shows a benefit on supported browsers and constrained devices.

## Guardrails

- Keep DOM access, React commits, and visual interaction feedback on the main thread.
- Use Web Workers only for CPU-heavy, serializable, independent work whose messaging overhead is smaller than the work moved.
- Transfer ArrayBuffer ownership only when the sender no longer needs the buffer; transferred buffers are detached on the sender.
- Prefer bounded caches and explicit resource cleanup. Never introduce unbounded pools, maps, or worker queues.
- Do not pool short-lived, same-shape objects without allocation-profile evidence; modern generational garbage collectors can make those allocations cheaper than pool bookkeeping.
- Preserve current MQTT ordering, acknowledgement isolation, cloud settings semantics, reduced-motion behavior, and all visual transitions.
- Do not globally promote elements to GPU layers. Layer memory is finite and promotion must remain scoped and measured.
- Record before/after results under the same browser, device, workload, and refresh-rate conditions.

## Workstream order

### Batch 1 — Hot-path algorithmic work

1. Remove repeated graph-index construction during magnetic workflow-port scans.
2. Reuse traversal buffers within one stable graph-validation session.
3. Audit Canvas pointer handlers for repeated full-list scans.
4. Audit per-frame geometry and style calculations for invariant work.
5. Audit MQTT queue/update paths for avoidable duplicate work.
6. Audit high-frequency Zustand subscriptions and selectors.
7. Audit animation callbacks for allocations and retained closures.
8. Audit event listener and observer lifetimes.
9. Identify repeated linear lookups that can use stable indexes.
10. Capture representative sparse and dense workflow interaction traces.

### Batch 2 — Allocation and memory

1. Capture allocation timelines and heap snapshots during normal use.
2. Identify detached DOM trees and retained listeners.
3. Bound caches by size and lifetime.
4. Remove duplicate intermediate arrays and object copies in proven hot paths.
5. Reuse typed buffers only where ownership and lifetime are explicit.
6. Evaluate object reuse against the native allocation/GC baseline.
7. Verify cleanup on unmount, reconnect, navigation, and visibility changes.
8. Check long-session memory stability.
9. Record heap and GC behavior on constrained devices.
10. Keep only measured wins.

### Batch 3 — Concurrency

1. Inventory CPU-heavy pure computations and their input sizes.
2. Define typed request/response contracts for candidate Worker tasks.
3. Add a bounded Worker lifecycle only if at least one workload justifies it.
4. Reuse workers instead of creating one per operation.
5. Add cancellation or stale-result rejection for superseded work.
6. Use transferable buffers for large binary payloads when ownership can move.
7. Keep small payloads on the current thread when serialization dominates.
8. Handle Worker startup failure and unsupported environments.
9. Verify static-export and CSP compatibility.
10. Benchmark end-to-end latency, not worker compute time alone.

### Batch 4 — React, rendering, and GPU

1. Audit subscription granularity and derived selectors.
2. Keep transient pointer values out of global React state where possible.
3. Remove redundant renders without introducing stale state.
4. Profile layout, paint, raster, and compositing separately.
5. Preserve compositor-friendly transform/opacity motion.
6. Avoid broad will-change and excessive layer promotion.
7. Inspect SVG and Canvas rendering costs at realistic node counts.
8. Verify reduced-motion and user animation settings.
9. Compare frame-time distributions at 60/90/120 Hz.
10. Confirm no visual or interaction regression.

### Batch 5 — Regression protection

1. Establish repeatable browser/device workloads.
2. Track long tasks, INP, frame time, heap growth, and allocation rate.
3. Separate cold-start from steady-state measurements.
4. Record baseline and post-change results.
5. Revert optimizations that add complexity without measurable benefit.
6. Update architecture notes with verified behavior only.

## First implementation

The first implementation targets workflow magnetic-port validation. The old path rebuilt outgoing adjacency for every nearby candidate. The new path builds the index once per pointer-frame scan and reuses traversal buffers for each candidate. This reduces repeated graph setup work; runtime impact remains to be benchmarked.

## Android WebView battery and memory baseline

Do not infer battery savings from source changes or from the host app process alone. Android WebView uses a multi-process architecture: JavaScript, DOM and layout work can live in a separate renderer process, while GPU rendering is integrated into the app's browser/HWUI process. Capture both sides under the same device, brightness, refresh rate, network, thermal state and workload.

Recommended repeatable run:

1. Connect one physical Android device with USB debugging and record its Android version and System WebView version.
2. Before a controlled run, optionally reset the device's accumulated battery statistics with `adb shell dumpsys batterystats --reset`; this resets system diagnostic history and should only be done when intentionally starting a new measurement.
3. Capture the host process with `adb shell dumpsys meminfo <package-id>`.
4. Locate the WebView renderer using `adb shell dumpsys activity processes <package-id>` and its `SandboxedProcessService` / `webview:sandboxed_process` entry; capture that PID separately with `adb shell dumpsys meminfo <renderer-pid>`.
5. Capture rendered-frame statistics with `adb shell dumpsys gfxinfo <package-id> framestats` and battery attribution with `adb shell dumpsys batterystats <package-id>`.
6. Repeat the same fixed idle, foreground-interaction and background-idle scenarios. Compare host and renderer memory, frame distributions, CPU time, wake locks and battery counters; do not compare runs with different brightness, network or thermal conditions.
7. For attribution, record a Perfetto trace with Android `am`, `view`, `webview`, `wm` and system scheduling/power probes plus Chromium `android_webview`, `blink` and `v8` categories. Use Chrome DevTools Memory on `chrome://inspect/#devices` for renderer JavaScript heap and allocation timelines.

`dumpsys meminfo <package-id>` does not include the isolated renderer's full footprint. Likewise, a Java heap snapshot does not represent Chromium native allocations. Do not introduce renderer-priority changes or force global GPU layers without a complete renderer-termination recovery path and device traces.

## References

- [Optimize long tasks — web.dev](https://web.dev/articles/optimize-long-tasks/)
- [Using Web Workers — MDN](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Using_web_workers)
- [Transferable objects — MDN](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Transferable_objects)
- [Fix memory problems — Chrome DevTools](https://developer.chrome.com/docs/devtools/memory-problems)


## Implemented follow-up — MQTT pending patch reuse

`createStateUpdateQueue` now mutates the existing pending patch for a pin when subsequent packets arrive before the frame flush. New patch objects are created only when a pin first enters the pending buffer. The pending/processing Map double buffer and bounded eviction behavior are unchanged. This is a source-level allocation reduction; confirm with allocation sampling under repeated same-pin and mixed-pin bursts before claiming a runtime gain.


## Implemented follow-up — lazy Canvas magnetic validation

`findMagneticInputPort` now avoids constructing a temporary input-anchor object per candidate and defers graph-index creation until at least one candidate passes the snap-radius check. A single validator is still reused for all in-range candidates in the current scan. This preserves nearest-valid-target behavior while avoiding graph setup on pointer frames with no nearby target; runtime impact remains to be profiled.


## Implemented follow-up — Canvas wire geometry pair cache

Bezier geometry is now memoized by the source and target node-rectangle object pair in a nested `WeakMap`. Updating one node no longer forces geometry reconstruction for every unrelated connection, and unchanged wire geometry keeps object identity for memoized SVG/particle children. This relies on immutable node-rectangle updates and should be validated with a dense-canvas drag trace.


## Implemented follow-up — skip subscriptions for unbound wires

Canvas wires without a device pin no longer subscribe to the IoT store, and no signal-particle component is mounted for them. Pin-bound wires retain their existing active-state selector and visuals. This reduces subscriptions and component instances in canvases containing structural or workflow-only connections; profile store-update fan-out to quantify the runtime effect.


## Implemented follow-up — reuse Bezier curve input

`CompositedBezierParticle` now passes its existing immutable curve object directly to the keyframe cache rather than creating a duplicate coordinate object during effect setup. The animation dependency list and generated keyframes are unchanged. This removes one short-lived allocation per animation setup; no frame-time gain is claimed.


## Implemented follow-up — consolidated Canvas wire subscriptions

`CanvasWiresLayer` now derives pin activity in one shallow-compared Zustand selector and shares the resulting booleans between wire styling and particle mounting. This replaces separate store subscriptions in each wire and particle component. Particle components are mounted only for active pin-bound connections. MQTT state, active styling, animation duration, and the two-particle effect remain unchanged. Validate render counts and dense-canvas frame time before claiming a measured speedup.


## Implemented follow-up — consolidate Canvas group selectors

`CanvasGroupNode` now reads its group icon, auxiliary-node data/count, modal action, and pin counters through one `useShallow` selector instead of five separate Zustand subscriptions. The selector returns the same values and uses shallow equality to suppress updates when the selected snapshot is unchanged. Verify render counts and large-canvas interaction traces before claiming a runtime gain.


## Implemented follow-up — single-pass wire element assembly

Wire and particle React elements are now assembled together in one indexed pass. Particle elements are created only for active, pin-bound connections when animations are enabled. The existing geometry cache, visual output, and animation timing are preserved. This removes the second connection-list traversal and avoids allocating null particle entries; confirm the effect in a dense-canvas profile.


## Implemented follow-up — coalesced viewport measurements and touch iterators

Canvas viewport rect updates from ResizeObserver, resize, and captured scroll events now share one pending animation-frame measurement; the first measurement remains immediate and cleanup cancels pending work. Pinch initialization and pinch-to-pan handoff now read touch entries directly from the Map iterator rather than allocating intermediate arrays. Gesture thresholds, ordering, and viewport behavior are unchanged.

Wheel zoom reads a fresh container client rect before calculating its focal point, preventing a one-frame stale anchor when page or nested scrolling overlaps a wheel gesture.


## Implemented follow-up — safe WebGL context-loss fallback

`WebGLDissolveStage` no longer calls `preventDefault()` for `webglcontextlost` or marks a restored context ready while retaining invalid GPU handles. On loss, the WebGL overlay is hidden and the shared Canvas2D renderer continues the active burst; later bursts remain on Canvas2D for that stage instance. This is a correctness and recovery safeguard, not a measured performance gain. Rebuilding WebGL resources can be considered separately if profiling justifies the added lifecycle complexity.


## Implemented follow-up — deterministic Dissolve stage teardown

The root provider now tears down the shared stage on unmount instead of only cancelling bursts. The engine tracks and cancels its pending RAF, releases active burst textures, removes viewport resize listeners and the display-DPR subscription, removes the SVG filter and both overlay canvases, and zeros Canvas2D backing stores. WebGL teardown deletes the VAO, both buffers and program when the context is valid, then calls `WEBGL_lose_context` because this stage is no longer needed. The stage reference is reset so a later provider mount can initialize a fresh renderer. This closes concrete resource-retention paths; actual heap/VRAM savings still require device profiling.

## Implemented follow-up — reuse compiled workflow evaluation indexes

The live Workflow runtime now compiles node, segment, and incoming-edge lookup Maps when the workflow node/edge arrays or segment metadata change. Subsequent pin-state, manual-pulse, timer-output, and schedule-tick evaluations reuse those indexes instead of rebuilding them for every evaluation. Per-evaluation output Maps/Sets and traversal state remain isolated, so cycle protection, evaluation order, timer triggers, pending pin actions, and MQTT dispatch behavior are unchanged. This is a source-level reduction in repeated graph setup; verify CPU time with the same dense-workflow and live-pin update trace before claiming a measured speedup.


## Implemented follow-up — identity-aware Canvas store selectors

Canvas wire activity now reuses its derived boolean array while the immutable `pinsState` reference is unchanged. Canvas group selectors independently cache group icon, auxiliary-node lookup/capacity, and pin counters against the store slices they actually consume. Theme, navigation, toast, and other unrelated store updates therefore skip repeated wire-array mapping, auxiliary-node searches, and group pin scans. Pin state, group configuration, segment metadata, and auxiliary-node changes still refresh the corresponding values. This is a source-level reduction in selector work; validate selector execution counts and dense-canvas frame time on a device before claiming a measured runtime gain.


## 2026-12-04 measurement and platform audit

- [Root dashboard bundle baseline](./BUNDLE-BASELINE-2026-12-04.md) records the December 1 to December 4 Turbopack comparison and separates bundle weight from runtime performance.
- [Next.js / React capability audit](./NEXT-REACT-CAPABILITY-AUDIT-2026-12-04.md) records capabilities already active and server-only features intentionally deferred because the dashboard is statically exported.
- Next runtime work remains measurement-led: validate Canvas selector changes with Android WebView traces before claiming CPU or FPS improvements.


## Implemented follow-up — correct browser metric aggregation

The opt-in performance observer now computes CLS as the maximum valid session window rather than summing layout shifts across the full document. Event Timing entries are grouped by interaction ID before selecting the worst observed interaction, and the report includes input-delay, processing-duration and presentation-delay attribution. The short-lived interaction cache is bounded to 200 IDs. This improves diagnostic correctness; it does not create official field INP data or claim a runtime speedup. Use `web-vitals/attribution` or a RUM provider for field INP and use matched DevTools/Perfetto traces for device-level comparisons.


## Implemented follow-up — defer unvisited workspace tabs

The Modules and Automations workspaces now gate their lazy tab children until first activation. React `Activity` still preserves state for visited tabs, so drafts survive tab switches without loading the inactive form/list chunks on the first workspace visit. This is a source-level reduction in eager tab work, not a measured bundle-size or runtime-speed claim. Validate with a browser network trace while opening each workspace and switching tabs.


## Implemented follow-up — lazy settings panels with state retention

The Settings workspace now mounts only its active settings panel initially. A panel is mounted the first time its tab is selected, then retained in a hidden React `Activity` boundary. This prevents unvisited dynamic settings chunks from being requested during the first settings visit and preserves local form drafts when switching between already visited categories. The implementation intentionally excludes the expensive Canvas/Spatial/Trellis workspaces. Validate actual chunk requests and tab-switch behavior with a browser/WebView trace; this is a source-level optimization, not a measured speedup.


## Implemented follow-up — remove idle modal layer promotion

The shared `CenterMorphModal` no longer pins `will-change: clip-path` for the entire lifetime of an open dialog. Motion and the browser retain responsibility for animation-time layer decisions; the Center Morph clip-path reveal and exit remain unchanged. This avoids an unconditional large-surface compositing hint on browsers where clip-path promotion is not reliable. It is a source-level GPU-memory/layer-lifetime correction, not a measured FPS claim.

## Implemented follow-up — avoid pop-layout for action icon swaps

`ActionSwapIcon` uses `AnimatePresence`'s synchronous mode instead of `popLayout`. Both icon states already occupy the same grid cell in a fixed inline-grid wrapper, so removing the pop-layout positioning phase avoids unnecessary layout projection for frequent button-state changes while preserving the existing overlapping enter/exit variants, timings, and visual feedback. Validate interaction frame-time on a matched device before claiming a numeric gain.


## Implemented follow-up — frame-aligned touch scroll delegation

Canvas group-body touch scrolling now stores the latest pointer Y and applies the accumulated `scrollTop` delta at most once per animation frame. A pending delta is synchronously flushed on pointer completion, pinch handoff, and gesture reset so the final finger movement is not lost. The existing scroll delegation threshold, direction, native scroll container, pan/pinch state machine, and device-control behavior are unchanged. This reduces redundant per-event DOM writes at high pointer rates; device-level frame-time gains remain unmeasured until a matched Android WebView trace is captured.


## Implemented follow-up — stabilize modal motion props and skip unused transition geometry

`CenterMorphModal` now memoizes its initial, animate, exit, and transition definitions for the active corner radius and animation preference. Modal form state changes therefore reuse stable Motion targets without changing the center-fold reveal or its timing. The WAAPI `PageTransition` fallback now measures the container rectangle only for `iris`, the sole preset that uses the pointer position; all other effects avoid that synchronous layout read. Both changes preserve the full motion design and dashboard animation preference. Device-level FPS gains remain unmeasured until a matched physical-device trace is captured.


## Implemented follow-up — gesture-scoped magnetic connection validation

Workflow port dragging now retains its lazily constructed connection validator across pointer frames. The validator is rebuilt only when the active workflow's immutable node or edge array identity changes, and only when a candidate enters the magnetic snap radius. This removes repeated node/edge index construction from steady-state pointer frames while preserving the same nearest-valid-target scan and final authoritative connection check. Graph traversal and connection rules are unchanged. The improvement is a source-level reduction in repeated graph setup; no browser FPS or Android WebView latency gain is claimed without a matched device trace.


## Batch 4 follow-up — Mobile Dock layout projection

The mobile `ExpandableTabs` navigation shell and active tab previously interpolated CSS `width`/`height` directly. They now update to their target layout and let Motion project the visual transition through transforms. Direct shell children and tab content wrappers use nested layout projections for scale correction. Stable layout dependencies limit measurements to real shell/tab geometry changes rather than every parent render. Existing panel, pill, spring, drag and RTL motion remain enabled. This is a source-level rendering-path optimization; physical-device FPS and frame-time improvements remain unmeasured pending a matched iPhone/Android trace.

The Dock's off-screen Persian label measurement also uses stable per-item ref callbacks and a label-signature dependency. Active route/panel state changes reuse the existing measurements and observer rather than repeating geometry reads and observer setup; label additions/changes still trigger fresh measurements.


## CodSpeed baseline and verified MQTT parser optimization — 2026-12-05

The new CodSpeed suite records 11 deterministic CPU Simulation benchmarks for MQTT, workflow evaluation, configuration synchronization, and macro execution. Baseline run: [6b1413f](https://app.codspeed.io/KavehAhangar051/Home-Control-Dashboard/runs/6b1413fed50cf18c8da50d99).

The full `state_sync` parser initially modeled at **1.0275 ms**. Its flamegraph attributed **98.1 µs (9.55%)** to recursive `isJsonObject` / `isJsonValue` validation. Since the payload has already been decoded by `JSON.parse`, the parser now checks only the record shape at those boundaries and retains the existing field-specific type/range validation for every consumed field.

Two post-change main runs measured **0.943833 ms** and **0.943938 ms** for the same workload (about **8.1% lower modeled CPU time** than baseline). The focused differential flamegraph reports an **8.86%** benchmark improvement and shows the recursive validators removed from the call tree, replaced by a 5.4 µs record guard. The suite-level comparison still labels all 11 benchmarks unchanged; treat the result as a focused CPU Simulation improvement, not as wall-clock latency or device FPS evidence. These values belong to the original single-bench async runner; after the sync/async split, use run `6b1416` as the new baseline and do not compare values across that harness change. [First post-change run](https://app.codspeed.io/KavehAhangar051/Home-Control-Dashboard/runs/6b1414a3427a8bdaefe6f4ca) · [Repeat run](https://app.codspeed.io/KavehAhangar051/Home-Control-Dashboard/runs/6b1415130090671719c8e1ef) · [Differential flamegraph](https://app.codspeed.io/KavehAhangar051/Home-Control-Dashboard/runs/compare/6b1413fed50cf18c8da50d99..6b1415130090671719c8e1ef?uri=benchmarks%2Fmqtt.bench.mjs%3A%3Amqtt%3A%2520parse%2520full%2520state_sync%2520snapshot&runnerMode=Simulation).

No MQTT payload shape, ESP32 command, acknowledgement, timer, Cloudflare contract, or persistence behavior was changed. This does not replace physical-device profiling for end-to-end latency or FPS.


## CodSpeed synchronous and asynchronous suite separation — 2026-12-05

The benchmark entry point now separates CPU-only workloads from promise-based pin-update workloads. MQTT, workflow, configuration, macro, and Canvas benchmarks run through Tinybench `runSync()`; optimistic/batch pin-update benchmarks retain `run()` because their gateway path is asynchronous. CI uses a two-job matrix in the same workflow so CodSpeed aggregates both suites while keeping their execution models accurate.

The first split-suite run contains 21 benchmarks: 18 synchronous MQTT/workflow/config/Canvas workloads measured with Tinybench `runSync()`, and 3 asynchronous pin-update workloads measured with `run()`. The run [6b1416](https://app.codspeed.io/KavehAhangar051/Home-Control-Dashboard/runs/6b1416eba105dade1006bdaf) is the new baseline. Its `state_sync` result is 790.7 µs with 5 system calls and no CodSpeed issue warning; the previous async-runner warning is no longer reported.

CPU Simulation still excludes system-call time, so do not treat its values as end-to-end wall time or FPS. CodSpeed Walltime uses Macro Runners, which are limited to organization-owned repositories; this personal-account repository therefore remains on CPU Simulation. Use browser/Android WebView traces for real interaction latency and frame pacing.


## CodSpeed batch-store atomic update and magnetic benchmark fidelity — 2026-12-05

The eight-output batch pin path now merges digital state and analog duty updates in one Zustand state transition. The store action lazily copies only maps that contain changed values and returns the original state when both update maps are already identical. This removes a second listener notification and avoids publishing no-op updates in the idempotent batch case. The gateway call, action ordering, optimistic values, rollback behavior, timer cleanup, and MQTT/Local WebSocket/Cloudflare contracts remain unchanged.

The 96-node magnetic-target benchmark now primes and reuses the same gesture-scoped connection validator as useWorkflowInteractions, measuring the per-pointer-frame scan rather than repeatedly rebuilding graph indexes. The separate workflow wire-validation benchmark continues to measure validator construction and a full target scan. CodSpeed comparison is pending; Simulation remains a CPU-work metric, not device FPS or wall-clock input latency.


## Workflow evaluator incoming-signal allocation reduction — 2026-12-05

CodSpeed flamegraphs showed evalNode consuming 77.1% inclusive time in the representative precompiled live-tick benchmark, with evaluateIncomingSignals accounting for 16.5% inclusive time. The evaluator now encodes the four incoming-signal facts (has incoming, any true, all true, first true) in a numeric bitmask instead of allocating an object for every node. The traversal still evaluates every incoming edge in the same order, preserves the no-input defaults and cycle guard, and passes the same booleans into segment/group evaluation. Domain/protocol regression tests, TypeScript typecheck, Biome lint/format and CodeQL passed for the release commit. CodSpeed comparison is recorded below; its runner hardware differs, so the numerical delta is not treated as a verified speedup.


## CodSpeed measurements after the December 5 optimizations

- **Batch pin updates:** the benchmark moved from 1,143.6 µs (run `6b1416`) to 187.8 µs (run `6b141b`). CodSpeed flagged different CPU hardware between those runs, so the raw 6.1× ratio is not a hardware-matched claim. The flamegraphs do verify the structural change: the old path called Zustand `setState` twice (971.2 µs inclusive) and ran two shallow comparisons; the new path calls `setState` once (35.7 µs inclusive) through `setPinsStateAndAnalogValues`. The gateway and rollback paths are unchanged. [Comparison](https://app.codspeed.io/KavehAhangar051/Home-Control-Dashboard/runs/compare/6b1416eba105dade1006bdaf..6b141b86427a8bdaefe6f5ae)
- **Magnetic Canvas lookup:** the corrected steady-state per-pointer-frame benchmark measured 165.3 µs. Do not compare it directly with the former 377.2 µs result: the old benchmark rebuilt the connection validator on every invocation, while the corrected one reuses the gesture-scoped cache used by the live interaction. [Run](https://app.codspeed.io/KavehAhangar051/Home-Control-Dashboard/runs/6b141cc0427a8bdaefe6f5f8)
- **Workflow live tick:** the precompiled graph benchmark measured 543.9 µs before and 526.2 µs after the incoming-signal bitmask change. The compare report flags different CPUs (AMD EPYC 9V45 vs Intel Xeon 6975P-C) and marks the suite unchanged; the 3.3% raw delta is therefore not a confirmed speedup. The flamegraph's `evaluateIncomingSignals` self time moved from 61.5 µs to 45.2 µs, also across different hardware. The optimization removes one summary-object allocation per visited node while preserving traversal order and evaluation semantics. [Comparison](https://app.codspeed.io/KavehAhangar051/Home-Control-Dashboard/runs/compare/6b141b86427a8bdaefe6f5ae..6b141cc0427a8bdaefe6f5f8)

All reported values are CodSpeed CPU Simulation estimates, not wall-clock latency or mobile FPS. Runner hardware variability currently prevents a strict numeric regression verdict for the two code changes; retain the profile/call-count evidence and validate real interaction latency with browser or Android WebView traces when available.


## Measured hot-path follow-ups — icon search, voice phonetic fold, MQTT state-sync loops — 2026-12-15

Audited with the `optimize-javascript` skill (Node 22.22.3, same-process warm-up + A/B baseline/change runs; values are local JS micro-benchmarks, not device FPS or wall-clock latency):

- **Icon search (`searchIconCatalog`):** profiling showed per-entry keyword arrays re-scanned with `.includes()` on every keystroke. Lowercased keywords are now joined once at module init and searched with a single `includes()`; the exact/prefix/keyword/category scoring order, weights and result ordering are unchanged (0 mismatches across 8000 generated queries). Local benchmark: ~29 µs/op → ~15.5 µs/op for mixed queries, "lamp" ~27 µs → ~13 µs.
- **Voice fallback fold (`foldPersianPhoneticFallback`, `splitGluedPersianTokens`):** CPU profiling of candidate resolution attributed 30.6% self time to `foldPersianPhoneticFallback`, which ran seven chained Persian replace passes per word. It is now a single charCode scan plus bounded 256-entry phrase caches matching the existing `normalizeStrictVoicePhrase` cache pattern; `splitGluedPersianTokens` (cacheable deterministic output) uses the same bounded cache. Output-identical on the test corpus and production phrases. Local benchmark: `foldPersianPhoneticFallback` (repeated production phrases) ~4.15 µs/op → ~0.07 µs/op; end-to-end `executeVoiceCommandFromCandidates` (60 segments / 20 commands) ~170 µs/op → ~85 µs/op. No matching thresholds, token order, or dispatch semantics changed.
- **MQTT `state_sync` (`parseMqttStateMessage`):** the six key sweeps used `for…in` + `Object.hasOwn`; switching to `Object.keys()` index loops preserves key order and own-property-only semantics (identical output on the benchmark payload). Local benchmark: ~26.6 µs/op → ~21.7 µs/op.

TypeScript (`tsc --noEmit`), Biome lint/format and Biome-checked style were run for the three touched files. No threshold, payload, pin/board validation, or UI motion behavior was changed; CodSpeed CI remains the reference for CI hardware-normalized comparisons.

## Dissolve grain-step alpha culling — 2026-12-18

The WebGL and Canvas2D grain loops now compute the base smoothstep alpha before resetting the remaining output fields and skip `GrainVariant.step` when that base alpha is already at or below the renderer's existing `0.01` discard threshold. Only `dust`, `sand`, `vortex`, `snap`, `fling`, and `charge` opt in: their callbacks do not raise alpha (charge only attenuates it). Inbound and tint variants that assign alpha remain unchanged. The targeted test checks opt-in safety, both production loop placements, and equality of visible per-grain outputs.

`npm run bench:dissolve` builds deterministic 6,000-grain timing/prepare fixtures from the real variant callbacks and runs 60 frame-iterations across 11 alternating A/B samples per case. In one isolated Node 22.22.3 run, the step-loop median reductions at progress 0.90 ranged from **42.3% (sand) to 94.4% (charge)**; at 1.10 they ranged from **69.7% (sand) to 94.8% (charge)**. At 0.55, fewer callbacks were skipped and results ranged from a **3.3% regression to a 1.0% reduction**, so no early-phase gain is claimed. The benchmark asserts identical visible-output checksums but does not execute Canvas/WebGL drawing; these are local loop costs, not end-to-end renderer time or device FPS. Browser/Android profiling is still needed for production frame-time evidence.

## Dissolve WebGPU compute/render backend — 2026-12-18

The Dissolve stage now asynchronously requests WebGPU when available. Twelve standard grain variants calculate their per-grain transform, alpha, tint and shading in a WGSL compute pass, then draw textured instances through a WebGPU render pass. The engine batches those passes into one command submission per animation frame. `peel`, `melt`, custom drawing, unavailable WebGPU, device loss and setup errors keep their Canvas2D or WebGL2-compatible paths; WebGL textures are created lazily only when they are needed as a fallback. Per-burst GPU buffers/textures are released when bursts finish or the device is lost, and the WebGPU canvas is suspended outside active GPU frames.

**Performance claim:** When WebGPU is available and initialization succeeds, the twelve supported effects compute per-grain transforms, alpha, tint and shading in WGSL instead of running those `GrainVariant.step` calculations in the JavaScript frame loop; active GPU work is submitted once per animation frame. This moves that per-grain simulation work off the main-thread JavaScript loop. It does not yet establish lower total frame time or higher FPS on target devices: `tests/dissolve-webgpu-shader.test.mjs` validates WGSL syntax and semantics with Naga, while `npm run bench:dissolve` measures a separate JavaScript culling loop and does not execute WebGPU.
