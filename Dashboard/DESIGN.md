# DESIGN.md — UI, Motion & Visual System Guide

Compact design guide for **Home-Control-Dashboard** (complements `AGENTS.md` without repeating global repo/git rules). Product truth lives in `PRODUCT.md`; motion tokens in `docs/MOTION-SYSTEM.md`.

## 1. Production UI system

- The production dashboard is dark-first and token-based. CSS source of truth: `app/globals.css` and `app/reui-nova.css`; use semantic variables (`--background`, `--card`, `--foreground`, `--muted-foreground`, `--border`, `--accent3`, `--accent4`) instead of introducing isolated color literals.
- The baseline graphite palette is `#141415` canvas, `#19191b` card, `#ededed` primary text, `#96969d` muted text, `#27272a` border; status colors use semantic success/warning/info/destructive tokens. Runtime themes may override these values.
- Keep layouts scannable across desktop and Capacitor/mobile. Preserve safe areas, touch targets, keyboard access, focus visibility, and responsive layouts.
- Root document direction and Persian font are set in `app/layout.tsx`. Use logical CSS properties and localization/text helpers (`lib/i18n.tsx`, `lib/persianText.ts`) rather than hard-coded left/right assumptions.
- Keep UI (`components/`) separate from domain state, protocol parsing, and physical-action decisions (`features/`).
- Match workspace widths and density across sections; avoid narrow centered containers that leave large empty side gutters on desktop.
- Keep dashboard copy minimal and Persian-first: no filler helper paragraphs, library names, or explanatory banners. Default secondary tables and config panels to collapsed.
- When the user specifies an external UI registry (e.g. EvilCharts, Gauge UI), install and compose its real components directly and verify primitive contracts (angle origins, relative ratios) in source before use.
- Drive analytics visualizations strictly from live theme tokens (`--accent3`, `--accent4`, semantic status tokens) rather than hardcoded external hex palettes.

### Type and target scale

- One family: Dana (`app/layout.tsx`), weights 400–700 self-hosted with
  `display: swap` and metric overrides. 800 and 900 are not registered: nothing
  in the interface asks for them, and every registered face is a preload on
  every page load.
- Roles map to named steps, not arbitrary values. Display: `heading-page`,
  `heading-hero`; section: `heading-panel`, `heading-item` (all balanced).
  Reading: `text-sm` body, `text-xs` dense text; `text-ui` (13px) is the step
  between them for control text and secondary copy. Dense metadata:
  `text-micro` (11px); tags inside chips and on-canvas badges: `text-nano`
  (10px). Every custom step inherits its caller's line-height, so an existing
  `leading-*` always wins. Never introduce a new `text-[Npx]` value — pick the
  nearest role or add a token to `@theme` in `app/globals.css`.
- 10px is the floor for any glyph a user must read, including Persian script
  inside chips; 9px/9.5px values were retired for that reason.
- Numeric UI (live values, ADC ranges, timings, IDs) uses `tabular-nums`;
  `font-mono` is for identifiers, code and measurement only.
- Numbers print Latin digits everywhere. Any Persian-locale formatting goes
  through `lib/localeFormat.ts`, which pins `fa-IR` with
  `numberingSystem: "latn"`: dates stay on the Persian calendar and copy stays
  Persian, numerals stay Latin. A bare `new Intl.NumberFormat("fa-IR")` prints
  ۱٬۲۳۴٫۸ and is a bug.
- Prose keeps a 46–54ch measure on the editorial surface and wraps with
  `text-wrap: pretty`; headings balance their own wrap.
- Raised controls share one edge highlight: `--edge-highlight-soft`,
  `--edge-highlight` and `--edge-highlight-strong` (6%/9%/15% white) are the
  only three values, so a button, a dock item and a card edge read the same.
  Never hand-roll an inset white shadow again.
- Elevation is a ladder, not a number picked per component: `z-0`–`z-50`
  inside a surface (sticky headers 1–2, resize handles 35), `z-100` for chrome
  that floats over the page (confirm bar, settings menus), `z-120` for popovers
  and dialogs opened from a control, `z-130` for sheets, `z-150` for tooltips,
  `z-179`/`z-180` for a modal backdrop and its panel, `z-185` for a modal over
  a modal, `z-250` for the skip link and `z-9999` for the custom cursor. Write
  the bare number (`z-150`, never `z-[150]`); a new step is a change to this
  ladder, not a new literal.
- Colour has two border jobs. `--border-color` is the hairline between
  surfaces (cards, dividers, panels) and stays quiet. `--input` is the resting
  boundary of a control (field, select, textarea, checkbox, segmented option)
  and must clear 3:1 against its surface — small text plus a field with no
  visible edge is the classic "where do I type" failure.
- Radii come from the scale (`rounded-sm|md|lg|xl` are pinned to `--radius`,
  `rounded-2xl`/`3xl` are the 16px/24px steps). A literal such as
  `rounded-[18px]` stays only where the scale has no step for it — a nested
  card inside a card, a tick on a canvas corner, a 1–2px hairline on a dot.
  If a literal happens to equal a scale step, use the step.
- Direction is logical by default: `ms`/`me`/`ps`/`pe`/`start`/`end`/`text-start`
  rather than `ml`/`mr`/`pl`/`pr`/`left`/`right`/`text-left`, so a surface that
  is mirrored still reads. Two sanctioned exceptions: a field whose content is
  Latin — hex, thresholds, addresses — declares `dir="ltr"` and may then align
  with `text-left`, and canvas corner ticks stay physical because a top-left
  handle is a top-left handle in every direction.
- One icon pack at a time, and Phosphor is the default (`DEFAULT_DASHBOARD_ICON_STYLE`).
  Every dashboard icon is created through
  `createHugeIcon` and routed to the pack the user picked in preferences, so a
  screen never mixes two drawing styles. Adding an icon means adding its glyph
  to _every_ pack: `npm run icons:check` fails the build otherwise, and it also
  rejects direct `lucide-react` / `@tabler/icons-react` /
  `@phosphor-icons/react` imports outside the registries.
- Touch targets are 44px minimum on coarse pointers. Font sizes stay compact on
  desktop, so the lift is done with the `pointer-coarse:` variant (`min-h-11`
  and `size-11` in `components/ui/button-variants.ts`, `min-h-11` on tab
  strips); never raise desktop density to fix a mobile target.

## 2. Motion and accessibility

- When dashboard **UI animations** are enabled, preserve transitions and motion polish; do not remove motion solely for performance. Honor reduced-motion preferences and the dashboard motion setting.
- Reuse `components/motion/`, `components/animate-ui/`, and `lib/motion/`; avoid introducing competing animation systems.
- Verify keyboard, contrast, focus, touch, reduced-motion, and RTL behavior for affected surfaces.

## 3. Verification and native updates

- Run relevant lint, typecheck, format, and tests; report exact results and skipped checks. See `docs/TESTING.md`.
- Android update compatibility requires the single persistent release keystore. Before releasing APKs/AABs, verify its certificate against `docs/android-release-certificate.sha256`; never commit signing material.

## 4. Editorial / Minimalist Theme

Implements `agents/skills/minimalist-skill` — _Premium Utilitarian Minimalism & Editorial UI_. It is a self-contained, **scoped** design system that layers on top of the production dark dashboard without altering it (all tokens and classes live under `.editorial`).

- **Source of truth:** `agents/skills/minimalist-skill/SKILL.md`.
- **Live demo:** the `/editorial` route (`app/editorial/page.tsx`).
- **Primitives:** `components/editorial/` — `icons.tsx` (inline Phosphor-style SVG set), `ScrollReveal.tsx` (IntersectionObserver scroll-entry), `ui.tsx` (`EditorialCard`, `EditorialBadge`, `EditorialButton`, `FauxWindow`, `Kbd`, `Accordion`).
- **Tokens & classes:** appended to `app/globals.css` under the `.editorial` scope.

### Hard rules enforced by the protocol

- Warm monochrome canvas (`#FBFBFA` / `#FFFFFF`), off-black ink (`#111111` / `#2F3437`), muted gray secondary (`#787774`). No pure `#000`.
- Muted, desaturated pastels reserved for _semantic_ accents only: pale red/blue/green/yellow (see `--ed-*-bg` / `--ed-*-fg`).
- Typography: editorial serif display (`Newsreader` / `Instrument Serif` / `Playfair Display`, falling back to `Georgia`), geometric sans body, monospace for meta/keys. Tight tracking on headings, `line-height: 1.6` on body.
- Flat 1px `#EAEAEA` borders, crisp radii (8–12px), generous padding. No `rounded-full` on large surfaces; no heavy shadows (hover shadow is a single ultra-diffuse `0 2px 8px rgba(0,0,0,0.04)`).
- No emojis, no generic placeholders ("John Doe", "Lorem Ipsum"), no AI clichés ("Elevate", "Seamless", "Unleash", "Next-Gen", "Game-changer", "Delve"). Icons are clean SVG primitives, not icon-font defaults.
- Motion is near-invisible: 12px rise + fade over 600ms `cubic-bezier(0.16,1,0.3,1)` via `IntersectionObserver`, staggered at 80ms steps; one fixed ambient radial blob at `opacity ≤ 0.04`. Fully disabled under `prefers-reduced-motion`.

### Adding an editorial surface

Wrap any subtree in `<main className="editorial ed-root" dir="ltr">` and use the primitives above. Keep the production dark UI untouched unless explicitly re-theming a view.
