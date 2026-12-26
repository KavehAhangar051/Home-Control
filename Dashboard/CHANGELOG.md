## Dashboard 1.70.0 — Predict voice commands while the user is still speaking

- Match every new streaming partial against the normal command surface using a recording-only sink, so prediction never dispatches and only warms an already-connected MQTT transport.
- Play the "accepted" haptic/tone right after the safety gate instead of waiting for the device round-trip.
- Turn the follow-up-window contract test into a structural `armFollowUpWindow(...)` check plus contracts for repeat wake, the second endpoint tier and prediction/prewarm.

## Native 1.18.7 — End commands on a stable partial and buzz on a repeat wake

- Lower the command endpoints to 400 ms of audio silence and 250 ms of partial quiet, and treat dimming, dialling and sequencing verbs as complete actions.
- Add a second endpoint tier (`COMMAND_UTTERANCE_ENDPOINT_MS = 900`) that finishes any stable two-word utterance even without a known action token.
- Detect a repeated wake phrase inside the follow-up window on partials, emit the wake event (haptic) immediately and re-arm the command window instead of decoding it as a command.

## Dashboard 1.69.8 — Align the OTA runtime with Capacitor 9

- Adopt Capgo Updater v9's unified `updaterEvent` listener for download progress.
- Align the shipped OTA surface with the Capacitor 9 native runtime and its supported plugin versions.

## Native 1.18.6 — Fix native voice gate and route edge cases

- Run the adaptive Silero VAD probe on the configured chunk boundary instead of one chunk late.
- Reassemble split/merged Persian wake-word tokens before applying contextual colloquial folding.
- Reject malformed trailing action separators in background command routes.
- Make generated route-value tests independent of Android's mocked JSON implementation and ensure Always-on follow-up fixtures cross the adaptive energy gate.

## Native 1.18.5 — Handle malformed background command route values safely

- Replace checked `JSONArray.getString()` reads with bounds-checked, type-safe `JSArray.opt()` extraction in the generated TinyASR simulation plugin.
- Ignore malformed non-string route entries without throwing or failing Android compilation; add Java and generator regression tests.

## Native 1.18.4 — Preserve the Capacitor 9 MainActivity lifecycle

- Align Capacitor Core, Android and CLI on 9.2.1; upgrade App, Bluetooth LE and Capgo Updater to compatible 9.x releases.
- Keep Push Notifications on its compatible 9.x release and retain the Capgo v9 `updaterEvent` listener.
- Require Node.js 24 and Android SDK / Build Tools 37 in native Android validation and release builds.
- Install Android SDK Command-line Tools 22.0 before requesting API 37 to avoid stale runner package indexes.
- Install API 37 using Google's exact package ID `platforms;android-37.0` and verify the `android-37.0` SDK directory.
- Add regression coverage for package, Bun lockfile and native preparation compatibility.
- Keep generated TinyASR Java metadata and the Rust crate pinned to the same upstream commit.

- Inject asynchronous WebView startup into the existing Capacitor `onCreate` instead of rejecting the Capacitor 9 template.
- Preserve `EdgeToEdge.enable`, existing lifecycle code, and `onStart` overrides; add regression tests for lifecycle order and idempotence.

## Dashboard 1.69.7 — Upgrade Three.js without splitting its type graph

- Upgrade Three.js and its TypeScript declarations together to r188; no dependency downgrade.
- Upgrade Ultra Text to 1.7.0, whose official compatibility matrix includes Three.js r188.
- Isolate Ultra Text's r187-emitted declaration boundary with narrow casts while keeping the dashboard scene and renderer typed against r188.
- Update the Bun lockfile with registry-published integrity hashes, including the matching Rapier type dependency, and strengthen the compatibility regression test.

## Dashboard 1.69.6 — Align Three.js with Ultra Text

- Keep `three` and `@types/three` on the r187 line required by `ultra-text@1.6.0`. The r188/r187 split created incompatible WebGPU renderer and DOM text type graphs during the Android web-asset build.
- Consolidate the standalone Bun lockfile on the single compatible Three.js version and add a regression guard for the runtime, type declarations, and Ultra Text peer range.
- Keep the Native track unchanged and align its Android versionCode with the latest published Native release (79267), as required by the release-history validator.

## Dashboard 1.69.5 — the guard suite is green again

- Restore Hugeicons as a real choice. `resolveDashboardIconStyle` had stopped accepting the `hugeicons` value after the 1.68.0 migration, so selecting Hugeicons was silently rewritten to Phosphor and the pack could not be used at all — the migration in `usePreferencesStore` only ever meant to convert values persisted _before_ schema 18. The resolver accepts all six packs again, and `dashboard-lucide-icons.test.mjs` is green.
- Put the wire guards on wire v2. Twelve assertions across six test files still described the v1 frames: `0x02` add_segment carrying a type string, `0x03` delete with a trailing pin byte, `0x0C`/`0x0D` ADC frames, the `[0x04][0x01]` presence pair, and JSON `batch_state` / `set_state` envelopes on the Local WebSocket. The encoders and `WireV2Dispatcher.cpp` both speak v2, so the tests now assert the layouts documented in `protocol.generated.ts`: `0x89` SEG_UPSERT with a 2-bit type enum, `0x8A` SEG_DEL by pin or `0xFF`+length id fallback, `0x88`/`0x87` ADC config and read, single-byte `0x84`/`0x85` sync and presence, `0x83` batch with the timer bit in the header, and `0x81` for a timed pin set.
- Assert the token instead of a copy of it: the page-transition guard compares against `CSS_EASE_OUT` from `lib/ease.ts`, the accent-4 cycle reads `var(--motion-ambient-cycle, 30s)`, the JUnit method name matches what the compute-profile generator actually emits, and the analog display expects Latin digits because that is what `lib/localeFormat.ts` prints.
- Route six cross-feature imports through public entries: five shims (`features/iot/public/{useIoTStore,useSegmentIconPack,AutomationActionBuilder,storeTypes}`, `features/auth/public/useBackgroundNotifications`) replace direct imports into another feature's internals, so the boundary lock passes without widening it.
- Replace the constructor-return stub in the voice-battery test with a function stub (`new` hands back the same object), which clears the last biome error in the tree.

The full suite now reports 683 pass, 0 fail — it was 663 pass / 20 fail on the base commit, and every failure was reproduced there first.

## Dashboard 1.69.4 — the heading guard goes green again

- Put five drawer and canvas headings back on a role. Easy Setup's empty canvas and the four bus sections sized their headings with `text-sm font-bold text-text-primary` instead of a step, so `tests/heading-hierarchy.test.mjs` failed on them: they now take `heading-group`, the 13–15px/600 tier the scale reserves for a compact cluster header, which is exactly what a drawer section title is.
- Record the ladder the font registry actually ships. `tests/dashboard-fonts.test.mjs` still expected Pinar's Latin companion to carry 800 and 900 after 1.69.2 unregistered them, so its expectation now reads 300–700 and states the reason: the interface addresses 400–700, and 300 is the family's light end.

## Dashboard 1.69.3 — Radii back on the scale, direction written down

- Move the eleven `rounded-[Npx]` literals that were already exact scale steps onto the steps: `rounded-[6px]` → `rounded-md`, `rounded-[16px]` → `rounded-2xl`, `rounded-[24px]` → `rounded-3xl` (verified against the compiled theme: `--radius-md` is `calc(var(--radius) - 2px)` = 6px, `--radius-2xl` is 1rem, `--radius-3xl` is 1.5rem, so nothing moves by a pixel). The bespoke values stay because the scale cannot express them: the 18px card radius, the 10px canvas ticks, the 3px store thumb, the 1–2px hairlines on chips and dots.
- Make the last physical-direction utility logical: the bus quick-action label's `ml-1` becomes `me-1`, which is the same 4px in the current RTL layout and the same 4px in an LTR one.
- Write the two rules down in `DESIGN.md`: radii come from the scale unless a control needs a concentric value, and direction is logical except for LTR numeric fields (`dir="ltr"` + `text-left`) and canvas corner ticks, which stay physical by definition.

## Dashboard 1.69.2 — Stop shipping weights nothing asks for, one z-index syntax

- Unregister Dana 800 and 900. Nothing in the interface — not a `font-extrabold`, not a `font-black`, not a `font-weight` rule — ever asked for them, but `next/font/local` emits a preload for every registered face, so every page load carried 53 KB of woff2 that could not be used. The ladder is now 400–700, which is the range the type roles actually address. The same two dead weights left the Pinar Latin companion set, where they were 86 KB the picker never needed.
- Write z-index as a bare number everywhere: 22 `z-[150]`-style arbitrary values in 17 files became `z-150` and friends. Same cascade, one spelling, and the ladder is now recorded in `DESIGN.md` — `z-0`–`z-50` inside a surface, `z-100` floating chrome, `z-120` popovers, `z-130` sheets, `z-150` tooltips, `z-179`/`z-180` modal backdrop and panel, `z-185` modal over modal, `z-250` skip link, `z-9999` custom cursor.

## Dashboard 1.69.1 — Polish pass: hidden states, one edge highlight, semantic colours

- Fix the icon-style preview in settings: the tile was `bg-white` while its glyph is `text-accent3` (`#ededed` in the dark theme), so every pack preview was a near-white icon on white. The tile now takes `bg-card-bg-solid`, which is white in the light theme and `#19191b` in the dark one.
- Give `Input` the disabled state its sibling already had: disabled fields now dim to 50% with `cursor-not-allowed`, and the hover border stops firing while disabled. `Textarea` always had this, so a disabled text field and a disabled text area looked like different kinds of control.
- Collapse the hand-rolled edge highlights: 26 inset white shadows drifting between 5% and 15% alpha in ten different spellings became three tokens (`--edge-highlight-soft`, `--edge-highlight`, `--edge-highlight-strong`). The largest alpha change at any site is 0.01.
- Remove the last of the Tailwind palette from components: six `amber-400`/`emerald-500` usages in Easy Setup and the stage mocks now read `--warning` and `--success`, so the warning chips follow the theme instead of assuming one.
- Put four off-scale spacing values back on the scale (`p-[2px]` → `p-0.5`, `p-[3px]` → `p-0.75`, `bottom-[8px]`/`left-[8px]` → `bottom-2`/`left-2` with `sm:bottom-1.5`), and document the edge-highlight rule in `DESIGN.md`.
- Repoint the utilities that were resolving to nothing. Five `danger` classes — the validation-error banner in `CompositeDevicesWorkspace` and the reset button in the segment shape toolbar — named a colour family the theme never defined, so the error painted no border, no tint and no colour; they now read `destructive`. `hover:bg-card-hover` on a board-workflow rule row becomes `hover:bg-card-hover-bg`, and two `cursor-inherit` slider overlays become `cursor-[inherit]`. A Tailwind pass over every class string in `app/`, `components/` and `features/` now resolves everything except the intended custom classes (`ed-*`, `dd-*`, `hc-toast-*`, `style-nova`, `custom-scrollbar`).

## Dashboard 1.69.0 — Readable controls, one numeral system, no kicker grid

- Give every field a boundary you can see: the shared `Input`, `Select`, `Textarea`, `TimeInput`, `Checkbox` and the morphing select clone now take their resting edge from `--input` (5.3:1 on the dark background, 4.14:1 on the light one) instead of the `--border-color` hairline that measured 1.24:1. `DESIGN.md` records the split: hairlines between surfaces, `--input` for control boundaries.
- Put every Persian-locale number on Latin digits. `lib/localeFormat.ts` pins `fa-IR` with `numberingSystem: "latn"`, and the sensor readings, mobile status summary, sensor timestamps, audit log times, Android memory/core counts and the voice-training percentage now format through it, so a reading prints `25.7` instead of `۲۵٫۷` while dates stay on the Persian calendar.
- Sweep the digits that live outside the app: 2,940 Persian-Indic numerals across 57 files — `docs/`, `Hardware/docs/`, the protocol notes, `Database` validation messages, the font preview samples and the audit documents — now read 0–9. The digit tables and the Persian-input normalisers keep their Persian character classes, and vendored third-party READMEs were left alone.
- Name the last unnamed type step: `text-ui` (13px) replaces 25 arbitrary `text-[13px]` values in 12 files, and the last `text-[15px]` folds into `text-base`; only the 22px emoji glyph size stays literal because an emoji is not a type role.
- Retire the editorial card grid: the three icon + title + body cards became a hairline column of statements at a 52ch measure, so the page no longer uses the equal-weight icon-card template the craft floor refuses, and the unused `GaugeIcon`/`PlugIcon` imports went with it.
- Drop a `will-change: transform` that sat on the workflow canvas dot grid for its whole lifetime; the three sibling canvases never needed it.

## Dashboard 1.68.0 — Phosphor is the dashboard icon default

- Make Phosphor the default icon pack: `DEFAULT_DASHBOARD_ICON_STYLE` is `phosphor`, the picker marks Phosphor as the default and the Hugeicons entry stops calling itself the current set.
- Migrate untouched stores: the preferences schema goes to 18, and a persisted `hugeicons` from an older schema — which is what the old default wrote — resolves to Phosphor once. Every other pick, including an explicit `lucide`, `tabler`, `inkbrush` or `blockprint`, survives untouched, and Hugeicons stays selectable.
- Phosphor coverage was the blocker for switching the default, so the guarantee is now checked: `icons:check` audits two name universes — the 145 dashboard icons against the Lucide/Tabler/Phosphor/Koboyo maps and the 219 segment-picker icons against the per-pack segment registries — and fails on any hole.
- Warm the selected pack's segment-icon chunk from the dashboard entry (`preloadSegmentIconPack`), so segment cards do not paint their Lucide loading fallback while a non-Lucide pack resolves; switching packs in settings warms the new chunk the same way.

## Dashboard 1.67.0 — Icon packs stay pure, dense type roles get names

- Make the icon-pack preference absolute: the Lucide, Tabler and Phosphor registries now carry every glyph the dashboard can render, so picking Lucide no longer silently draws 74 names in the Hugeicons style (`ArrowDown`, `Heart`, `Sparkles`, `LoaderCircle`, `TrendingUp`, …). `Send` was missing from all three packs and now exists in each, backed by the animated `plane-takeoff` Hugeicons source.
- Route the last Lucide-only call sites through the factory: the boot skeleton, connectivity banner, toast viewport, auth gate, bus codes/presets/rules/quick-action bars and the firmware OTA card now render the selected pack instead of importing `lucide-react` directly. `Upload` reuses the pack-aware cloud-upload glyph and the toast tone type is typed against the factory's icon contract.
- Add `scripts/validate-icon-packs.mjs` — `npm run icons:check`, also wired into `check` and `verify:ci`. It fails when a dashboard icon has no glyph in one of the five packs, or when a component imports `lucide-react`, `@tabler/icons-react` or `@phosphor-icons/react` outside the registries.
- Convert the interface to Latin digits: 440 Persian-Indic numerals across 207 lines (labels, placeholders, hints, aria labels and error copy) now read 0–9 like every other numeric readout. The digit-normalising regexes that accept Persian input keep their Persian character classes.
- Name the two dense type roles: `text-micro` (11px) and `text-nano` (10px) replace 374 arbitrary `text-[11px]`/`text-[10px]`/`text-[9px]` values in 97 files, and inherit their caller's line-height so existing `leading-*` still wins. The 9px and 9.5px values are gone, making 10px the floor for anything a user reads.
- Balance every heading utility (`heading-panel` and `heading-item` now wrap like the page-level ones), set editorial body copy to `text-wrap: pretty`, and drop the editorial eyebrows: kicker lines above headings are out of the craft floor, and the hero's "BUILD 1.54" tag was also a stale build claim.
- Record the role scale, the 10px floor and the one-pack icon rule in `DESIGN.md`, and extend the type section with the Dana weight ladder and the prose measure.

## Dashboard 1.66.1 — Impeccable design pass: product truth, touch floor, browser surfaces

- Add `PRODUCT.md`: users (owner-operator, household member, installer), the five jobs, the four surface modes, the brand commitments and the runtime constraints, so design work starts from product truth instead of guessing from screens.
- Raise every shared control to the 44px touch floor on coarse pointers only: `buttonVariants` sizes (`default`, `xs`, `sm`, `lg`, icon sizes) and tab strips now use `pointer-coarse:min-h-11` / `pointer-coarse:size-11`, leaving desktop density untouched.
- Ship the palette's scrollbars instead of the platform default: the base layer now themes `scrollbar-width`/`scrollbar-color` plus the webkit track, thumb and hover state from `--accent3-medium`/`--accent3`, and containers that hide or restyle their own bar still win.
- Document the type and target scale in `DESIGN.md` (`heading-page`/`heading-hero`/`heading-panel`, tabular numerals for measurements, the coarse-pointer rule) and cross-link `PRODUCT.md` and `docs/MOTION-SYSTEM.md`.
- Use Latin digits for the technical 404 code on the not-found page, matching every other numeric readout in the app.

## Dashboard 1.66.0 — Motion audit: one curve, no off-scale leftovers

- Collapse the app onto a single curve: `--ease-out`, `EASE_OUT`/`CSS_EASE_OUT`, the view-transition easing, the dissolve toggle and the tabs icon entrance all resolve to `cubic-bezier(0.22, 1, 0.36, 1)`; the vestigial `0.23, 1, 0.32, 1` literals are gone.
- Put every Tailwind `duration-*` on the motion scale: 75/100/110/125 become 120, 140/160 become 150, 180/190/220 become 200, 240/260/300 become 250; the two stage choreographies keep their length but are named `--stage-travel` (600ms) and `--stage-settle` (520ms), and the dissolve toggle moves from 220ms to 200ms.
- Align the JavaScript palette with the CSS tokens: `lib/ease.ts` page/slow durations now equal `--duration-medium`/`--duration-slow` (with exits at 70%), the modal morph opens in 250ms and closes in 150ms like the overlay tokens, and the tabs icon entrance runs on `EASE_OUT`.
- Keep press feedback above the 0.95 floor: the spatial chrome bar, canvas group node, RGB controller, analog input/output bodies, emoji and line icon pickers and the expandable tabs no longer scale to 0.92–0.94.
- Stop animating what must snap: the focus ring and selection ring left the transition lists on the inline range slider and the workflow canvas chips, and dropdown menu rows now highlight instantly for arrow-key navigation while their press scale still eases.
- Gate the editorial hover rules behind `@media (hover: hover) and (pointer: fine)` so they stop sticking after a tap.
- Make the checkbox uncheck animate: the Base UI indicator is `keepMounted` (it used to unmount, so the transition never played) and the mark now trails the box fill by 40ms per the checkbox recipe.
- Document the audit in `docs/MOTION-SYSTEM.md`, including the 52 recipe-available components left as proposals, the decorative icon animations and the three Pro recipes.

## Dashboard 1.65.0 — Motion system: one scale, one curve

- Add a transitions.dev motion token layer to `app/globals.css`: the primitive duration, easing, pre-scale, travel and blur scale plus semantic `--motion-*` tokens (hover in/out, press, overlay enter/exit, hint, swap, list collapse, feedback windows, ambient loops), mirrored by the existing `lib/ease.ts` palette so CSS and JS motion land on the same beats.
- Put the shared overlays on that scale: menus and popovers open in 250 ms and close in 150 ms from a 0.97 pre-scale with a 0.99 closing scale, their motion declared once in `globals.css` and keyed on `data-slot`; tooltips enter in 150 ms from 0.98 and leave in 50 ms, with an 80 ms intent delay on the provider so a passing cursor no longer flashes a label.
- Give the gauge tooltip and checkbox checkmark the same treatment (tokenised enter, 0.98 pre-scale, opacity+scale swap) and stop the checkbox mark from popping in with no transition.
- Replace literal durations across the dashboard with tokens: the editorial hero/nav/card/button hovers, the wizard field borders, the IoT input and scrollbar hovers, the elastic slider digits and the scroll-reveal stagger; decorate-only loops (marquee, drift, accent cycle, pulse, ping) now use named `--motion-ambient-*` tokens so they never read as UI timing.
- Replace `transition: all` in the brainstorming frame template and tokenise the standalone three.js starter and dimensional-drawings demos, and drop the parked 9999s autofill transition in favour of the opaque inset shadow that already covers Chrome's yellow fill.
- Add `npm run motion:scan` and `docs/MOTION-SYSTEM.md`; the scan moves from 16/100 to 80/100 with the remaining findings documented as pointer-tracking and menu-row exceptions.

## Dashboard 1.64.0 — Easy Setup second pass: layout, edges, and integrated tabs

- Keep the Easy Setup tab strip on its own row and move quick actions into a drawer until the panel is wide enough, so tabs never clip and buttons no longer crowd the search field.
- Add a search clear button, Persian-aware search matching, and a canvas empty state with the next action when a search or tab has no nodes; show endpoint names, non-deletable explanations, and a board-rules shortcut in the edge inspector.
- Send the automation node to the automations workspace instead of the workflow studio, stop macro and voice inspectors from adding duplicate outputs, and show live input readings, ADC range, and PWM precision in the segment inspector.
- Enlarge node titles, subtitles, badges, and edge labels on the canvas, bump inspector captions to 12px, add missing switch/button semantics, and raise mobile controls to 44px touch targets.
- Finish the vocabulary and direct-address pass in the board-rules and workflows tabs and the add-segment wizard: قطعه and شرط برد instead of سگمنت and قانون, دو کلیک instead of دابل‌کلیک, تأخیر spelling, real empty states, and no success filler.
- Remove the duplicate header and close button inside the add-segment modal and keep frame fallbacks and helper text consistent with the new terms.

## Dashboard 1.63.1 — Condition studio hot paths

- Stop the condition studio re-rendering on telemetry it does not show: the circuit canvas and the input rail now subscribe to the pins they actually draw (measured: a 6-pin canvas drops from 1,499 to 599 commits over 60 s of 5 Hz analog telemetry, and to 0 commits for toggles on undrawn pins) instead of the whole `pinsState` / `pinsAnalogValue` maps.
- Coalesce node dragging and wire drawing to one React commit per animation frame through the new `useRafValue` hook, so a 240 Hz pointer stream costs 60 commits a second instead of 240 while the node and draft wire still track the pointer.
- Add `npm run bench:conditions`, which records the telemetry-commit counts, the pointer-coalescing ratio, and per-utterance voice matching (19–80 µs, a per-utterance path — deliberately left alone).

## Dashboard 1.63.0 — Voice command studio returns

- Bring back the «فرمان‌های من» editor on the Android voice settings tab: write the phrase you say, attach the work it should do, and choose semantic or exact matching. The commands are the same `voiceCommands` list the TinyASR dispatcher, the Easy Setup voice nodes, and the cloud config already read.
- Reuse the shared action builder so a command can switch an output pin on or off, run a custom button (macro), or post a notification, with the same 44px controls and validation as automations.
- Flag duplicate phrases before they shadow each other, show a compact summary per command that expands into the full editor, and keep newly added commands focused so the phrase field is ready to type.

## Dashboard 1.62.1 — Easy Setup custom button audit

- Make the «دکمه سفارشی» tab lead with its own create action instead of «قطعه جدید», give new buttons unique default names, and show each button's chosen glyph on its canvas node as well as in the inspector header.
- Align the custom-button panel with the 320px-first, 44px touch-target standard of the rest of the dashboard; switch its inspector to a side sheet on short landscape screens and let Android Back close the panel before leaving Easy Setup.
- Prevent duplicate actions when adding an output chip (matching wire connections), mark attached outputs as connected, remove the duplicated action count, and fix the empty-state guidance when no controllable outputs exist.
- Match the icon-picker label to the shared form label scale, raise the canvas fit-to-view zoom floor on narrow screens, and tighten Persian copy across the section.

## Dashboard 1.62.0 — Board rules precision pass

- Align the studio's container breakpoints with the layout engine: every board-rules control now switches at the same 760px panel width that decides the inspector mode, so no panel renders a "desktop" toolbar above a mobile sheet.
- Let the input picker list every input; the search, kind, component, and status filters stay inside the palette and the matrix instead of silently hiding inputs from the picker.
- Keep the narrow canvas usable: the canvas no longer forces a 320px minimum inside short panels, the zoom floor stops shrinking node text, and a newly added node that cannot fit is centred instead of left off-screen.
- Give the matrix the real filtered set with an explicit empty state, show which outputs each input feeds on phones, and rename the tab from "20×N" to the plain-language "نقشهٔ اتصالها".
- Float the node inspector as a dock-clearance-aware sheet with dialog semantics and managed focus, add keyboard navigation to the view tabs, and keep the tiny toolbar strip scrollable instead of wrapping.
- Reserve space for the floating mobile dock under the matrix and shared-canvas scroll areas, simplify the starter hint, and unify numerals and vocabulary across the section.

## Dashboard 1.60.0 — Board rules responsive studio

- Rebuild the board-rules toolbar around the panel's own width: one compact column of controls on phones, a single Workflows-style row once the studio is wide enough, and an input picker that reuses the shared Select instead of tiny stepper buttons.
- Raise every board-rules control to a 44px touch target on coarse pointers, move the node inspector to a bottom sheet on narrow panels with safe-area padding, and keep the palette and inspector exclusive so they never stack on a phone.
- Make the circuit canvas readable from 320px: a scrollable quick-add strip, a shorter analog banner, larger simulation controls, wider port hit areas, and a fit-to-view zoom that stops shrinking node text on narrow canvases.
- Switch the matrix, filters, palette, and full-rule editor from viewport breakpoints to container queries so narrow desktop panels behave like phones.
- Tighten the section's copy and typography: balanced headings, pretty-wrapped helper text, 11px minimum labels on phones, and 16px search inputs that no longer trigger mobile zoom.

## Dashboard 1.59.0 — Responsive Easy Setup & System workspace

- Add container-query breakpoints from 320px up to the Easy Setup workspace: compact tab labels with active-only icons, a mobile tool drawer for secondary canvas actions, and full-bleed canvas height so small screens keep the full drawing area above the dock.
- Turn the node inspector into a bottom sheet on narrow widths and dock it as a side panel when the workspace is wide enough; keep its close and action controls at 44px touch targets.
- Raise the zoom controls above the floating mobile dock, enlarge their touch targets, simplify canvas status chrome on narrow widths, and show the active Easy Setup sub-section in the shared app-bar subtitle.
- Reuse the shared Button, Tabs, and platform heading styles across the Easy Setup toolbar, inspector, and meta panels for visual parity with the rest of the dashboard.

## Dashboard 1.58.0 — Unified mobile header

- Rebuild the dashboard header as one consistent app bar: view icon tile, page title, and a live sub-section or on-status line on mobile, with the same breadcrumb trail on larger screens.
- Add a home back button on sub-screens, move the on-output status under the title, and keep update, Bluetooth, and theme controls as one uniform icon-button group with 44px touch targets.
- Style the Bluetooth control as a success-tinted pill when connected, with a status dot and a spinning state while connecting.

## Dashboard 1.56.19 — Analog display parity

- Drive every analog reading from one shared display model built from the segment's own interpretation settings, so the dashboard card, the analytics overview tile, and the sensor detail view always agree on unit, range, decimals, angles, and colours.
- Show resistor inputs in raw ADC everywhere, matching their `raw` interpretation and the firmware range rules instead of the analytics-only percent scale.
- Draw `rule.analogRanges` as a gap-safe zone ladder, leaving uncovered stretches of the gauge undrawn, and keep the browser's warning band as threshold marks and dashed chart rules instead of repainting the hardware zones.
- Plot analog history against the sensor's own display range, render recording gaps as gaps (including empty average buckets), and keep rising or falling trends visually neutral.
- Stop presenting stored configuration values as live measurements: cards and dials show an unfilled reading and a dash until real telemetry arrives, and overview tiles only claim "live" for a fresh sample.
- Honour a segment's slower `adcSampleIntervalMs` when recording local history, and keep chart strokes readable in both light and dark themes.
- Fix the detail sensor heading to use the shared panel heading scale.

## Dashboard 1.56.18 — Node connection color coding

- Color-code every workflow wire with a source-to-destination gradient based on the connected node families, including hardware inputs and outputs.
- Add a compact canvas legend and emphasize connections related to the selected node while dimming unrelated wires.

## Dashboard 1.56.17 — Local-first identity and offline control

- Make the device-local workspace selectable even while the Cloudflare Worker is reachable, and persist that choice before first account creation.
- Keep essential local configuration and device access independent from cloud account registration.
- Deny IoT control and hardware-configuration writes when no authenticated local or cloud principal is active.
- Clarify that one-tap local quick start has no reusable password; use the local username/password setup for recoverable sign-in.

## Native 1.17.5 (79265) — Offline-first dashboard security

- Include Dashboard 1.56.17 in the Native release stream and publish the accumulated Android runtime changes since Native 1.17.4.
- No ESP32 firmware or wire-protocol changes.

## Dashboard 1.56.7 — Sensor analytics reliability

- Use fresh analog-input readings received from MQTT or local WebSocket instead of treating saved segment configuration values as live ADC readings.
- Start local sensor-history collection as soon as real telemetry arrives and show the first confirmed sample in the chart.
- Make ECharts initialization resilient to hidden/zero-sized workspaces and resize when the analytics view becomes visible.

## Dashboard 1.56.3 — Workspace transitions and release quality

- Restore animated content-height transitions when switching Modules and Automations tabs, using the existing motion primitives.
- Preserve the existing lazy-mounted panel behavior and in-progress form state while improving workspace navigation feedback.

## Native 1.17.2 (79262) — Dashboard bundle refresh

- Include Dashboard 1.56.3 in the signed Native Android package; no ESP32 protocol, firmware, or hardware-action behavior changes.

## Dashboard 1.56.2 — Quality, contrast, and mobile workspace fixes

- Restore contrast-safe Classic accent colors in dark and light appearances and keep fallback CSS tokens aligned.
- Improve the mobile auxiliary-board action button layout and keep its label visible.
- Update the MQTT state-sync regression fixture to match the complete store snapshot contract.

## Native 1.17.1 (79261) — Voice pipeline reliability

- Improve closed-app voice dispatch token folding and isolate pre-roll DC state to prevent audio preprocessing state from leaking between capture windows.
- Include the current Dashboard 1.56.1 web bundle in the signed Native build; no Dashboard runtime version change.

## Dashboard 1.56.0 — Easy System Setup workspace & analog range enhancements

- Add the new unified **«راه‌اندازی آسوده سیستم»** (`easy_setup`) workspace view combining a live system-wide node canvas (segments, custom macro buttons, voice commands, lighting flasher studio, automations, and quick system controls) alongside dedicated specialized canvas tabs.
- Move the node-based Workflows and Board Rules editors out of Automations into «راه‌اندازی آسوده سیستم», removing the legacy `workflows` tab from Automations.
- Upgrade analog input range configuration with an interactive graphical dual-thumb range bar (`AnalogRangeBarSlider`, with live sensor needle, visual hysteresis halos, and window dragging) and add a per-range **«شرط درون بازه در شروع / ریست»** (`triggerOnBoot`, `0x04` protocol flag) option across Dashboard, Worker, and firmware.
