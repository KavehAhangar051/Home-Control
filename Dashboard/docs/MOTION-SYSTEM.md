# Motion system

The dashboard runs on one motion scale, adapted from the transitions.dev design
system. Every animation in the app should be expressible with the tokens below;
a literal millisecond value is a bug unless it is listed under "Deliberate
exceptions".

Tokens live in `app/globals.css` under "Motion system (transitions.dev)". The
JavaScript palette in `lib/ease.ts` mirrors the same beats, so CSS and
`motion`-driven components move together.

## Primitives

| Token | Value | Use for |
| --- | --- | --- |
| `--duration-micro` | 80ms | press feedback, stagger steps |
| `--duration-quick` | 150ms | exits, tooltips, small state swaps |
| `--duration-fast` | 250ms | overlays opening, sliding indicators |
| `--duration-medium` | 350ms | larger layout travel |
| `--duration-slow` | 400ms | sheets and full-surface moves |
| `--duration-very-slow` | 500ms | scroll reveals |
| `--ease-smooth-out` | `cubic-bezier(0.22, 1, 0.36, 1)` | the default curve |
| `--ease-bounce` | `cubic-bezier(0.34, 1.36, 0.64, 1)` | playful confirms only |
| `--scale-large` … `--scale-tiny` | 0.96 / 0.97 / 0.98 / 0.99 | pre-scale by surface size |
| `--distance-*`, `--blur-*` | 4/6/8/12/30px, 2/3/8px | travel and blur |

## Semantics

Use these, not the primitives, in components:

| Token | Value | Meaning |
| --- | --- | --- |
| `--motion-ease` | `--ease-smooth-out` | the app's motion curve |
| `--motion-hover-in` | 120ms | hover colour arriving |
| `--motion-hover-out` | 200ms | hover colour leaving (slower than in) |
| `--motion-press` | 80ms | press scale |
| `--motion-press-scale` | 0.97 | buttons and rows |
| `--motion-press-scale-icon` | 0.95 | icon-only controls |
| `--motion-overlay-enter` | 250ms | menus, popovers, dialogs opening |
| `--motion-overlay-exit` | 150ms | the same overlays closing |
| `--motion-hint-enter` / `-exit` | 150ms / 50ms | tooltips |
| `--motion-swap` | 150ms | text and icon swaps |
| `--motion-list-collapse` | 200ms | rows leaving a list |
| `--motion-feedback-delay` / `-min` | 300ms / 500ms | loading and success feedback windows |
| `--motion-ambient-*` | 1.6s–30s | decorative loops (marquee, drift, ping) |

## Rules

- Exits are faster than entrances: overlays open in 250ms and leave in 150ms.
- Hover styles only move colour, and only inside `@media (hover: hover)`; the
  transition itself may live on the base rule.
- Press feedback is a scale between 0.95 and 0.97 — never lower.
- Focus rings appear instantly and are never transitioned.
- `transition: all` is banned; list the properties.
- Reduced motion is handled twice and both paths matter: the CSS tokens above
  collapse to `1` / `0px` under `prefers-reduced-motion: reduce`, and the
  `html[data-dashboard-motion="reduced"]` block in `globals.css` neutralises
  animation, transition, scroll-behavior and scale for the in-app preference.
- Overlay motion for Base UI popups is declared once, in `globals.css`, keyed on
  `[data-slot="dropdown-menu-content"]` / `[data-slot="popover-content"]`; the
  components only own their starting/ending state classes and transform origin.

## Checking

```bash
cd Dashboard
npm run motion:scan
```

The scan reports a motion score, the recognised components, and findings by
rule. The score went from **16/100** (grade `static`) to **83/100** (grade
`decent`) with this pass, and the three findings that remain are known:

- `app/globals.css` — the gauge tooltip has an entrance but no exit animation:
  it unmounts with the hover, so an exit would need a keep-alive portal. Its
  intent delay stays at zero on purpose, because an 80ms delay makes a
  pointer-tracking chart reading lag the cursor.
- `components/ui/dropdown-menu.tsx:84` — a menu *row*, not a popup. Its hover
  colour transition is on the row itself.
- `app/reui-nova.css` — the tooltip intent delay lives on the provider
  (`TooltipProvider delay={80}` in `components/ui/tooltip.tsx`), not in CSS.

## Audit pass

The `transitions ds audit` categories, applied to the whole dashboard:

- **Off-token durations.** Every Tailwind `duration-*` in `app`, `components` and
  `features` now sits on the scale: `75/100/110/125 → 120`, `140/160 → 150`,
  `180/190/220 → 200`, `240/260/300 → 250`. Two stage choreographies keep their
  own length but are named (`--stage-travel: 600ms`, `--stage-settle: 520ms`)
  next to the existing `--ease-stage-*` curves, so they read as intentional
  rather than as stragglers. `components/dissolve/toggle.core.ts` moved from
  220ms to 200ms for the same reason.
- **One curve.** `--ease-out`, `EASE_OUT` / `CSS_EASE_OUT` and the vestigial
  `cubic-bezier(0.23, 1, 0.32, 1)` literals (view transitions, the dissolve
  toggle, the tabs icon entrance) all resolve to the same
  `cubic-bezier(0.22, 1, 0.36, 1)`. `lib/ease.ts` page/slow durations now match
  `--duration-medium` / `--duration-slow`, and the modal morph uses
  `--motion-overlay-enter` / `-exit` (250 / 150ms) instead of 320 / 220ms.
- **Forbidden motion.** Press scales below the 0.95 floor (19 sites at 0.92–0.94
  in the spatial chrome bar, canvas group node, analog bodies, icon pickers and
  expandable tabs) are now 0.95. Focus and selection rings are no longer in any
  transition list (`range-slider-inline`, the workflow canvas chips), and menu
  rows dropped their background transition so arrow-key highlighting is instant
  while the press scale still eases.
- **Hover on touch.** The editorial `.ed-*` hover rules moved into
  `@media (hover: hover) and (pointer: fine)`; the rest of the app already uses
  the `hover:` / `can-hover:` variants, which are gated.
- **Missing states.** The checkbox indicator is `keepMounted`, so unchecking
  animates too — Base UI unmounted it before, which made the old transition
  inert. The mark waits 40ms behind the box fill, per the checkbox recipe.
- **Reduced motion.** Already central: `MotionProvider` feeds
  `MotionConfig reducedMotion` from the dashboard preference and the CSS token
  layer collapses spatial values, so no component needs its own guard.

Still open, and why:

- 52 `recipe-available` findings are components that already have motion but not
  the exact recipe (a `Tabs` pill that does not slide, a bespoke grain toggle
  instead of the switch recipe, the dissolve sliders). Applying them changes how
  the component looks and moves, so they stay proposals rather than fixes.
- Decorative icon animations (`components/**/icons`, hugeicon hover loops) use
  0.6–1.8s; they are ambient, not UI state, and are disabled by `animateOnHover`
  when the dashboard preference is off.
- Three Pro recipes (date picker, sidebar collapse, stepper) need the Pro skill.

## Deliberate exceptions

- `input:-webkit-autofill` keeps an opaque inset `box-shadow` to paint over
  Chrome's yellow fill; the transition there is colour-only and invisible.
- Ambient/decorative loops (marquee, drift, accent cycle, pulse, ping) use
  `--motion-ambient-*` and are stopped by the reduced-motion blocks.
- `agents/skills/**` and `docs/**` contain standalone HTML demos and templates;
  they use the token names with local fallbacks because they do not always load
  the app stylesheet.
