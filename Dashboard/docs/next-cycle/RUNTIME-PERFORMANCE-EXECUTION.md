# Runtime performance execution plan

**Workstream:** 1 of 5  
**Status:** Partially implemented — Tasks 1, 3, 5 and 6 verified against the code (2026-12-15 audit; see `docs/next-cycle/PERFORMANCE-OPTIMIZATION-SKILL-AUDIT.md`). Tasks 2, 4 and 7 are not yet verified at frame level — their implementation paths exist but need real-device measurement.  
**Strategy source:** `docs/performance/60-FPS-STRATEGY.md`  
**Method source:** `docs/performance/RUNTIME-EFFICIENCY-ROADMAP.md`  
**Android method source:** `docs/performance/ANDROID-WEBVIEW-PROFILING.md`

## Purpose

The 60 FPS strategy and the efficiency roadmap already define the target, the frame budgets, the guardrails and the measurement procedure. This document does not restate them. It converts the open items into a bounded, verifiable implementation plan with explicit file targets and acceptance criteria.

The guarantee stays unchanged: 60 FPS is a baseline target on 60 Hz displays, not an application-imposed cap, and visual fidelity is never silently reduced. Any reduction in motion is either a user setting or an explicit, documented tier decision.

## Scope

In scope:

1. Coalescing pinch and wheel zoom work into one animation frame.
2. Removing synchronous persistence from workflow drag and resize frames.
3. Removing per-frame React state for transient drag tilt.
4. Making the `animationsFps` preference affect real rendering cadence.
5. Exposing a document-level performance tier attribute for CSS-side decisions.
6. Suspending continuous animation loops when the document is hidden.
7. Removing the forced reflow in the theme toggle path.

Out of scope for this workstream:

- New workspaces, new visual effects, or redesigns of existing surfaces.
- Web Worker introduction. That remains Batch 3 of the efficiency roadmap and requires its own evidence.
- Global GPU layer promotion. Explicitly forbidden by the existing guardrails.
- Any change to MQTT ordering, acknowledgement semantics, or command dispatch behavior.

## Task 1 — Coalesce pinch and wheel zoom into one frame

**Problem.** Zoom gestures can run geometry and style work more than once per frame, which inflates the per-frame cost exactly when the user is interacting.

**Required behavior.**

- At most one zoom computation and one applied transform per animation frame.
- The most recent gesture sample wins; intermediate samples are discarded, never queued.
- The first sample of a gesture applies immediately so the interaction never feels delayed on its first frame.
- Cleanup cancels any pending frame on unmount, gesture cancel, and pointer cancel.
- The focal point continues to read a fresh container rect, preserving the existing stale-anchor fix.

**Acceptance criteria.**

| Check | Expected result |
|---|---|
| Rapid wheel zoom over a dense canvas | One transform application per frame, no visual stepping |
| Two-finger pinch on Android WebView | Scale tracks fingers with no drift after 10 seconds of continuous gesture |
| Gesture interrupted by unmount | No pending frame callback executes after teardown |
| Zoom limits | Minimum and maximum scale clamps are unchanged |

## Task 2 — Remove synchronous persistence from drag and resize frames

**Problem.** Writing layout state on every pointer frame puts storage serialization inside the interaction budget.

**Required behavior.**

- During an active drag or resize, only transient in-memory geometry updates.
- Persistence happens once on gesture end, or after an idle commit window if the gesture is long-running.
- A gesture interrupted by unmount or navigation still commits its last geometry.
- Persisted shape and storage key are unchanged. This is a timing change, not a format change.

**Acceptance criteria.**

| Check | Expected result |
|---|---|
| Drag a workflow node for 5 seconds | Exactly one persistence write after release |
| Reload after a drag | Node position matches the released position |
| Interrupted gesture (tab switch mid-drag) | Last geometry is committed, no corrupt entry |
| Storage payload | Identical schema to the pre-change format |

## Task 3 — Remove per-frame React state for drag tilt

**Problem.** A transient visual value stored in React state forces a render and commit on every pointer frame.

**Required behavior.**

- Transient tilt is applied through a ref plus a direct style write, or through a CSS custom property.
- No component re-render is triggered by tilt changes alone.
- The resting state after gesture end is identical to current behavior.
- Reduced-motion and the animations-disabled setting continue to suppress the effect.

**Acceptance criteria.**

| Check | Expected result |
|---|---|
| React Profiler during a drag | Zero renders attributable to tilt |
| Visual comparison | Tilt angle and easing indistinguishable from current build |
| Animations disabled in settings | No tilt applied |

## Task 4 — Make `animationsFps` affect real rendering cadence

**Problem.** The preference exists but does not currently govern the cadence of continuous animation work, so the setting is not honest.

**Required behavior.**

- A single shared frame scheduler reads the preference and throttles continuous loops to the selected cadence.
- The default remains display-native cadence. A high-refresh display is never capped unless the user chooses a lower cadence.
- Discrete transitions (open, close, hover, press) are not throttled; only continuous loops are.
- The preference is read once per change, not per frame.

**Acceptance criteria.**

| Check | Expected result |
|---|---|
| Default setting on a 120 Hz display | Loops run at display cadence |
| Explicit low cadence selected | Measured loop callback rate matches the selection within tolerance |
| Setting changed while a loop is running | New cadence applies without restarting the animation |
| Discrete UI transitions | Unaffected by the setting |

## Task 5 — Document-level performance tier attribute

**Problem.** CSS has no reliable, single source of truth for the active tier, which pushes tier decisions into JavaScript.

**Required behavior.**

- The document element carries `data-perf-tier="full"` or `data-perf-tier="lite"`.
- The attribute is written once during theme and preference initialization and updated only on tier change.
- The existing `useIsLitePerformanceTier` hook and the attribute read from the same resolved value; no second independent tier calculation.
- The attribute is set before first paint where possible, to avoid a tier flash.

**Acceptance criteria.**

| Check | Expected result |
|---|---|
| First paint on a low-memory Android device | Attribute already correct, no visible switch |
| Tier change at runtime | Exactly one attribute write |
| Hook and attribute | Always agree |

## Task 6 — Suspend continuous animation when the document is hidden

**Problem.** Continuous loops that keep running in a hidden tab or a backgrounded WebView spend CPU and battery for nothing.

**Required behavior.**

- On `visibilitychange` to hidden, continuous loops stop scheduling new frames.
- On return to visible, loops resume without a visible jump: resume from the current state, do not replay elapsed time.
- Device state updates, MQTT handling and reconnection logic are unaffected. This task governs animation only.
- The existing native page-visibility behavior for compositor-driven loops is respected, not duplicated.

**Acceptance criteria.**

| Check | Expected result |
|---|---|
| Background the Android app for 60 seconds | No animation frame callbacks recorded in that window |
| Return to foreground | Animation resumes within one frame, no catch-up burst |
| Pin update received while hidden | Still applied correctly on return |

## Task 7 — Remove the forced reflow in the theme toggle

**Problem.** Reading a layout-affecting property immediately after a style write forces a synchronous layout inside a user-visible interaction.

**Required behavior.**

- No layout-forcing read between a style write and the next frame in the toggle path.
- If a value must be read to restart a transition, use a frame boundary rather than a forced reflow.
- The theme transition remains visually identical, including the first toggle after load.

**Acceptance criteria.**

| Check | Expected result |
|---|---|
| Performance trace of a theme toggle | No forced reflow warning attributable to the toggle |
| First toggle after cold load | Transition plays correctly |
| Rapid repeated toggles | No stuck or skipped transition |

## Measurement protocol

Every task above is accepted only with a before and after capture under identical conditions. Follow the recorded procedure in `docs/performance/RUNTIME-EFFICIENCY-ROADMAP.md` and `docs/performance/ANDROID-WEBVIEW-PROFILING.md`.

Required for the pull request:

1. Same device, same browser build, same refresh rate, same brightness, same thermal state, same network.
2. Three fixed scenarios, each repeated at least three times: dense canvas pan and zoom, workflow node drag and resize, Android background then foreground transition.
3. Reported metrics: frame-time distribution including the 95th percentile, long-task count and total duration, interaction latency, and renderer memory for the Android runs.
4. Record the host process and the WebView renderer process separately. A host-process-only reading is not acceptable evidence.
5. If a change shows no measurable benefit, revert it and record the negative result. A documented negative result is a valid outcome.

## Expected file targets

These are the expected areas of change. Confirm against the source before editing; this list is a starting map, not an authority.

| Task | Expected area |
|---|---|
| 1 | Canvas viewport and gesture handlers under `features/iot/components/canvas/` |
| 2 | Workflow interaction and persistence paths under `features/iot/components/workflows/` |
| 3 | Drag presentation layer for workspace cards |
| 4 | Shared frame scheduling in `lib/` plus the stability settings preference wiring |
| 5 | Theme and preference initialization, alongside `lib/hooks/use-performance-tier` |
| 6 | Shared animation loop utilities and the native visibility bridge |
| 7 | `ThemeToggle` and its transition helper |

## Test expectations

Extend the existing suites rather than creating parallel ones:

- `tests/frame-budget.test.mjs` — scheduler coalescing, cadence selection, hidden-document suspension.
- `tests/animation-fidelity.test.mjs` — tier resolution agreement and reduced-motion precedence.
- `tests/canvas-store-selectors.test.mjs` — no new subscription fan-out from the tilt change.

New domain or protocol tests remain subject to the existing owner-approval rule. Do not add tests that assert toast appearance or other presentational details.

## Definition of done

- All seven tasks either shipped with measurements or explicitly deferred with a recorded reason.
- `bun run check` passes; Oxlint stays at zero warnings and zero errors.
- Before and after measurements attached to the pull request.
- `ARCHITECTURE.md` gains one dated section describing the verified behavior, and `docs/architecture/INDEX.md` lists that section title.
- `docs/TECH-DEBT.md` rows for the addressed items move to a resolved state with evidence, not with an intention.
