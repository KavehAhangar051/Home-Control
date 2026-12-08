## 1.24.1 / Native 1.4.6 — Fix OTA/Native GitHub API 502/504 timeouts & AGP bundle/ABI-split resource-shrinking conflict

- Replaces `releases?per_page=100` lookups in `otaReleaseService.ts` (and CI release verification/recovery scripts) with lightweight `git/matching-refs/tags/{dashboard-v,native-v}` + targeted `releases/tags/<tag>` probes, preventing GitHub REST API HTTP 502/504 gateway timeouts caused by serializing 16,600+ historical OTA delta asset records in a single page.
- Lowers `scripts/cleanup-github-releases.mjs` pagination size to `per_page=20` so automated release retention also stays well below GitHub's response timeout ceiling.
- Disables Gradle `splits.abi` automatically when `bundle*` tasks run (`!gradle.startParameter.taskNames.any { it.toLowerCase().contains('bundle') }`) and invokes `./gradlew assembleRelease` and `./gradlew bundleRelease` sequentially in `.github/workflows/ota-release.yml`, fixing the AGP `buildReleasePreBundle` failure (`Multiple shrunk-resources files found`, Google IssueTracker 402800800) while keeping `shrinkResources true`, per-ABI APKs (`arm64-v8a`, `armeabi-v7a`, `x86`, `x86_64`), the universal APK, and the Play Store AAB intact. Dashboard PATCH + Native PATCH release.

## 1.24.0 / Native 1.4.5 — CPU-aware Android browser downloads & safe R8 resource shrinking

- Resolves the latest verified `native-v*` release directly in `AndroidDownloadCard` instead of pointing to `releases/latest` (which can resolve to a `dashboard-v*` OTA tag without APK assets), and renders the download selector on both desktop and mobile browsers on `/download/`.
- Detects client Android CPU architecture via User-Agent Client Hints (`navigator.userAgentData.getHighEntropyValues`) and User-Agent tokens to preselect the matching smaller ABI-specific APK (`arm64-v8a`, `armeabi-v7a`, `x86_64`, or `x86`), with an accessible variant selector (including the universal fallback), package size savings, and verified SHA-256 display.
- Enables safe Android Release resource shrinking (`shrinkResources true`) backed by `app/src/main/res/raw/keep.xml` (`tools:shrinkMode="safe"`) preserving Capacitor launcher icons, splash drawables, XML provider/config files, and string identifiers. Dashboard MINOR + Native PATCH release.

## 1.23.1 — Device-matched Native APK updates

- Selects the first available ABI-specific Native APK matching Android's ordered Build.SUPPORTED_ABIS list instead of silently falling back to the Universal APK.
- Adds x86_64 release packaging and asset verification alongside ARM64, ARMv7 and x86; the Universal APK remains available for manual installation and recovery only.
- Stops safely with an explicit message when device ABI detection or a matching verified package is unavailable. Dashboard + Native PATCH release.

## 1.23.0 — Sensor analytics workspace

- Adds a dedicated responsive sensor-analytics workspace for analog-input segments, with sensor selection, 1h/6h/24h history, current/minimum/maximum/average readings, and accessible SVG trend charts.
- Records bounded, browser-local samples every 30 seconds while the dashboard is open and the page is visible, even when another workspace is selected; pauses sampling when device connectivity is offline and preserves up to 24 hours across reloads.
- Reuses the existing analog interpretation and LM35/LDR calibration pipeline, shows transport connectivity separately from stored history, and adds desktop/mobile navigation. Dashboard-only MINOR release.

## 1.22.0 — Reorder custom-button actions

- Adds keyboard- and touch-accessible move-up/down controls to the custom-button action editor, with disabled list-boundary states and polite position announcements.
- Presents actions as a semantic ordered list and preserves the existing action object, draft identity, conditions, analog settings and HTTP configuration while reordering.
- Clarifies action-order evaluation and corrects quick-run copy without changing macro evaluation, digital/analog batching, ESP32 commands, MQTT/WebSocket payloads, Cloudflare records or Native behavior. Dashboard-only MINOR release.

## 1.21.9 — Stabilize Add Component wizard scrolling and focus

- Gives the wizard a bounded, internally scrollable step region with contained overscroll while keeping progress and navigation actions visible.
- Moves keyboard focus to each newly mounted step after its transition, resets the step viewport to its start, and directs hardware validation errors to the relevant field after the lazy-loaded step is ready.
- Preserves wizard draft state, step order, GPIO validation timing, segment configuration, and all ESP32, MQTT/WebSocket, Cloudflare and Native contracts.

## 1.21.8 — Index Workflow magnetic target candidates

- Builds an eligible input-port spatial grid once when a Workflow wire-connect gesture starts, then checks only grid cells intersecting the magnetic snap radius on each animation frame.
- Reuses a gesture-scoped candidate buffer and restores original node order before graph validation, preserving nearest-valid-target selection and equal-distance tie behavior.
- Rebuilds the spatial index only when the immutable workflow node array changes; the existing cycle, duplicate-edge, trigger-node and pointer-up validation contracts remain unchanged.

## 1.21.7 — Reuse transient Canvas drag geometry

- Reuses transient node rectangles across pointer frames instead of allocating a new object for each dragged node on every frame.
- Validates cached Bezier geometry against the current source and target coordinates, preserving live wire/particle updates when transient rectangle objects retain their identity.
- Keeps drag snapping, frame coalescing, node commit, gesture cleanup, visual paths and persistence behavior unchanged. No ESP32, MQTT, Worker, Native or storage contract changes.

## 1.21.4 — Clarify IoT persistence failures

- Separates hardware-command dispatch results from Cloudflare persistence outcomes in the device synchronization contract.
- Shows an independent error notification when opted-in single-pin, analog, or batch Worker persistence fails; batch errors warn that partial persistence may have occurred.
- Prevents persistence-only requests from reporting success when Cloudflare is disabled or no persistence path applies. ESP32 payloads, MQTT topics, Worker API contracts, and Native behavior remain unchanged.

## 1.21.3 — Fix public SEO metadata and sitemap

- Corrects the Open Graph and Twitter image URL so GitHub Pages' base path is applied exactly once, while preserving the PWA icon path.
- Gives the Android download page its own Open Graph and Twitter title, description and share image metadata.
- Publishes a sitemap for the dashboard and Android download page and advertises it in robots.txt.

## 1.21.2 — Unified Capacitor platform detection boundary

- Centralizes Browser/Android/iOS detection and the legacy Capacitor `isNative` fallback in the zero-dependency platform runtime module.
- Routes shared IoT connection logic, Android/iOS plugin adapters, and the OTA feature adapter through the same platform guard without changing plugin payloads, permissions, Vosk recognition, local discovery, OTA readiness or release behavior.

## 1.21.1 — Isolated dashboard readiness subscriptions

- Separates the scalar dashboard-readiness signal from cloud-configuration loading status so group filtering, the main shell and the workspace subscribe only to the status each one uses. Existing filtering, loading behavior, actions, animations, hardware commands and device contracts remain unchanged.

## 1.21.0 — Cloud-evaluated segment rules and selective ESP reporting

- Routes only input-rule transitions with Worker-owned time guards or HTTP actions to Cloudflare; keeps GPIO/PWM-only rules and ordinary input/ADC changes on the ESP32.
- Adds Worker-backed time-range guards (overnight windows, weekdays and IANA time zones) and HTTP/HTTPS actions to digital and analog input segment rules.
- Adds explicit Worker execution for remote GPIO/PWM actions, prevents duplicate local execution, persists input/output state and broadcasts updated rule configuration to connected ESP devices.
- Preserves local rule behavior and rejects Worker-only action combinations the Worker cannot execute (deferred/duration actions and independent lighting effects).

## 1.20.1 — Mobile WebView Canvas Sheet, Dock & notification frame-pacing

- Eliminates per-frame GPU backdrop-blur passes on Android mobile safe mode (`html[data-mobile-safe-mode="true"]`) and scopes backdrop blur on Mobile Dock, Toast stack, and compact Canvas segment headers to desktop viewports (`md:`).
- Rebuilds `ExpandableTabs` (`MobileDockNav`) to keep the bottom Dock bar stable while animating the contextual panel above it strictly with GPU compositor `transform` and `opacity` (removing nested Motion `layout` FLIP measurements and `ResizeObserver` double-jumps on tap).
- Removes per-frame CSS `filter: blur(...)` animation from `ToastStackViewport` and warms the viewport chunk on browser idle time so notifications animate smoothly from the first toast.
- Optimizes `CanvasWorkspace` / `useSheetViewportGestures` touch pan/pinch by skipping mid-gesture React `isPanning` re-renders for touch pointers, scoping `will-change: transform` strictly to active gestures, and using 3D transforms.
- Reduces Dissolve `GrainToggleEffect` re-render and theme-sync overhead (`useDissolveCore` shallow prop comparison, `rgbOf` color cache, root theme signature filtering in `onThemeChange`, and resolved color caching in `createToggle`).
- Defers `usePreferencesStore` `localStorage` persistence through `scheduleIdleStorageWrite` (with automatic `pagehide`/`freeze`/`visibilitychange` flush) to avoid synchronous storage stalls on UI frames.
- Keeps ESP32 firmware, MQTT/WebSocket payloads, backend services and Native Android code unchanged.

## 1.20.0 — Calibrated LDR light sensing and LM35 thresholds

- Adds an LDR analog sensor model with editable reference lux-meter calibration points, validation for monotonic ADC/Lux curves, and explicit Apply/Reset behavior. Lux is displayed and available to interpreted conditions only after calibration is valid and applied; otherwise the segment remains in raw ADC mode.
- Adds calibrated Lux display and macro-condition support, including inverse conversion and analog range editing for either voltage-divider direction while preserving raw ADC rule storage and device contracts.
- Changes LM35 minimum-send-change controls to accept °C and convert the requested physical delta to the integer ADC threshold expected by the existing ESP32 firmware. Temperature deltas are preserved across ADC resolution and calibration updates.
- Keeps ESP32 firmware, MQTT/WebSocket payloads, backend services and Native code unchanged.

## 1.19.0 — Group-level segment personalization

- Adds a dedicated group-personalization mode to the existing Modules personalization workspace, allowing one background tint, accent border and decorative CSS pattern to be applied across every segment in a selected group.
- Adds subtle dot, grid, diagonal, stripe and crosshatch patterns using CSS gradients, with a live preview and explicit Save/Reset draft flow.
- Keeps explicit per-segment background and border colors as higher-priority overrides while inheriting the group's decorative pattern.
- Stores group appearance in browser-local preferences only. No IoT segment schema, Cloudflare configuration, MQTT/WebSocket payload, ESP32 firmware or Native behavior changes.

## Native 1.4.2 — Fix Capacitor Android activity-result import

- Imports `ActivityResult` from the AndroidX Activity Result API used by Capacitor's `@ActivityCallback`, allowing the native ZIP picker plugin to compile against the supported Capacitor API.
- Keeps the ZIP import flow, Vosk recognition lifecycle, and ESP32/backend behavior unchanged.

## 1.18.1 — Fix local speech model metadata display

- Render the installed Vosk model language and extracted size as actual values in the Android speech-model manager, including a clear fallback for unknown language metadata.

## 1.18.0 — Condition segment discovery and filtering

- Adds instant search across input segment names, GPIO pins and component metadata, with Persian/Arabic character and numeral normalization.
- Adds combined digital/analog input filters and a component-model selector for keys, PIR, generic digital sensors, LM35, generic analog sensors and resistive inputs.
- Shows filtered result counts, a clear-all action and a recoverable no-match state; condition cards now expose their component model more clearly.
- Dashboard-only UI enhancement. Segment records, rule drafts, validation, persistence, MQTT commands, ESP32 payloads and Native behavior remain unchanged.

## Native 1.4.1 — Fix generated Android speech plugin escaping

- Preserves Java backslashes in the generated Capacitor plugin source so Vosk model identifiers, ZIP path normalization, and `.zip` filename matching compile correctly. No speech-recognition routing, model validation, storage, or ESP32/backend behavior changes.

## 1.17.0 — Component-aware input segments

- Adds dashboard-only digital input classification for keys/buttons and digital sensors, including PIR and generic sensor models. Condition editors expose only immediate state-change triggers for digital sensors while preserving click/hold options for keys.
- Persists digital component metadata through the existing dashboard configuration mapper without adding it to ESP32 or auxiliary-node MQTT commands, binary frames, firmware settings, or hardware validation.
- Reuses the existing analog interpretation engine for LM35 temperature conditions and raw ADC conditions for generic sensors/resistors.

## 1.16.0 — Local Android speech models

- Adds an Android-only Vosk model manager to Voice Commands. Users can import a Vosk model ZIP from device storage, review installed models, activate one for speech recognition, switch back to Android's existing recognition service, or remove a model.
- Extracts models into app-private storage with ZIP path validation, bounded extraction size and model-layout validation. Imported models are not uploaded or bundled with the app.
- Routes Android voice sessions through the active local Vosk model when selected; keeps the existing Android SpeechRecognizer fallback and leaves command matching, macros, ESP32 dispatch, MQTT and WebSocket contracts unchanged.
- Adds the Vosk Android 0.3.75 and JNA 5.18.1 native dependencies. iOS and browser behavior remain unchanged.

## 1.15.1 — Render user profile inside the dashboard workspace

- Replaces the full-screen profile modal/portal with a first-class in-dashboard workspace view selected through the existing workspace state.
- Keeps the dashboard shell, sidebar, breadcrumb, and client-side workspace transition in place; profile editing no longer opens a separate route or body-level overlay.
- Preserves browser-local profile fields, avatar validation/compression, and the existing separation from IoT and Cloudflare payloads.

## 1.15.0 — Add browser-local user profile

- Adds a desktop sidebar profile widget beside the existing clock, opening an accessible profile editor for first/last name, optional age/gender, and avatar.
- Persists profile metadata and a resized, type-validated avatar only in the browser-local preferences store; no profile data is sent to Cloudflare, MQTT, WebSocket, or ESP devices.
- Preserves the existing device configuration schema, hardware protocols, and Native application behavior.

## 1.14.0 — Optimize pin persistence and confirm database saves

- Starts Cloudflare pin-state persistence independently from Local WebSocket/MQTT hardware dispatch, so a slow database response no longer delays the existing hardware dispatch path.
- Adds database-saved notifications for user-initiated digital, PWM and grouped output changes, displayed only after a positive Worker ACK; push-mode, unpersisted slider-drag and failed writes never show success.
- Makes Durable Object pin-state read-merge-write atomic, caches CORS preflight responses, and marks JSON API responses as non-cacheable.
- Preserves optimistic UI updates, device command routing, ESP32/MQTT/WebSocket payloads, configuration snapshots and Native behavior.

## 1.13.6 — Optimize Cloudflare configuration synchronization

- Prevents live digital/PWM output changes from triggering full configuration uploads; pin state continues through the existing pin-specific Worker endpoints.
- Removes the fixed 1200ms debounce and additional 800ms idle wait for durable configuration changes, coalescing synchronous store updates before persistence.
- Preserves full configuration writes for durable settings, manual-save behavior, Worker API contracts, MQTT/Local WebSocket hardware dispatch, ESP32 behavior and Native code.

## 1.13.5 — Harden local transport and development tooling

- Builds Local WebSocket state maps only from validated managed-pin entries, avoids dynamic property writes from remote values, and removes raw device payloads from state-sync logs.
- Restricts Service Worker control messages to same-origin clients inside its registration scope and validates Impeccable detector messages by origin and source.
- Hardens the local Brainstorming helper's cookie parsing, browser launcher and one-shot stop marker. Pins third-party GitHub Actions to immutable commit SHAs.
- Preserves ESP32 commands, GPIO validation, MQTT/WebSocket payloads, Cloudflare persistence and Native behavior; Dashboard-only PATCH.

## 1.13.4 — Fix LM35 gauge card layout

- Sizes the LM35 dial from the segment card's compact/regular density, fits the SVG to its configured sweep, and removes the flex minimum-size constraint that allowed the dial to overflow the card. Preserves the gauge configuration, live reading, refresh action, spring animation, sensor calibration, ADC interpretation, MQTT/WebSocket payloads and ESP32 behavior.

## 1.13.3 — Refine custom-button editor UX

- Clarifies the custom-button list and creation flow, removes nested operation-card framing, improves responsive operation selectors and analog presets, and aligns HTTP/analog input sizing for mobile. Preserves macro records, validation, GPIO/HTTP payloads, MQTT, ESP32 execution, and Native behavior.

## 1.13.2 — Refine analog condition and input UX

- Clarifies analog range state and measurement bounds, separates live-value indication from configured range bands, and formats LM35 threshold values to the sensor's configured display precision. Improves responsive grouping and field hierarchy without changing ADC conversion, LM35 calibration, rule validation, MQTT commands, persistence or Native behavior.

## 1.13.1 — Add Component wizard navigation

- Allows users to reach the name/group step without prematurely validating hardware fields. GPIO, auxiliary-board pin, capacity and output-category checks remain mandatory at final submission, with field errors returning users to hardware setup. No ESP32, MQTT/WebSocket, persistence or Native contracts change.

## 1.13.0 — Configurable LM35 Gauge

- Adds per-sensor Gauge title, unit, decimal precision, sweep angles and tick density controls. Analog condition ranges can select semantic tones that immediately update the active Gauge arc and indicator. Existing LM35 calibration, ADC sampling, MQTT/WebSocket payloads, ESP32 firmware contracts and Native behavior remain unchanged.

## 1.12.23 — LM35 gauge-ui

- Replaces the LM35 temperature dial with the upstream gauge-ui composable SVG gauge, preserving the requested spring animation, zones, ticks, value dot, typography and °C labels. ADC conversion, MQTT, persistence, hardware behavior and Native code are unchanged.

## [1.12.22] - 2026-12-06

### Fixed

- Reconciles the Add Component wizard's dynamic height after presence-driven step swaps and nested height transitions, so the name/group step does not depend on a later viewport resize to become visible. Restores the explicit default-event guard on step navigation while preserving the existing layout, animation timing, validation, and ESP32/MQTT behavior.

## [1.12.21] - 2026-12-06

### Changed

- Refines Settings custom-button management with a clearer responsive list and inline editor, compact operation summaries, shared accessible controls, and confirmed removal. Clarifies HTTP availability when no output is registered while preserving macro data and device command behavior.

## [1.12.20] - 2026-12-06

### Changed

- Refines digital and analog input condition cards with responsive grouping, clearer sensor status hierarchy, touch-sized rule controls, consistent form dimensions, and field-associated range-bound guidance. Preserves rule validation, action semantics, MQTT commands, and ESP32 payloads.

## [1.12.19] - 2026-12-06

### Changed

- Reduces the Morph Select trigger and popup corner radius from 20/16px to 12px for a less rounded appearance. Keeps the existing option spacing, sizing, interaction, and motion unchanged.

# Changelog

## [1.12.18] - 2026-12-06

### Fixed

- Prevents the permissions onboarding dialog from opening automatically on first load and blocking the entire dashboard. Users can still open and manage permissions explicitly from Settings.

## [1.12.17] - 2026-12-06

### Fixed

- Prevents OTA delta releases from reusing stale per-file assets when a built file changes. Delta asset names now include a SHA-256 identity of the destination path and final payload, keeping retried uploads immutable and manifest size/digest checks consistent.

## [1.12.16] - 2026-12-06

### Changed

- Combines the module add/list tabs and auxiliary-board action into one responsive toolbar, and reduces excess height in segment-type choices while preserving the existing selection behavior, accessibility and motion.

## [1.12.15] - 2026-12-06

### Changed

- Simplifies the mobile add-segment wizard header and selection cards with a compact progress-bar treatment, lighter selection surfaces, and tighter board-source choices. Preserves all segment types, board selection, keyboard access, and the existing animation behavior.

## [1.12.14] - 2026-12-06

### Changed

- Unifies dashboard dropdowns on the BeUI Morph Select interaction: the trigger and option panel morph as one shared surface, the selected value remains visible in the panel header, and options reveal with the original stagger. Preserves the existing Select API, grouped/disabled options, keyboard handling, RTL, validation, and reduced-motion behavior.

## [1.12.13] - 2026-12-06

### Fixed

- Coalesces concurrent permission-status refreshes across onboarding and Settings, and reads Android microphone/notification states through one native bridge call. Permission status remains live on each refresh; the onboarding UI and all existing motion are preserved.

### Changed

- Removes the duplicate mobile «برد کمکی» action from the Home header. The existing «افزودن برد کمکی» action remains in «پالایه و ماژول‌ها» beside its subsection tabs, with the same modal and board-creation behavior.

## [1.12.12] - 2026-12-06

### Fixed

- Keeps Home Canvas segment text and surfaces crisp during animated pan/zoom by avoiding permanently promoted 3D/backface-hidden layers and using 2D viewport/node transforms. Existing entrance, drag, resize, pan, zoom and inertia animations are preserved.

## [1.12.11] - 2026-12-06

### Fixed

- Keeps the animated custom cursor active over desktop scrollbars without removing native scrollbar interaction. Chromium scrollbar cursor handling is covered while the existing thin accent scrollbar appearance is preserved.

## [1.12.10] - 2026-12-06

### Fixed

- Prevents the mobile Dock's contextual panel from competing with a large workspace-chunk preload during its opening animation. Panel sizing now uses ResizeObserver delivery, nested layout projection preserves the original content proportions, and the deferred macros panel is warmed on pointer intent without reducing animation quality.

## [1.12.9] - 2026-12-06

### Fixed

- Routes microphone permission checks and requests through the native platform APIs in Capacitor apps. iOS now reports microphone and Speech Recognition authorization independently and can open the app's system settings; Android no longer follows its native `RECORD_AUDIO` grant with an unrelated WebView `getUserMedia` request. Browser permission behavior remains unchanged.

## [1.12.8] - 2026-12-06

### Changed

- Displays mobile toast notifications as an overlapping stack, with the newest card in front and older notifications retained behind it; desktop layout and notification behavior remain unchanged.

## [1.12.7] - 2026-12-06

### Fixed

- Prevents an in-progress Canvas resize from restoring a node that was removed while the gesture was active; transient wire geometry now drops removed nodes safely.

All notable changes to Home Control Dashboard will be documented in this file. The project uses independent Semantic Versioning tracks for Dashboard and Native Android releases; see [VERSIONING.md](VERSIONING.md).

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Published release artefacts and exact source commits remain authoritative on [GitHub Releases](https://github.com/KavehAhangar051/Home-Control-Dashboard/releases).

This file is the single place where dashboard version entries are maintained. [VERSIONING.md](VERSIONING.md) defines the release policy and links here instead of repeating release notes.

## [1.12.6] - 2026-12-06

### Changed

- Refactors Canvas Sheet drag and resize into frame-coalesced geometry drafts, direct node CSS-variable updates, and a narrow transient wire-geometry subscription. Keeps SVG wires, active particles, group cascade movement, resize breakpoints, gesture feedback, and final persistence synchronized without rerendering the complete Canvas workspace on every pointer frame.

### Fixed

- Restores ordinary success and error toasts for cloud-only segment-setting saves without reintroducing hardware-command notifications, acknowledgement handling, retries, or rollback.

## [Unreleased]

### Added

- Project-wide MIT licence.
- Contribution and security policies.
- Structured issue forms and pull request template.
- Android installation and verification guide.
- Canonical agent-instruction map.

### Changed

- README navigation, CI status badges, contribution guidance, Android download guidance, and project media guidance.
- Android download page text now reflects persistent release signing and official checksum/provenance verification.

## [1.12.5] - 2026-12-06

### Changed

- Simplifies digital, PWM, grouped, and sensor-read controls by removing pending indicators, state rollback, manual retry actions, and command-specific notifications.
- Preserves immediate Dashboard state updates, existing MQTT/WebSocket command routes, live telemetry synchronization, and independent Cloudflare persistence.

## [1.12.4] - 2026-12-06

### Changed

- Isolates Canvas wire visuals by GPIO state, caches equal-arc particle tracks for unchanged geometry, and preserves the running particle timeline without restarting its frame loop or visibility listeners when active wires change. Particle speed, timing, phases, density, and visual effects remain unchanged.

## [1.12.3] - 2026-12-06

### Fixed

- Makes each lighting segment selection a single accessible checkbox control, preserving the full-card click target without nesting a checkbox button inside an invalid form label.
- Removes unused output-category metadata and keeps the flasher frame calculator private to its engine module.
- Shares one Add Segment validation-error field type between the form hook and its action component, preventing the two independently maintained unions from drifting.

## [1.12.2] - 2026-12-06

### Changed

- Removes success and mixed-result toast messages from device controls; transport failures remain visible without implying that the physical action was verified.
- Makes single-pin, PWM commit, and batch commands wait briefly for MQTT connectivity and retry once when the broker is still starting and Local WebSocket is unavailable. Live PWM slider updates remain non-blocking.
- Preserves optimistic Dashboard state updates and the existing MQTT/WebSocket command payloads, Cloudflare persistence, and firmware contracts.

## [1.12.1] - 2026-12-06

### Changed

- Added native speech vocabulary hints from configured commands and equipment names, improved iOS search-style recognition, and refined Android offline-service fallback.

## [1.12.0] - 2026-12-06

### Added

- Persian semantic voice-command matching with per-command exact matching, ambiguity protection, adaptive on-device speech recognition, and dynamic native vocabulary biasing for Android and iOS.

## [1.11.5] - 2026-12-06

### Changed

- Keeps segment cards focused on primary device state and sensor readings when per-segment settings menus are hidden.

## [1.11.4] - 2026-12-05

### Changed

- Removes the remaining per-pin feedback indicators, monitor bus, and post-command state/receipt listeners from Dashboard controls.

## [1.11.3] - 2026-12-05

### Changed

- Removes Dashboard-side firmware feedback waiting from digital, PWM, grouped, and sensor-read commands. Controls remain optimistic, notifications describe the requested action after transport dispatch, and live telemetry continues updating displayed device state.

## [1.11.2] - 2026-12-05

### Fixed

- Preserves analog PWM mode, step delta/unit, and power-toggle metadata when normalizing digital-input rules and legacy analog-range actions for Cloudflare save/load round trips.
## [1.11.1] - 2026-12-05

### Fixed

- Aligns condition-triggered analog PWM power actions with custom-button behavior: switching a condition action to power mode now defaults to Toggle, while saved explicit ON/OFF selections remain unchanged.

## [1.11.0] - 2026-12-05

### Added

- Per-segment LM35 Gauge display ranges with editable minimum/maximum values and up to four temperature cutoffs. The thresholds are saved in the existing dashboard-side sensor interpretation settings.

### Changed

- Restores the Temperature Gauge to the dashboard's monochrome visual language, reduces internal card spacing, stabilizes the display scale, and respects the selected Gauge or text display mode.
- Keeps Gauge range and cutoff settings presentation-only; LM35 calibration, sensor conversion, ESP32 commands, MQTT payloads, and backend behavior remain unchanged.
- Digital-input cards retain custom active/inactive labels, with plain-language defaults when no labels are configured.
- The Zustand personal-preferences bridge skips unrelated IoT updates before creating preference snapshots, reducing hot-path selector overhead.

### Fixed

- Prevents the temperature dial scale from changing dynamically with each sensor reading and keeps the calibrated numeric reading independent from the visual scale.

## [1.10.0] - 2026-12-05

### Added

- Device receipt and reported-state feedback for digital, PWM, grouped, and analog-input operations, with contextual results and safe one-click retry actions.


### Changed

- Hardware dispatch and Cloudflare persistence are now reported independently; cloud persistence can no longer masquerade as successful device execution.
- Grouped PWM updates use the existing analog-output command path and report per-device results instead of being treated as generic digital state changes.
- Toast announcements use one screen-reader live channel, suppress duplicate announcements, and keep retry controls accessible.




## [1.9.0] - 2026-12-05

### Fixed

- Keeps the infinite Canvas camera position stable when node geometry updates trigger React renders. The viewport ref remains synchronized by the gesture and viewport mutation paths instead of being overwritten by a potentially stale React snapshot.

### Changed

- Replaces the standard LM35 analog-input tile with the Gauge UI Temperature dial, including calibrated Celsius readout, temperature zones, responsive scale, reduced-motion support and the existing instant-read action. ADC calibration, sampling, thresholds and all device/backend contracts remain unchanged.

## [1.8.25] - 2026-12-05

### Changed

- Simplifies segment cards: hides GPIO badges when segment settings menus are enabled, removes redundant PWM state text, uses plain-language digital input states, and prioritizes interpreted analog values and bars over raw ADC diagnostics.

## [1.8.24] - 2026-12-05

### Fixed

- Replaces GPIO-oriented success notifications with segment-name and action-specific messages for digital switches, PWM outputs, analog-input reads, and grouped device actions. Cloudflare, MQTT, local WebSocket, optimistic state, rollback, and persisted payload contracts remain unchanged.

## [1.8.23] - 2026-12-05

### Changed

- On mobile, moves the auxiliary ESP board action below the Modules subsection tabs while keeping its desktop placement inline and preserving the existing board-creation behavior.

## [1.8.22] - 2026-12-05

### Changed

- Moves auxiliary ESP board creation from the workspace page header into the Modules workspace action row while preserving the existing modal and store action.

## [1.8.21] - 2026-12-05

### Fixed

- Browser voice commands now execute only finalized speech results; interim transcripts and callbacks from cancelled or replaced recognition sessions are ignored.

## [1.8.20] - 2026-12-05

### Fixed

- Push-to-talk now waits for the browser's actual `start` event before stopping capture, so a quick pointer release cannot race microphone startup and leave recognition in an inconsistent state.
- Cancelled pointer gestures abort recognition and discard partial transcripts instead of accidentally executing an incomplete voice command.
- Startup notifications now distinguish a successful server response, local-cache recovery, and an empty fallback; cache hydration alone is no longer reported as a server fetch.

## [1.8.19] - 2026-12-05

### Changed

- Workflow wire geometry now derives each incoming port index inside the geometry pass instead of a separate index map, removing one memoised pass over the edge list. Explicit `targetPortIndex` values keep priority over the positional fallback, so wire anchors are unchanged.

## [1.8.18] - 2026-12-05

### Removed

- The signal particle that followed the draft wire while a magnetic target was active. Stable connection wires and their particles are unaffected.

## [1.8.17] - 2026-12-05

### Changed

- Workflow draft-wire pointer updates now render independently from stable connection wires and signal particles, reducing repeated work while creating connections.

## [1.8.16] - 2026-12-05

### Changed

- Dashboard tab visibility is now synchronized through one document-level state and event.
- CSS animations and canvas render loops pause while the dashboard tab is hidden, then resume without resetting their visual phase.

## Earlier dashboard versions

Entries for 1.8.15 and earlier were not written in this format at the time. Their summaries are preserved in [VERSIONING.md](VERSIONING.md#dashboard-release-history-before-1816) and the published releases remain authoritative.

## Published releases

Dashboard OTA and Native Android releases are maintained as separate histories:

- [All releases](https://github.com/KavehAhangar051/Home-Control-Dashboard/releases)
- [Latest published release](https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/latest)

Historical entries are not reconstructed here without verified release notes. New releases should add a dated section containing the exact release tag and a comparison link.
