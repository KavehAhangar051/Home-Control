# Mobile toast stack

Date: 2026-12-06

## Intent
On phone-sized viewports, keep multiple toast notifications visible without presenting them as a tall, spaced column. The newest toast should be the foreground card nearest the bottom edge; older toasts remain partially visible behind it.

## Approaches
- Replace the previous toast whenever a new one arrives: rejected because it discards an existing notification.
- Reorder the toast state and change the notification lifecycle: rejected because it changes notification semantics unnecessarily.
- Keep the existing toast order and timers, and use a responsive overlapping presentation: selected because it changes only mobile presentation and preserves current behavior.

## Design
- Reuse the existing `ToastProvider` array, three-item cap, per-toast timers, close/action controls, Escape handling, and live regions.
- On mobile only, overlap adjacent cards by a fixed peek amount and assign stacking depth so the newest card is visually in front. Older cards are slightly scaled back.
- Keep desktop's spaced vertical stack unchanged.
- Do not modify notification producers, Zustand state, MQTT/WebSocket, Cloudflare persistence, ESP32 commands, or Native code.

## Verification
Run the repository's documented lint, format, typecheck, test, version validation, and Dashboard release workflow checks. No new UI test or Playwright test is permitted by repository policy.
