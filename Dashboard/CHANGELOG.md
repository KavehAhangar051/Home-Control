## Dashboard 1.41.17 — Free Canvas motion frame pacing

- Removes per-gesture `will-change` promotion/demotion from the full text-bearing Canvas world plane; the small dot-grid layer keeps a stable transform hint to avoid start/stop compositor churn.
- Gates viewport spatial culling on a bounded 64 CSS-pixel screen-space movement threshold while preserving immediate refreshes for node geometry/active-state mutations and viewport resizes.
- Keeps camera transforms frame-synchronous and preserves existing inertia, pinch, wheel, pointer, animation, accessibility, and full-visual-quality behavior.
- Avoids changing ESP32, backend, MQTT/WebSocket, persistence, or device-state behavior.

