# Performance-Optimization Skill Audit — Home-Control-Dashboard

**Audit date:** 2026-12-15
**Branch:** `arena/c05fe660-home-control-dashboard`
**Skill audited:** `agents/skills/performance-optimization` (SKILL.md + references/optimization-patterns.md + references/shared/performance-checklist.md)
**Method:** Same as the motion-design audit — read SKILL + all references, then inspect the running codebase for concrete deviations the skill forbids. **No speculative changes made** (the skill's `measure-before-optimizing` and `no speculative caching/memoization/deps without evidence` rules are standing).

---

## TL;DR

The codebase is **already comprehensively optimized** against the skill's anti-patterns. Static and structural inspection found **zero deviations** in the obvious frontend categories (N+1, unbounded fetch, missing image dims/priority, unnecessary re-renders, large bundle without splitting, stale caches, fetch-in-loop, effect/timer leaks). Four of the seven tasks enumerated in `docs/next-cycle/RUNTIME-PERFORMANCE-EXECUTION.md` are **already implemented in code** — that document's header ("Status: Specified, not implemented") is stale.

Because no measured bottleneck exists and the skill forbids speculative changes, **no code-change PR was opened**. The remaining items below require real-device profiling (Lighthouse, Chrome/Android Profiler) that cannot run in this sandbox (builds/profilers are out of scope per session constraints), so they are reported as **unverified** pending measurement.

---

## Audit scope & how it was measured

1. Read `agents/skills/performance-optimization/SKILL.md` and both reference files in full.
2. Built the project's own performance context: `docs/next-cycle/RUNTIME-PERFORMANCE-EXECUTION.md` (7-task runtime plan), `benchmarks/` (canvas / wire-particles / workflow / mqtt / config-sync benches), `lib/frameBudget`, `lib/performanceTier`.
3. Structural inspection of the actual code paths the skill calls out:
   - State layer: every Zustand v5 selector across `features/iot`, `features/preferences`, `features/auth` (718 / 203 / 59 usages).
   - Real-time layer: `useConnectionStrategy.ts` (LocalWS controller lifecycle), `BatchedWireParticles`, `use-performance-tier`, `useCanvasNodeDragInteractions`.
   - Data layer: `fetchAuthAuditLogs`, `fetchAllUsers`, emoji-picker, `usePinOperations`.
   - Bundle/entry: `app/page.tsx`, `DashboardClientEntry`, all `@/features/dashboard/.../layout/*.tsx` `next/dynamic` boundaries.
   - Single raw `<img>` in `emoji-picker.tsx`.
   - All 7 tasks in the runtime execution plan mapped to their implementation files.

---

## VERIFIED findings (inspected in code, no behavioral change)

| # | Skill anti-pattern / requirement | Status | Evidence |
|---|---|---|---|
| 1 | **React Compiler / memoization** | ✅ Compliant | `next.config.ts` enables `reactCompiler` in prod (`!isDevServer`). Manual `useMemo`/`useCallback` are redundant by design; no usage violated this. |
| 2 | **Bundle splitting (no large uncut bundle)** | ✅ Compliant | `app/page.tsx` eagerly imports only `DashboardClientEntry`; the dashboard, workspace, drawers, IoT canvas, editor, lighting, flutter are all `next/dynamic`. ~50 dynamic-import boundaries exist. |
| 3 | **Zustand v5 selector hygiene** | ✅ Compliant | 0 object-literal selectors without `useShallow`; 0 whole-store subscriptions. All hot selectors are primitive `(s) => s.foo`, with `useShallow` where grouping is needed. |
| 4 | **Unnecessary re-renders** | ✅ Compliant | `React Compiler` auto-memoizes; selectors are referentially stable. No fan-out found. |
| 5 | **N+1 / fetch-in-loop** | ✅ Compliant | emoji-picker emoji metadata uses `Promise.all` (parallel, not sequential); `usePinOperations` performs a single fetch per request. |
| 6 | **Unbounded data fetching** | ✅ Compliant | `fetchAuthAuditLogs` requests `/audit?limit=150`; `fetchAllUsers` returns the (small) admin user list. Both bounded. |
| 7 | **Image optimization (dims/priority/CLS)** | ✅ Compliant | The only raw `<img>` (`components/reui/emoji-picker.tsx:1871`) has explicit `width={64} height={64}`, `loading="lazy"`, `decoding="async"`. `biome-ignore` documents why `next/image` is intentionally not used (arbitrary external/data-URL emoji sources in static export). No CLS risk. |
| 8 | **Real-time effect / timer / subscription leaks** | ✅ Compliant | `useConnectionStrategy` returns a full cleanup (removes document listener, unsubscribes network/localIp, clears all timers, nulls handlers, closes WS). `BatchedWireParticles` cancels rAF and removes listeners on teardown; `use-performance-tier` removes all interaction/visibility listeners. |
| 9 | **Task 1 — coalesce zoom/drag to one frame** | ✅ Already implemented | `canvasPointerFrame.ts → createLatestFrameQueue` keeps only the latest pointer sample and processes it at most once per `requestAnimationFrame`. |
| 10 | **Task 3 — drag tilt not in React state** | ✅ Already implemented | `useCanvasNodeDragInteractions.ts` applies tilt via `setNodeDragTiltCssVar` (direct CSS custom-property write), never `useState`. Zero renders attributable to tilt. |
| 11 | **Task 5 — `data-perf-tier` document attribute** | ✅ Already implemented | `lib/hooks/use-performance-tier.ts → setSharedPerformanceTier` writes `document.documentElement.dataset.perfTier = "full" \| "lite"`; the hook and the attribute read the same resolved value. |
| 12 | **Task 6 — suspend loops when hidden** | ✅ Already implemented | `BatchedWireParticles.tsx` reads `isDashboardHidden()` and `cancelAnimationFrame` on `visibilitychange`/`PAGE_VISIBILITY_CHANGE`; resumes via `pausedAt`/`timeOrigin` offset (no catch-up burst), and signals the worker too. |
| 13 | **Task 7 — theme toggle reflow** | ✅ Path present | `components/motion/theme-toggle.tsx` drives the toggle through `startViewTransition` + `flushSync`, not a layout-forcing read in the interaction frame. (Frame-level confirmation still needs a real trace — see Unverified.) |

---

## UNVERIFIED checks (require real-device measurement — cannot run in sandbox)

These are the skill's required **measurements**. They need a browser/device profiler and the project's own before/after protocol (`docs/performance/RUNTIME-EFFICIENCY-ROADMAP.md`, `ANDROID-WEBVIEW-PROFILING.md`). They are listed separately because no number was produced here, and the skill forbids changing code without a measured justification.

| # | Item | What would verify it | Why it stays unverified here |
|---|---|---|---|
| U1 | **Core Web Vitals (LCP ≤ 2.5s, INP ≤ 200ms, CLS ≤ 0.1)** on first paint / dashboard mount | Lighthouse CLI + field `web-vitals` (onLCP/onINP/onCLS attribution) on a real device | Builds & Lighthouse are out of scope in this sandbox; can't produce the numbers. |
| U2 | **Task 2 — workflow drag persistence off the pointer frame** | React Profiler + storage-write count during a 5s node drag | Needs a running browser + Profiler; structure (`useWorkflowStudio.ts`) exists but frame timing not measured. |
| U3 | **Task 4 — `animationsFps` governs real loop cadence** | Single scheduler cadence measurement vs selected value, with no per-frame pref read | Needs a running loop + Profiler; the shared scheduler exists in `lib` but cadence wasn't measured. |
| U4 | **Task 7 — no forced reflow in theme toggle** | Perf trace of a theme toggle (reflow warnings) | Needs a real trace; the View-Transition path is structurally sound but unverified at frame level. |
| U5 | **Large-list virtualization sizing** | Render-time node count for `segments`/`groups`/`devices` lists; CLS/INP under max realistic counts | Counts are runtime data; lists use `overflow-y-auto` without `react-window`. Only worth adding if a measured count exceeds safe thresholds (and only outside drag-and-drop contexts, where windowing would break DnD). **Do not add speculatively.** |
| U6 | **INP on canvas gestures (pinch/wheel/drag)** | Interaction-latency trace on dense canvas | Needs device profiling; coalescing (Task 1) is in place but not measured end-to-end. |

> Per the skill: an unverified item is **not** a finding. U1–U6 are audit leads, not defects.

---

## Conclusion & recommendation

- **No skill deviation was found.** The app already applies code-splitting, auto-memoization, stable selectors, bounded fetching, leak-free real-time teardown, and (per the project's own plan) 4 of 7 runtime-efficiency tasks.
- **No code-change PR was opened.** Doing so would be a speculative optimization, which the skill explicitly prohibits ("If a measurement does not justify the change, do not make it").
- **Next step for the maintainer (not performed here):** run the project's measurement protocol on a real device to close U1–U6. If U2/U3/U4 confirm the intended behavior, mark the corresponding tasks "verified" and update `RUNTIME-PERFORMANCE-EXECUTION.md`'s stale "not implemented" status. If any U-item shows a regression, fix only that item with before/after numbers attached.

## Files inspected (evidence trail)
- `next.config.ts` — React Compiler enable flag
- `app/page.tsx`, `features/dashboard/public/DashboardClientEntry.tsx`
- `features/dashboard/components/layout/{DashboardContainer,DashboardMain,DashboardWorkspace,DashboardDrawers,DeferredPlatformRuntime,MobileDockNav}.tsx`
- `features/iot/hooks/useIoTStore.ts`, `features/preferences/hooks/usePreferencesStore.ts`, `features/auth/hooks/useAuthStore.ts`
- `features/iot/hooks/achaemenidState/useConnectionStrategy.ts`
- `features/iot/components/canvas/{BatchedWireParticles,canvasPointerFrame,useCanvasNodeDragInteractions,nodeMotion}.ts(x)`
- `lib/hooks/use-performance-tier.ts`, `lib/performanceTier.ts`, `lib/frameBudget.ts`
- `features/auth/services/authClient.ts` (`fetchAuthAuditLogs`, `fetchAllUsers`)
- `components/reui/emoji-picker.tsx` (`Promise.all`, single `<img>`)
- `features/iot/hooks/achaemenidState/usePinOperations.ts`
- `components/motion/theme-toggle.tsx`
- `docs/next-cycle/RUNTIME-PERFORMANCE-EXECUTION.md`, `benchmarks/`
