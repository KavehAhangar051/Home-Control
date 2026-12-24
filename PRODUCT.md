# PRODUCT.md — Home-Control Dashboard

Client application for running a home full of ESP-based devices: boards, sensors,
relays, lighting and macro automation. Persian RTL first, offline first, shipped as
a web PWA and as Capacitor builds for Android and iOS.

Source of truth for how the interface should look and move: [`DESIGN.md`](DESIGN.md).
Engineering conventions: [`AGENTS.md`](AGENTS.md).

## Users

| Persona | Who | What they need |
| --- | --- | --- |
| **Owner-operator** (primary) | The person who built or maintains the boards. Lives in the dashboard for hours, wires pins, writes conditions, flashes lights. | Dense, precise controls; exact numbers; nothing that needs a second look; keyboard and pointer speed. |
| **Household member** (secondary) | Family using the same app on a phone to switch things on and off. | One obvious action per screen, 44px targets, Persian labels in everyday words, no technical vocabulary. |
| **Installer / reviewer** | Someone reading a device's state or a shared config to debug or hand over. | Readable status, copyable identifiers, empty and error states that explain the next step. |

## Jobs

1. See the current state of every board, pin and sensor at a glance, and trust it.
2. Switch an output, or run a macro, with one deliberate action.
3. Compose automation conditions and workflows without breaking the hardware.
4. Set up a new module, transport or account once, and never again.
5. Tune the app itself: theme, typography, motion, voice.

## Modes

- **Operate** is the default and covers almost the whole product: the canvas,
  segment cards, condition studio, settings.
- **Read** covers setup and protocol documentation inside the app.
- **Persuade** exists only on `/download`, the single install page.
- **Experience** exists only on `/editorial`, a scoped design demo that must not
  leak into the production dashboard.

## Brand commitments

- **Dark-first graphite**, token-based: canvas `#141415`, card `#19191b`, primary
  `#ededed`, muted `#96969d`, border `#27272a`. No isolated colour literals.
- **Persian first, RTL by construction.** Logical properties only; Latin digits;
  no untranslated English filler and no explanatory banners.
- **Numbers are measurements.** Live values, ADC ranges, timing and IDs render in
  tabular numerals; monospace is reserved for code, identifiers and measurement.
- **Calm motion.** One curve (`cubic-bezier(0.22, 1, 0.36, 1)`), semantic
  `--motion-*` tokens, exits faster than entrances, reduced motion honoured from
  the dashboard preference and the OS preference. See
  [`docs/MOTION-SYSTEM.md`](docs/MOTION-SYSTEM.md).
- **Touch and keyboard are both first-class.** 44px minimum target on coarse
  pointers, visible focus ring on every control, no hover-only affordance.

## Constraints

- The client owns state: IndexedDB/local vault, LAN WebSocket, BLE, MQTT. No
  backend may be required for daily use, and the app must stay usable offline.
- Runs inside an Android WebView and on low-power phones: animation and canvas
  work are budgeted by the performance tier.
- Physical actions are irreversible; confirmation belongs on the destructive
  hardware paths, not on every click.
- The production dashboard is the product. `/editorial` and the agent-skill
  templates are separate worlds and never set the production style.
