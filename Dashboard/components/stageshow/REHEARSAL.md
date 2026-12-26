# Rehearsal: Home-Control Dashboard Stageshow Suite

Upstream skill: `benjitaylor/skills` (`stageshow@299140fafd08df55a9c234e610c3f64af3f45531`), applied with the project overrides in `agents/skills/stageshow/SKILL.md` (Tailwind CSS v4, Persian RTL, Dana typography, canonical HugeIcons, semantic theme tokens, `animationsEnabled` / `useDashboardReducedMotion`, and zero Playwright filming per `AGENTS.md`).

## Gold references & what changed

| Component             | Gold examples                                                 | What we kept & adapted                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `WelcomeStageshow`    | `static-card`, `choreography`, `subscriptions`, `payout-flow` | Steady pinned bottom-bleed dashboard window across all 3 scenes with `200ms` + `8px` interior body crossfade (`motion.md`, Recipes). Eliminated duplicate green status dots ("Say it once"), replaced jumping numbers with rolling tabular `StageCount`, replaced icon hard-swaps with morphing `StageCheck`, replaced static lines with progressive SVG `StageConnector`, and filled the `Modules` and `Automation` panes cleanly to the bottom bleed. |
| `AndroidAppStageshow` | `phone-touch`, `device-pair`, `static-card`                   | Pinned bottom-bleed Android frame offset to the right (`right-3.5 sm:right-7`) so the straddling `تأیید فرمان · ESP32 · GPIO 16` satellite sits strictly over the left bezel/margin on both desktop and 390px compact viewports without hiding focal cards. Added press-before-result causality, rolling `StageCount` PWM percentage, morphing `StageCheck`, canonical HugeIcons, and `>= 11px` phone typography.                                       |
| `WorkflowStageshow`   | `payout-flow`, `annotations` (collection graph)               | Presentation-only automation circuit preview for `WorkflowEmptyState`: two inputs (`سنسور دما` rolling `24°C → 28°C` + `بازه عصر 18:00`) feed converging progressive SVG routes into a central `AND` junction; the shared output route delivers only after both inputs arrive, triggering `فن تهویه` (`StageCheck`, `StageRollText`, `StageSwitch`) with quiet bottom-bleed filler.                                                                     |

## Beats & timing

- `WelcomeStageshow`:
  - `lighting` (`6.9s` cycle, poster beat `5`): `0` calm (`1100ms`) → `1` pointer approach (`640ms`) → `2` tactile switch press (`260ms`) → `3` switch ON & glide to dimmer (`820ms`) → `4` dimmer scrub `35% → 78%` (`960ms`) → `5` ACK tick & calm hold (`2300ms`) → `6` unwind (`820ms`).
  - `modules` (`6.5s` cycle, poster beat `4`): `0` calm (`1050ms`) → `1` `MQTT` route draw & pending arc (`760ms`) → `2` `ACK` dashed return & `0 → 42ms` roll (`860ms`) → `3` staggered pin rows settle (`760ms`) → `4` hold (`2300ms`) → `5` unwind (`780ms`).
  - `automation` (`6.4s` cycle, poster beat `4`): `0` calm (`1050ms`) → `1` clock minute roll `19:29 → 19:30` (`720ms`) → `2` vertical connector draw & pending check (`760ms`) → `3` tick draw & switch ON (`820ms`) → `4` hold (`2300ms`) → `5` unwind (`780ms`).
- `AndroidAppStageshow` (`7.0s` cycle, poster beat `5`): `0` calm (`1100ms`) → `1` approach (`640ms`) → `2` tactile press (`260ms`) → `3` switch ON & glide (`780ms`) → `4` dimmer scrub `35% → 80%` (`960ms`) → `5` straddling ESP32 ACK hold (`2400ms`) → `6` unwind (`820ms`).
- `WorkflowStageshow` (`6.45s` cycle, poster beat `4`): `0` calm (`1050ms`) → `1` temperature roll `24°C → 28°C` (`760ms`) → `2` dual incoming routes converge on `AND` (`760ms`) → `3` output delivery & fan ON (`820ms`) → `4` hold (`2300ms`) → `5` unwind (`780ms`).

## Checks completed

- **Motion curves & reduced motion:** Added `--ease-stage-travel` (`cubic-bezier(0.45, 0, 0.1, 1)`), `--ease-stage-arrive` (`cubic-bezier(0.25, 0.8, 0.25, 1)`), and GPU-composited `@keyframes` (`stage-check-spin`, `stage-roll-in`, `stage-roll-out`, `stage-body-in`) in `app/globals.css`. Every stage pauses off-screen via `IntersectionObserver`, pauses on hidden tabs via `visibilitychange`, and settles instantaneously on its calm `posterBeat` when `animationsEnabled === false`.
- **Restraint & craft:** Zero `h1–h6` elements inside faux stages, zero ad-hoc `lucide-react` icons (unified onto canonical HugeIcons with `animateOnHover={false}`), zero decorative status dots, zero idle `will-change` layers, and strict preservation of all real ESP32 / MQTT / workflow operational code.
- **CSS namespace check:** Verified with `node agents/skills/stageshow/scripts/class-clash.mjs` (no new component stylesheets introduced; zero class-namespace clashes added).
- **Static verification:** Verified with Biome lint/format, TypeScript `tsc --noEmit`, unit tests, and production Next.js build.

## Not checked

- Headless browser frame-by-frame filming (`scripts/film.mjs` / Playwright) was intentionally **not** run because `AGENTS.md` and `agents/skills/stageshow/SKILL.md` strictly prohibit Playwright in this repository.
