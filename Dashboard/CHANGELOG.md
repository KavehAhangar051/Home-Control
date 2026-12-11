## Dashboard 1.41.18 — Free Canvas camera hot-path reduction

- Defers movement-triggered spatial culling to one coalesced idle task (24ms deadline, 16ms fallback), always consuming the newest viewport; node geometry/active mutations and viewport resizes still refresh immediately.
- Uses `pointerrawupdate` when supported with a `pointermove` fallback, while preserving latest-event-per-frame camera updates and the existing gesture state machine.
- Removes redundant `backface-visibility: hidden` hints from the large world plane and dot-grid layer without changing camera transforms or user-facing visuals.
- Leaves ESP32, backend, MQTT/WebSocket, persistence, and device-state behavior unchanged.

## Dashboard 1.41.17 — Free Canvas motion frame pacing

- Removes per-gesture `will-change` promotion/demotion from the full text-bearing Canvas world plane; the small dot-grid layer keeps a stable transform hint to avoid start/stop compositor churn.
- Gates viewport spatial culling on a bounded 64 CSS-pixel screen-space movement threshold while preserving immediate refreshes for node geometry/active-state mutations and viewport resizes.
- Keeps camera transforms frame-synchronous and preserves existing inertia, pinch, wheel, pointer, animation, accessibility, and full-visual-quality behavior.
- Avoids changing ESP32, backend, MQTT/WebSocket, persistence, or device-state behavior.

