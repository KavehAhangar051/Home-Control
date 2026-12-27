---
name: animate
description: Implement or review UI animations and transitions in Home-Control-Dashboard using the repo's transitions.dev motion tokens, RTL view transitions, and dual reduced-motion rules.
---

# Animate (Home-Control-Dashboard)

Follow [`docs/MOTION-SYSTEM.md`](../../../docs/MOTION-SYSTEM.md) and [`.claude/rules/rtl-ui-motion.md`](../../rules/rtl-ui-motion.md) as the source of truth. CSS tokens live in `app/globals.css` and are mirrored in `lib/ease.ts` for `motion`-driven components.

## Tokens

### Primitive durations (`app/globals.css`)
- `--duration-micro`: `80ms` — press feedback, stagger steps
- `--duration-quick`: `150ms` — exits, tooltips, small state swaps
- `--duration-fast`: `250ms` — overlays opening, sliding indicators
- `--duration-medium`: `350ms` — larger layout travel
- `--duration-slow`: `400ms` — sheets and full-surface moves
- `--duration-very-slow`: `500ms` — scroll reveals

### Curves
- `--ease-smooth-out: cubic-bezier(0.22, 1, 0.36, 1)` — default curve (`--motion-ease`)
- `--ease-bounce: cubic-bezier(0.34, 1.36, 0.64, 1)` — playful confirms only

### Semantic tokens (prefer these in components)
- Hover: `--motion-hover-in` (`120ms`) / `--motion-hover-out` (`200ms`)
- Press: `--motion-press` (`80ms`), `--motion-press-scale` (`0.97`), `--motion-press-scale-icon` (`0.95`)
- Overlays: `--motion-overlay-enter` (`250ms`) / `--motion-overlay-exit` (`150ms`)
- Tooltips: `--motion-hint-enter` (`150ms`) / `--motion-hint-exit` (`50ms`)
- Swaps & list collapse: `--motion-swap` (`150ms`), `--motion-list-collapse` (`200ms`)
- Feedback & ambient: `--motion-feedback-delay` (`300ms`), `--motion-feedback-min` (`500ms`), `--motion-ambient-*` (`1.6s–30s`)

## Core Rules

1. **Exits faster than entrances:** Overlays open in `250ms` and close in `150ms`.
2. **Hover is color-only and touch-gated:** Restrict hover style changes to color inside `@media (hover: hover)` (transition may live on the base rule).
3. **Press scale floor:** Keep press feedback between `0.95` and `0.97` — never lower.
4. **Instant focus rings:** Never transition focus or selection rings.
5. **No `transition: all`:** Always list explicit properties (e.g., `transition-property: color, background-color, transform`).
6. **No `height` animations & opacity-only reduced motion:** Avoid animating layout `height`. Under reduced motion, fall back to opacity-only or instant transitions rather than spatial travel/scale.
7. **Dual reduced-motion handling:** Both paths must stay intact:
   - In-app preference: `html[data-dashboard-motion="reduced"]` (neutralizes animations, transitions, scroll-behavior, and scale in `app/globals.css` and `styles/view-transitions.css`).
   - OS preference: `@media (prefers-reduced-motion: reduce)` (collapses spatial tokens and disables view transitions outside dashboard overrides).
8. **Base UI overlay motion:** Declare popup motion once in `app/globals.css` on `[data-slot="dropdown-menu-content"]` / `[data-slot="popover-content"]`; components own state classes and transform origin.
9. **RTL-aware view transitions:** In `styles/view-transitions.css`, multiply horizontal motion by `--pt-sign` (`1` in LTR, `-1` in `html[dir="rtl"]` or `data-page-transition-dir="back"`, `1` when both apply) and use logical CSS properties elsewhere.

## Verification & Known `motion:scan` Exceptions

Run from `Dashboard/`:
```bash
npm run motion:scan
```

Three findings are intentional and should not be "fixed" without design review:
- `app/globals.css` — **Gauge tooltip exit:** unmounts with hover (exit needs a keep-alive portal); intent delay stays `0ms` so pointer-tracking readings do not lag.
- `components/ui/dropdown-menu.tsx:84` — **Menu row hover:** this is a row, not a popup; its hover color transition lives on the row itself.
- `app/reui-nova.css` — **Tooltip provider delay:** intent delay is configured in React via `TooltipProvider delay={80}` (`components/ui/tooltip.tsx`), not CSS.

## Review Checklist

- [ ] Durations and curves use semantic tokens (no literal `ms` or off-scale Tailwind `duration-*`).
- [ ] Entrances/exits are asymmetric (`250ms` enter / `150ms` exit for overlays).
- [ ] Hover rules only change color and sit inside `@media (hover: hover)`.
- [ ] Press scales stay within `0.95–0.97` and focus rings appear instantly.
- [ ] No `transition: all` and no animated `height` properties.
- [ ] Works cleanly with `html[data-dashboard-motion="reduced"]` and `prefers-reduced-motion: reduce` (opacity-only or disabled).
- [ ] Directional transitions mirror properly in Persian RTL (`--pt-sign` / logical properties).
- [ ] `npm run motion:scan` introduces no new findings beyond the 3 exceptions above.
