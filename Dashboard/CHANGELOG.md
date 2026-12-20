## Dashboard 1.56.0 — Easy System Setup workspace & analog range enhancements

- Add the new unified **«راه‌اندازی آسوده سیستم»** (`easy_setup`) workspace view combining a live system-wide node canvas (segments, custom macro buttons, voice commands, lighting flasher studio, automations, and quick system controls) alongside dedicated specialized canvas tabs.
- Move the node-based Workflows and Board Rules editors out of Automations into «راه‌اندازی آسوده سیستم», removing the legacy `workflows` tab from Automations.
- Upgrade analog input range configuration with an interactive graphical dual-thumb range bar (`AnalogRangeBarSlider`, with live sensor needle, visual hysteresis halos, and window dragging) and add a per-range **«شرط درون بازه در شروع / ریست»** (`triggerOnBoot`, `0x04` protocol flag) option across Dashboard, Worker, and firmware.

## Native 1.16.9 (79259) — Dashboard 1.56.0 package refresh

- Rebuild the signed Android APK/AAB with the current Dashboard 1.56.0 assets while retaining the existing native bridge and persistent signing identity for compatible in-place upgrades.

## Dashboard 1.55.33 — Durable board-rule saves

- Persist «ثبت قاعده» rule saves for analog and digital inputs to the dashboard configuration immediately (the same path every other settings save uses), so saved conditions survive a backup, a refresh, and Cloudflare sync instead of only living in memory until the background config push runs.
- In manual-save mode, report honestly that rule changes are pending «ثبت نهایی تنظیمات» instead of showing a plain success message while nothing durable was written.
- Warn when threshold-range nodes on the rule canvas are not wired to the input node, instead of silently reporting success while those ranges are dropped from the compiled and saved rule.

## Native 1.16.8 (79258) — Far-field wake feedback capture

- Stop the wake-chime microphone mute from clipping an active or armed command utterance, so a single-breath «هی خانه + فرمان» and an immediate follow-up spoken right after the chime are captured in full; the echo guard now only applies while idle and unarmed.
- Align the KotlinVoice grammar prewarm cap with the native 320-entry limit so the prewarm and always-on config writes store the identical grammar; previously up to 20 device phrases were dropped and the recognizer signature could flip, forcing an unnecessary rebuild.

## Dashboard 1.55.32 — First-utterance voice execution

- Trust native wake verification in the Always-On bridge: when wake extraction misses on an already-verified candidate, keep the command as a last-resort candidate instead of dropping it, and mark the utterance as wake-triggered.
- After an explicit wake word, human-addressed markers (e.g. «عزیزم»/«مامان») no longer veto an otherwise valid command; negation, question, and past-tense guards stay active.
- Resolve near-tie custom-command/device/group ambiguity deterministically by spoken-word coverage instead of silently dropping the first utterance; true ties still require a clearer name.
- Reuse the prepared segment match index across transcripts with identical voice-relevant content, cutting per-utterance JS handler time.

## Dashboard 1.55.31 — Offline-first local onboarding

- Allow first-run setup and login with a device-local owner when the Cloudflare Worker is unreachable, keep its identity/session independent of the optional Worker URL, and switch to Worker auth only after explicit user action.
- Persist authorized hardware-configuration edits locally in local-auth mode, keep local-only credentials/config writes away from the Worker, and add an explicit Settings action to upload the current config from a Worker-authenticated session.

## Dashboard 1.55.30 — Grid drag-and-drop lock

- Add a workspace layout option that fully disables and hides group and segment drag & drop in the network (grid) view, persisted across sessions.

## Dashboard 1.55.29 — Explicit command origins and guard primitives

- Carry explicit origins through shared pin, voice, scene and workflow dispatch, and harden isolated timer and group-cooldown checks. Production transports remain unguarded.

## Dashboard 1.55.28 — Native release compatibility refresh

- Rebuild and republish the verified OTA bundle alongside Native 1.16.7; no dashboard runtime behavior changes.

## Native 1.16.7 (79257) — Closed voice WebSocket build fix

- Use Java-WebSocket's documented ReadyState API when checking whether the prewarmed local connection is still connecting, fixing Android release compilation.

## Dashboard 1.55.27 — WebGPU and icon registry quality follow-up

- Tighten WebGPU resource contracts, keep toast and icon lookup APIs type-safe, and resolve the latest quality gate diagnostics.

## Dashboard 1.55.26 — Partial pin dispatch hardening

- Defer shared pin requested-state updates until transport acceptance and reject malformed gateway pin, timer, batch and PWM inputs. Production actuator writers remain unguarded; transport acceptance is not proof of actuation.

## Dashboard 1.55.25 — Wake-gated local voice dispatch prewarm & Passive IoT observations

- Pre-opens the private-LAN WebSocket after a confident custom wake-word detection when closed-app routing is enabled, overlapping socket setup with command recognition.
- Keeps the connection only briefly and still requests a fresh state snapshot, validates every mapped pin, and rechecks the active network and session before sending a command.
- The prewarm sends no device action. Its latency and battery effects remain unmeasured on physical Android devices.
- Record bounded transport-scoped GPIO observations for diagnostics and add an experimental target-key guard, mixed relay/PWM group validation and confirmation queue. Defer gateway cloud persistence until transport acceptance and stop cross-transport retry after ambiguous BLE/WS writes. Production actuator writers remain unguarded; observations are not authorization evidence.

## Native 1.16.6 (79256) — Wake-gated closed voice WebSocket prewarm

- Add an expiring WebSocket prewarm after wake-word verification, reusing it for an action only after a fresh state_sync confirms required pins.
- Preserve route matching, private-address, session-expiry, active-network and duplicate-action checks; no action is emitted during prewarm.

## Dashboard 1.55.24 — Experimental approval primitives

- Add one-shot local approval and snapshot checks to the experimental IoT guard. Live transports remain unguarded; this is not a physical safety interlock.

## Dashboard 1.55.23 — Spatial rendering and safety primitives

- Add the dual-backend spatial status overview and experimental scalar IoT safety primitives. The primitives do not yet enforce transport authorization or interlocks.

## Dashboard 1.55.22 — WebGPU Dissolve compute rendering

- Move per-grain transforms, alpha, tint, and shading for 12 standard Dissolve effects into a WGSL compute pass and render through WebGPU; retain WebGL2 and Canvas2D fallbacks.
- Skip invisible grain-step callbacks for six safe variants. The local deterministic Node benchmark measured 42.8–94.5% lower JavaScript loop cost at progress 0.90 and 70.4–94.6% at 1.10; this is not an end-to-end FPS measurement.

## Dashboard 1.55.21 — Batched wire-particle phase sampling

- Batch-sample active wire tracks into reusable frame buffers, normalizing per-phase progress and fade opacity once while preserving the two-phase Canvas2D rendering.

## Native 1.16.5 (79255) — Closed voice batch-action compatibility

- Normalize batched closed-voice pin actions and GPIO-state lookups to match the expected command payloads.

## Dashboard 1.55.20 — ReUI skeleton patterns per region

- Give every dashboard loading state the ReUI skeleton pattern that matches its content: Form label/input stacks closed by a short action bar, List With Actions rows with circular avatars and dividers, Avatar Info headers with falling-width text bars, Stats Row metric tiles, and dedicated Profile Page and Data Table loaders for the profile and users sections.

## Dashboard 1.55.19 — Restore native dashboard text

- Revert the dashboard-wide Ultra-Text overlay from 1.55.18 after it caused dashboard text and controls to render incorrectly.
- Keep the existing Welcome Portal heading treatment and native rendering for all other dashboard content.

## Dashboard 1.55.18 — Dashboard-wide Ultra-Text rendering

- Render visible dashboard DOM text through one shared Ultra-Text WebGPU layer across workspace sections and popovers, preserving semantic HTML, native editable values, reduced-motion preferences, and plain-text fallback.
- Keep the DOM fallback visible during scrolling and layout updates, then resnapshot before restoring the Ultra-Text overlay.
- Rebuild every dashboard loading placeholder from the ReUI Skeleton primitives so each region shows its appropriate skeleton: form label/input rows with a short action bar, titled lists with row actions, falling-width card titles, pill filter chips, and stat-like segment tiles.

## Dashboard 1.55.17 — Ultra-Text Welcome heading

- Add Ultra-Text to the Welcome Portal heading and retain its semantic HTML fallback.

## Dashboard 1.55.16 — Group selector visibility

- Give group selectors enough room to show seven choices on typical screens while preserving viewport limits and scrolling for longer lists.

## Dashboard 1.55.4 — Dock-to-sheet continuity

- Square the dock's upper edge while its attached sheet is open, keeping the sheet and dock visually joined throughout the reverse close animation.

## Dashboard 1.55.3 — Fixed dock and attached sheet

- Keep dock buttons and icons stationary while contextual content slides up from and closes back to the bar's top edge.

## Dashboard 1.55.2 — Dock shutter morph

- Recreate the historical unified dock morph with a clear bottom-anchored shutter reveal: the panel unfolds upward from the bar and folds back into it.

## Dashboard 1.55.1 — Dock and modal motion polish

- Restore the original spring-morphing unified dock shell; the bar and its expanding panel stay connected through open and close transitions.
- Ensure Center Morph dialogs play their reverse animation on close, and keep the auto-off numeric input width stable.

## Dashboard 1.55.0 — Capacitor BLE transport completion

- Support MTU-aware chunked GATT writes and notification reassembly so full `state_sync` snapshots and large command payloads arrive reliably over BLE.
- Route binary protocol commands (segments, rules, auxiliary nodes, and lighting effects) over active BLE connections with automatic WebSocket/MQTT fallback.
- Synchronize `resolutions`, `nodes`, `command_ack`, and `aux_node_ack` notifications in the Capacitor BLE client without mandatory pairing blocks.

## Dashboard 1.54.4 — Motion preference consistency

- Keep the explicit dashboard animation setting authoritative across Motion, CSS, WAAPI and page transitions; use the operating-system preference only when no dashboard setting exists.
- Add a pause control to the automatically cycling Welcome walkthrough and stop live gauge interpolation immediately when dashboard animations are disabled.

## Dashboard 1.54.2 — Custom voice commands

- Explain when custom phrases are needed and prevent duplicate phrases using the same spelling normalization as strict voice recognition.

## Dashboard 1.54.1 — Compact voice command cards

- Show ordered action chips, expand long lists, and flag missing targets even when collapsed.

## Dashboard 1.54.0 — Voice settings and command editing

- Activate an installed speech model and its engine together, including on import. Switch back to manual Android speech without deleting models.
- Show live capture separately from pending microphone requests, and separate recognition settings from battery and background behavior.
- Show command targets and states, reject empty commands, and keep duplicate draft operations independently editable.

## Dashboard 1.53.0 / Native 1.16.1 (79251) — Offline voice setup

- Select Sherpa automatically when activating a model without active Vosk. Keep the preferred engine when both are available and offer a direct switch for earlier installs.
- Separate model management, background listening, optional Silero voice detection and custom commands. New commands remain drafts until saved.

## Dashboard 1.52.0 / Native 1.16.0 (79250) — Silero VAD v6.3

- Recommend Silero VAD v6.3 and show the verified model version in voice settings. Keep existing v5.1.2 imports and optional assets working without replacing user files.

## Dashboard 1.51.0 / Native 1.15.0 (79249) — Sherpa background and manual recognition

- Use the selected Sherpa model for always-on and push-to-talk speech, including installations without Vosk. Share the offline recognizer, keep optional Vosk wake gating, and retry failed inference with the active Vosk model when available.

## Dashboard 1.50.0 / Native 1.14.0 (79248) — Offline Persian model management

- Import NeMo CTC or RNNT Sherpa-ONNX models from ZIP or folder, manage the selected model and save the preferred speech engine. The always-on microphone loop still uses Vosk in this release.

## Dashboard 1.49.0 / Native 1.13.0 (79247) — Import Silero from phone storage

- Android voice settings show the verified Silero source and let users import or remove a private copy. Validate before atomic replacement and reload active listening without restarting the app. No model is required in the APK.

## Native 1.12.0 (79246) — Two-pass offline voice recognition

- Gate speech with optional verified Silero VAD and fall back to the existing mathematical detector. Replay up to five seconds of audio after a wake match; armed follow-up commands bypass the wake decoder.

## Native 1.11.3 (79245) — Optional Silero VAD foundation

- Prepare the official Sherpa ONNX Android AAR and a standalone 16 kHz Silero gate. No activation, model download, or change to the existing Vosk listening loop.

## Dashboard 1.48.3 / Native 1.11.2 (79244) — Continuous voice commands

- Recognize joined default and custom wake prefixes and optional Persian connectors. Reuse the verified command for closed-task dispatch instead of checking the wake word twice.
- Add wake-to-device, group and custom command phrases within the existing Vosk grammar budget.

## Dashboard 1.48.2 — WebView voice persistence

- Save preferences synchronously before a WebView can be dismissed. Ignore older database snapshots on rehydration.
- Merge pre-login voice edits and deletions into the signed-in journal for the same Worker, and restore local commands during offline or no-Worker startup.

## Dashboard 1.48.1 / Native 1.11.1 (79243) — Voice capture fixes

- Apply the new voice defaults once to pre-v16 installs and keep pre-auth edits in a separate local scope.
- Boost distant speech including pre-roll without hardware NS/AGC on raw input. Honor two-step wake commands and allow sticky restart only for opted-in listening.

## Dashboard 1.48.0 / Native 1.11.0 (79242) — Android voice control

- Preserve per-account offline voice edits and deletions across restarts and Worker refreshes. Default to quiet sensitivity, wake phrase «هی خانه» and permission-gated listening.
- Add adaptive PCM gain, restricted Vosk fallback grammar and opt-in exact digital LocalWS commands after task removal. No transcript replay; requires an active session and the same LAN. Removing the task otherwise stops recording.

## Dashboard 1.47.30 — Dashboard module consolidation

- Consolidates account updates, voice preferences, portable layouts and backup decoding. Device commands keep the same transport priority, wire formats and storage keys.
- Dashboard-only PATCH; Native and Android version code are unchanged.

## Dashboard 1.47.28 — Runtime boundary and quality hardening

- Hardens JSON, persisted-preference and shared-personalization boundaries, with explicit guards for malformed snapshots and clearer capability detection.
- Replaces loose and unsafe runtime assumptions with domain-specific predicates and typed contracts across hardware modules, automation scheduling, worker namespaces, request headers and WebAssembly exports.
- Improves the safety of Canvas, dissolve, motion and wire-particle code paths while preserving existing interaction and device contracts.
- Makes the Anti-Slop Oxlint zero-finding gate blocking in CI and aligns changed source files with the repository's pinned Biome formatter.
- Dashboard-only PATCH; the Native version and Android version code remain unchanged.

## Dashboard 1.47.27 — Typography and bidi audit

- Raises every input, textarea and select control to the 16px mobile floor so iOS Safari and the WebView no longer zoom on focus, while desktop keeps the compact scale; long select menus keep a 44px row on phones.
- Stops `select-none` from blocking selection across sortable cards, canvas and workflow canvases, pickers, menus and header actions, keeping it only on drag handles, gesture sliders and decorative stageshow previews.
- Renders UI copy with the typographic ellipsis, opens wrapping helper/error copy to a readable line-height, breaks long MQTT topics and host names inside narrow settings cards, exposes truncated device names through the title attribute, and isolates GPIO values with `<bdi>`.
- Dashboard-only typography and bidi-presentation change; fonts, copy meaning, gesture behaviour and saved data are unchanged.

## Dashboard 1.47.25 — Add Segment and theme contrast audit

- Re-derives the status palette (destructive, success, warning, info) in both appearances so every solid pair, soft surface and Dissolve alias passes WCAG AA from one shared set of tokens instead of duplicated runtime values.
- Gives light-preset accents a measured OKLCH lightness floor that keeps their hue, separates the control border token from decorative separators, and lifts muted text on the lighter Ocean/Forest dark surfaces.
- Marks occupied, recommended, selected, warning and error states in Add Segment with a locked pin, check, star, textual warning prefix and inline field messages; one filled `accent3` action remains per step and focus rings are visible on every wizard control.
- Dashboard-only color and validation-presentation change; segment payloads, pin validation and save behavior remain unchanged.

## Dashboard 1.47.12 — Settings workspace reorganization

- Reorganizes Settings around clearer areas for display/layout, audio and feedback, stability and backup, updates, and Android capabilities; legacy tab aliases continue to resolve to the new destinations.
- Moves Android permission and device details into the Android settings area, restores the offline speech-model manager within Voice Commands for eligible Android users, and places the browser-install fallback with layout settings.
- Dashboard-only information architecture and presentation changes; Native plugins, Android permissions, firmware, and backend contracts remain unchanged.

## Dashboard 1.47.9 — Mobile stability settings

- Stability now groups performance, permissions and backup/sync without a second mobile frame. Permission and backup actions stack on phones, and the Worker form distinguishes the saved endpoint from the editable address.
- The fourth-accent cycle lives with its colors in Appearance. Browser installation lives beside web updates; members without that tab retain the install action or iOS hint without the extra status card. Permission, backup, sync and native behavior are unchanged.

## Dashboard 1.47.8 — Responsive MQTT settings and connection guidance

- Makes the broker presets, status retry, topic copy, and settings actions work cleanly with narrow mobile widths and 44px touch targets; adds a show/hide toggle for Credential passwords.
- Normalizes port digits for dirty-state comparison, distinguishes TLS TCP 8883 from plaintext 1883, clarifies HiveMQ WebSocket port 8884, and moves warning colors to semantic tokens.
- Dashboard-only settings UI and validation feedback; MQTT connection and persistence behavior remain unchanged.

## Dashboard 1.47.7 — Wi-Fi settings mobile and save-state refinement

- Tightens mobile spacing in the saved-network and provisioning access-point editors, makes cancel/save actions equal-width on phones, and gives network names a clear line before their actions.
- Disables network editor actions while cloud persistence is pending, displays the saving state, and generates unique input IDs. Password visibility uses the dashboard icon set; warnings and surfaces use semantic design tokens.
- Dashboard-only Wi-Fi UI and interaction feedback; persisted data and connection behavior are unchanged.

## Dashboard 1.47.6 — Refined mobile condition editor

- Restructures condition and analog-range controls for narrow phones, keeps numeric inputs at 44px+ with 16px mobile text, and raises compact labels and status copy to at least 12px.
- Uses semantic warning colors, the shared icon set, and a dynamically reported analog-range limit; clarifies that HTTP actions and time-range conditions run through the cloud Worker. Rule persistence and execution behavior are unchanged.
- Dashboard-only responsive UI/accessibility update; Native remains unchanged.

## Dashboard 1.47.5 — Compact mobile update and Android settings

- Mobile browsers now have one APK download with architecture selection, an installation guide, and a separate PWA update action. Full checksums stay on the download page.
- Android settings show installed Dashboard and Native versions together, revealing APK details only for an update or error. Launcher, widget, offline voice and update actions use a single RTL column on phones, with full-width touch targets.
- Dashboard/OTA presentation only; Native version, update verification, delivery and hardware behavior are unchanged.

## Native 1.10.6 — Refreshed Android installer with Dashboard 1.47.4

- Rebuilds the universal and ABI-specific Android APKs plus the AAB with the current Dashboard 1.47.4 web bundle for fresh installations. Native bridge, Capacitor plugins and permissions are unchanged.

## Dashboard 1.47.4 — Distinct Dana weights, share previews, and download preview order

- Registers the Dana bundle's real binaries one-to-one with their OS/2 weights: `dana-regular.woff2` (400), `dana-medium.woff2` (500), `dana-demibold.woff2` (600), `dana-bold.woff2` (700), `dana-extrabold.woff2` (800) and `dana-black.woff2` (900). Body copy, `H2`/`H3` and `H1` now use distinct, genuinely shipped weights instead of a synthetic `400–600` / `700–900` range; `font-synthesis-weight: none` no longer rests on a descriptor the bundle cannot honour.
- Routes OpenGraph and Twitter preview images through the GitHub Pages base path (`/Home-Control-Dashboard/icons/pwa-512x512.png` when `GITHUB_PAGES=true`) in the root layout and on the download page, so shared links render the preview image on the live deployment.
- On phones, the Android download page now places the interactive phone preview directly after the main download card and before the FAQ; the desktop two-column layout, column widths, and spacing are unchanged.
- Keeps `DailyIconRuntime` mounted: it synchronizes Android shortcut/widget icons and has no browser-favicon responsibility (that deprecated path was already removed; the persisted `"favicon"` kind remains only for backward-compatible snapshots). OTA logic, APK links, and font-selection behavior are untouched.

## Dashboard 1.47.3 — Turbopack-only builds and repaired Dana font assets

- Fixes both `next/font/local` Dana references to the actual case-sensitive files under `public/Fonts/Dana/`, preventing unresolved font assets during CSS generation.
- Pins development and production build scripts to Turbopack explicitly, removes the Webpack development script, and restores Turbopack graph-based CSS chunking as the single build strategy.
- Dashboard-only build/runtime asset correction; Native remains unchanged.

## Dashboard 1.47.2 — Bundler-aware CSS chunking

- Keeps Turbopack's graph-based CSS chunking while using Next.js' supported default CSS chunking strategy for Webpack builds and the explicit Webpack development command.
- Passes one shared bundler-selection environment flag from the production and Webpack development scripts, avoiding a Next.js configuration validation failure before compilation.
- Dashboard-only build configuration fix; Native remains unchanged.

## Dashboard 1.47.1 — Pinar font paths and reliable production builds

- Fixes Pinar's local font URLs to match the bundled `FA/` and `EN/` asset directories, so selecting Pinar correctly loads its Persian and Latin weights.
- Uses Next.js Webpack for production static exports to avoid the upstream Turbopack CSS static-asset hashing failure; Turbopack remains the default development bundler.
- Dashboard-only change; Native remains unchanged.
## Dashboard 1.47.0 — Unified spacing and proportion system

- Replaces scattered fixed paddings and gaps with one shared scale: `--surface-padding` (`12–14px`) for compact cards, `--surface-padding-lg` (`16–20px`) for main panels and group insets, and `--segment-gap` (`12–14px`) between segment cards, so rhythm is identical from mobile to desktop.
- Enforces the outer-inset rule: the page gutter is now `16px` on phones and fluid `16–20px` from `sm` (plus `12px` at `lg`), while card padding stays at `12–14px` — no inner surface can outrun the page edge, and the workspace no longer starts flush at `12px`. Desktop keeps its wider breathing room, with `lg` adding `12px` on top of the fluid inset.
- Removes every negative-margin compensation around dynamic-height panels (`AutoHeight` wrappers in Workspace, Automations, module drawer, macros, slider style, Wi-Fi and OTA settings), so panel edges align exactly with the tab bar while focus rings keep their breathing room.
- Converts the Android download page, the first-run/onboarding form and the settings color picker to the same fluid tokens (`--page-inset`, `--surface-padding-lg`, `gap-fluid-*`), and turns the workspace color-picker cards into `--surface-padding` surfaces.
- Derives the mobile dock clearance from a single token: `var(--mobile-dock-height)` (`56px`) + the `12px` dock offset + a `16px` safe margin + `env(safe-area-inset-bottom)`, replacing the parallel `6rem`/`6.5rem` literals; the `md` breakpoint keeps its `4.5rem` desktop fallback.
- Adds `tests/spacing-proportion.test.mjs`, which locks the inset ordering (`page gutter ≥ group inset > segment gap ≥ card inset`), the dock-clearance arithmetic, the widened mobile gutter and the absence of negative margins, and documents the scale as a table in `DESIGN.md`.
- Keeps touch targets at `44px` and adds no horizontal overflow at `320px`; no animation or `animationsEnabled` gating changed.
- Dashboard-only change; Native remains unchanged.

## Dashboard 1.46.1 — Unified typographic proportion system

- Adds a single heading ladder across the dashboard: page `H1` 24–32px at weight 700, hero `H1`/`H2` 21–24px, panel `H2` 18–20px, item `H3` 15–16px, group `H4` 14–15px and subgroup `H5` 13–13.5px, all semibold except the two top roles, with line heights inside a tight 1.25–1.35 band so Persian dot placement and descenders never collide.
- Sets body copy to a looser 1.6 leading and introduces a shared vertical rhythm (`--rhythm-1..4`, 1:2:3–4 units) that maps onto the existing fluid spacing scale, keeping heading-to-copy, within-group and between-section gaps proportional instead of ad hoc.
- Keeps `font-synthesis-weight: none` so unavailable weights (for example 800 on Shabnam or Vazir) resolve to the nearest real face instead of being faux-boldened, and documents the per-family weight fallback rules.
- Adds `tests/typography-proportion.test.mjs`, which locks the rhythm ratios, the body leading, the 1.25–1.35 heading band, the per-role weights and the documented size bands; the existing heading audit still enforces one `<h1>`, no skipped levels and no ad-hoc heading sizes.
- Updates `DESIGN.md` with the proportion tables (heading ladder, line-height and spacing multipliers) and the 320px / 44px constraints.

## Dashboard 1.46.0 — Five bundled dashboard fonts

- Replaces the optional webfont list with the five families shipped in `public/Fonts`: Dana (default), Kalameh, Pinar, Shabnam and Vazir. Every real weight of each family is registered locally — Kalameh 300–900, Pinar 500/700 (Persian digits) plus its 300–900 Latin companion, Shabnam and Vazir 100–700 — so no external or Google-hosted font is referenced or selectable anymore.
- Pinar's Persian-digit build leads the stack (`"Pinar FD"`) and its Latin build (`"Pinar"`) follows it, so Latin runs keep Pinar's proportions instead of falling back to Dana.
- The picker in `Settings → شخصی‌سازی ظاهر داشبورد` now lists only the five families with Persian names, a live sample rendered in the candidate family, and the «استفاده از دانا» reset; switching applies immediately and persists in `dashboard_font_family`.
- Adds `font-size-adjust: 0.528` (Dana's ex-height ratio) plus per-family `"kern" 1, "liga" 1, "calt" 1, "rlig" 1` shaping features, and keeps `font-synthesis-weight: none` so headings stay crisp without faux weights; registered weights resolve to the nearest real face (400 body, 500 labels, 600 `H2`/`H3`, 700/800 `H1`).
- Mono readouts (GPIO pins, timers, technical values) remain on `--font-mono` with tabular, slashed-zero figures; `themeStyles.ts` keeps `.font-mono` and `[data-font-preview]` out of the selected-font override.
- Extends `tests/dashboard-fonts.test.mjs` to cover the five-family registry, the absence of external font references, per-family weight coverage, asset existence, and Pinar's Persian/Latin pairing.

## Dashboard 1.45.0 — Custom dashboard fonts with local caching

- Adds a dashboard font picker to `Settings → شخصی‌سازی ظاهر داشبورد`. Dana remains the default; users can switch to the bundled Pinar variants (`pinar` with Persian digits and `pinar-en` with Latin digits) or to the existing optional webfonts, and the choice persists across reloads.
- Loads the bundled Pinar files through the `FontFace` API only when a font is selected. Downloaded binaries are stored in Cache Storage (`dashboard-fonts-v1`) keyed by their resolved asset URL, so later selections and visits reuse the cached bytes instead of downloading the font again; the Google Fonts path is unchanged.
- Resolves local font assets against the current base path so GitHub Pages deployments under `/Home-Control-Dashboard` load them correctly, and deduplicates concurrent loads between the store action and the picker.
- Adds `tests/dashboard-fonts.test.mjs`, covering the font registry, the two Pinar digit variants, weight coverage, and asset existence.
- Dashboard-only change; Native remains unchanged.

## Dashboard 1.44.0 — Mobile module toolbar and softer subsection transitions

- Reflows the Modules workspace toolbar on phones: the five subsection tabs keep the full row and the auxiliary-board action moves to its own row directly below them, while the action stays beside the tabs on desktop. The mobile action remains icon-only with a 44px target and an accessible label.
- Unifies the parts subsection tab accessible name to «زیربخش‌های قطعات» and aligns the caret color of inputs, textareas and editable regions with the primary accent (`--accent3`).
- Adds the standard `AutoHeight` + `Effect` soft transition to Modules and Automations subsection panels; the full-page workflow canvas remains an uninterrupted studio surface. All panel motion honors `animationsEnabled`.
- Gives each accent4 surface its own WCAG-AA foreground token instead of one shared foreground, so light and dark themes and accent cycling keep readable text.
- Merges the duplicated `prefers-contrast: more` border overrides into one block.
- Keeps touch targets at 44px and avoids page-level horizontal overflow at 320px; any tab overflow stays inside the tab strip.
- Dashboard-only change; Native remains unchanged.

## Dashboard 1.43.2 — Restore authenticated sessions after refresh

- Restores an unexpired login after a page refresh without asking for the Worker URL, username, or password again. The saved Worker address is hydrated before authentication status is checked, and the login UI waits while session restoration is in progress.
- Keeps the original bearer token encrypted in the tab session with a non-exportable WebCrypto key, bound to the configured Worker. No raw password is persisted; the Worker remains authoritative and must validate `/me` before protected Cloudflare content is restored.
- Persists only local-vault token digests so local sessions can also be revalidated after refresh. Logout, expiry, revocation, Worker changes, and stale asynchronous responses clear or reject the session.
- If session encryption/storage is unavailable, the session remains memory-only; a temporarily unavailable Worker never grants cached roles or an offline account a Cloudflare session.
- Dashboard-only change; Native remains unchanged.

## Dashboard 1.43.1 — Consistent workspace spacing

- Aligns page edges, headings, forms and loading placeholders across the dashboard. Related controls sit closer together than separate panels, with spacing that scales from phones to desktops.
- Removes extra space left by closed panels and keeps the last controls above the mobile dock, including in landscape.
- Preserves animation quality, device controls, backend contracts and Native behavior.

## Dashboard 1.43.0 — Periodic Hold-Repeat Trigger & Max-Hold Immediate Firing

- Adds periodic hold-repeat triggers for digital inputs (`reqHold <= -100` encoding `-intervalMs`, `100..30000` ms) so actions such as PWM brightness stepping execute repeatedly at the configured interval while holding a button without interfering with discrete `3s`/`5s`/`10s` hold triggers.
- Updates firmware discrete hold scheduling (`RuleEngine::handleInput`) to arm the timer for the largest configured hold duration on that polarity (`3s`, `5s`, or `10s`) and execute it immediately when elapsed instead of waiting for button release.
- Keeps protocol bounds (`MIN_HOLD_REPEAT_INTERVAL_MS`, `MAX_HOLD_REPEAT_INTERVAL_MS`, `DEFAULT_HOLD_REPEAT_INTERVAL_MS`) synchronized across `protocol/`, `Hardware/`, `Database/`, and `Dashboard/`.

## Dashboard 1.42.0 — Temporal Input-Event Condition & Analog Proportional Mapping

- Adds the temporal digital input-event guard condition (`input_event` / `COND_INPUT_EVENT_WITHIN`, `op=9`) so conditional actions can check whether another digital input experienced a target trigger (single-click, double-click, hold 3/5/10s, or state change) within the last `1..3600` seconds.
- Guarantees deterministic execution order when unconditional and conditional actions share a digital trigger: unconditional actions (`conditionCount == 0`) execute first, followed by every conditional action whose guard passes.
- Adds analog range proportional output mapping (`proportionalActions`, ACP `RP` / binary `0x14` `ANALOG_RANGE_FLAG_HAS_PROPORTIONAL`) to linearly map an analog input range `[minValue..maxValue]` to one or more analog/PWM output targets `[outMin..outMax]` (percent or raw, normal or inverted).
- Updates synchronized `protocol/`, `Hardware/` firmware/NVS/unit-tests, and `Database/` rule serialization/validation alongside the Dashboard UI.

## Dashboard 1.41.21 — AssemblyScript sensor-statistics accelerator

- Adds an AssemblyScript WebAssembly kernel for sensor-history count, min/max, average and latest-value statistics in the analytics worker.
- Builds the WASM artifact as part of production builds; if WebAssembly loading or the artifact is unavailable, analytics continue through the existing TypeScript implementation.
- Leaves sensor history records, sampling, device/backend behavior and MQTT/WebSocket contracts unchanged.

## Dashboard 1.41.20 — Free Canvas compositor viewport handoff fix

- Passes a complete camera viewport, including zoom, to spatial-culling preparation and cleanup during compositor pan animations. This fixes the invalid viewport passed by the initial compositor integration, which could produce invalid culling bounds and fail TypeScript validation.
- Applies the repository's Biome formatting to the affected animator and culling code.
- No Native, ESP32, backend, MQTT/WebSocket, or persistence contract changes.

## Dashboard 1.41.19 — Free Canvas compositor-owned camera motion

- Runs eligible pan-only inertia and programmatic camera flights through Web Animations API transform keyframes on the world and grid layers; zoom-changing flights and unsupported cases keep the existing JavaScript fallback.
- Samples the current computed camera matrix when a compositor animation is interrupted, preserving pointer/zoom handoff without snapping back to the animation's starting viewport.
- Pre-reveals a bounded, spatially indexed corridor of nodes before compositor flights and keeps it available through node/size mutations; unusually long paths fall back to the existing frame-synchronous animator.
- Leaves direct pointer tracking, pinch focal zoom, touch no-drift behavior, ESP32, backend, MQTT/WebSocket, persistence, and Native code unchanged.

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
