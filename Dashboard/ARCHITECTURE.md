# Architecture and Engineering Guide

This document is the primary technical guide for contributors and coding agents working on **Home-Control-Dashboard**. It describes the repository as it currently exists; when implementation and documentation disagree, inspect the source and update this guide rather than assuming an undocumented feature exists.

## فهرست راهنما

- [ممیزی قابلیت‌های Capacitor و Android](docs/CAPACITOR-ANDROID-CAPABILITY-AUDIT.md)
- [انتشار Android و OTA](#android-and-ota-releases-2-december-2026)
- [تشخیص خطا در Chrome موبایل](#mobile-chrome-runtime-diagnostics-2-december-2026)
- [راه‌اندازی و هزینه‌های WebView بومی](#android-native-webview-startup-2-december-2026)
- [سیاست سازگاری Android Chrome و موشن](#android-chrome-black-screen-mitigation-2-december-2026)
- [چرخه عمر منابع Dissolve](#dissolve-graphics-resource-lifecycle-2-december-2026)
- [هدف، پشته فناوری و نقشه مخزن](#1-project-purpose)
- [مرزبندی قابلیت‌ها و ارتباط دستگاه](#5-feature-boundaries)
- [جریان داده، وضعیت و قراردادهای ارتباطی](#6-device-communication-and-security-boundaries)
- [سبک‌دهی، خروجی ایستا و محیط توسعه](#8-styling-and-design-system-conventions)
- [فرایند تغییر امن و تصمیم‌های مهندسی](#12-safe-change-procedure-for-coding-agents-ai-first-engineering)
- [تاریخچه بهبودها و تغییرات اخیر](#13-current-engineering-decisions-and-lessons-november-2026)

> این سند راهنمای فنی اصلی است. برای جزئیات تاریخی هر قابلیت، از عنوان همان بخش استفاده کنید؛ وضعیت اجرایی را همیشه با سورس فعلی تطبیق دهید.

---

## Cloudflare Dashboard configuration synchronization (8 December 2026)

- `useCloudflarePush.ts` watches durable configuration fields rather than every mutable segment object. Live output fields (`state`, `analogValue`, and `lastNonZeroValue`) are excluded from the full-configuration change comparison.
- Digital and PWM output state continues through the existing pin-specific `POST /pins/{pin}` and batch `POST /pins/batch` operations. A live pin update never triggers a full `POST /config` snapshot.
- Hardware dispatch and pin-state persistence start independently. Dashboard interactions do not wait for the Cloudflare write before completing the existing hardware dispatch path; the persistence promise remains observed and reports success only after the Worker ACK.
- Successful user-initiated digital, PWM, and grouped pin writes display a database-saved toast only after a positive Worker ACK. Push-mode outputs, non-persisted slider-drag updates, disabled Cloudflare connections, and failed writes do not display a success toast.
- Worker pin state uses an atomic Durable Object storage transaction for read-merge-write. API JSON responses are `no-store`, and CORS preflight responses advertise a bounded browser cache lifetime to avoid repeating OPTIONS for every JSON POST.
- Durable configuration edits are coalesced within the current microtask and persisted immediately after that synchronous update batch. The former fixed 1200ms debounce plus 800ms idle wait is removed. Idle scheduling remains only for the initial signature baseline and browser-local cache writes.
- Full `/config` writes remain appropriate for structural configuration changes (segments, rules, automations, macros, Wi-Fi and MQTT settings). HTTP remains the request/response transport; a new Dashboard WebSocket is not introduced because it would not reduce payload size or solve KV consistency. Add a real-time channel only when server-pushed multi-client synchronization becomes a product requirement.

## Personal preference synchronization (5 December 2026)

- The personal-preferences bridge compares only the preference fields that changed before materializing a snapshot, avoiding per-update object allocation and shallow-entry scans on unrelated IoT state updates.

## Browser-local per-segment personalization (8 December 2026)

- The Modules workspace exposes a third tab, «شخصی‌سازی قطعات», mounted lazily after first selection and kept under React Activity when hidden.
- Each override is stored in `usePreferencesStore.segmentPersonalizations`, keyed by the stable segment id. The preferences persist through the existing browser-local localStorage adapter and are excluded from the IoT store, Cloudflare config, MQTT/WebSocket messages, and ESP32 payloads.
- Every active segment card can receive a subtle mixed background tint and an optional accent border. Analog-output cards can override their slider with one of the existing DashboardSlider variants; `auto` inherits the global slider preference. The compact Canvas slider and regular card slider use the same per-segment choice.
- The editor previews style changes without dispatching hardware commands. Reset removes only the selected segment's override. The hardware segment model, GPIO/ADC/PWM settings, device state, and backend contracts remain unchanged.

## Infinite Canvas viewport ownership (5 December 2026)

- `useCanvasController` treats `viewportRef` as the synchronous source of truth for camera gestures. Pan, zoom, animation and submode-switch paths update the ref directly before React state commits.
- The settings/nodes synchronization Effect must not copy the render-time `viewport` snapshot back into the ref. Node drag updates can trigger renders while an imperative camera gesture has a newer frame, so doing so can restore an older camera position.
- This is a frontend camera-state correction only. Canvas node geometry persistence, segment/group state, ESP32 commands, MQTT/WebSocket payloads and backend contracts are unchanged.

## Canvas text rasterization and viewport transforms (6 December 2026)

- The Home Canvas world plane and individual node positions use 2D `translate()`/`scale()` transforms. Do not force a permanent compositor layer on text-bearing Canvas surfaces with `will-change: transform` or `backface-visibility: hidden`; Chromium can retain a pre-scaled raster and make segment text appear soft at fractional zoom.
- Keep Motion's existing entrance, drag tilt, resize, pan, zoom, inertia and spring choreography. The dot grid may retain its own transform hint because it contains no text-bearing controls. Promote only gesture/animation surfaces that demonstrably need it; do not claim FPS gains without a matched browser trace.

## Canvas node interaction frame ownership (6 December 2026)

- `useCanvasNodeInteractions` keeps node drag/resize geometry in a gesture-scoped draft. The pointer loop coalesces to the latest event once per animation frame and writes the existing node's CSS custom properties directly; it does not publish a new `nodes` map to the Canvas workspace on every frame.
- Cascade group drag uses one fixed-shape position record per affected node. The final immutable node snapshot is merged into the latest `nodesRef` and committed once when the gesture finishes, preserving z-index and other metadata changes that may have occurred during the gesture.
- Resize uses one mutable rectangle draft and updates position/size custom properties during the gesture. Drag/resize still flush the final pointer-up coordinates, retain pointer-id filtering, touch thresholds, multi-touch/blur cancellation, tilt motion, spring feedback, grid snapping, cascade movement and gesture-end persistence.
- `CanvasGroupNode` and `CanvasSegmentNode` render the same committed geometry through `--canvas-node-*` variables. `CanvasWiresLayer` subscribes to a narrow transient-geometry store so SVG endpoints and active particle paths continue following the moving nodes without invalidating the workspace node tree. Resize publishes React state only when the existing compact-layout breakpoints are crossed, keeping responsive content live without frame-by-frame card renders. React remains the owner of committed state; imperative writes are limited to geometry variables and are reconciled by the final state commit. No animation, transition, hit target, UI state, ESP32 command, GPIO rule, MQTT/WebSocket payload or persistence format is changed.
- `CanvasTransientNodeGeometryStore` reuses one fixed-shape rectangle per affected node across pointer frames and mutates only its five numeric geometry fields. The wire-geometry WeakMap validates cached coordinates before reuse, so stable transient object identity never returns stale Bezier paths. Removed nodes and completed gestures still clear stale endpoints; committed node state and persisted geometry remain immutable.

## Segment card presentation and LM35 Gauge (5 December 2026)

- The browser-local `showSegmentSettingsMenus` preference reveals per-segment settings controls and secondary technical details when enabled. When disabled, GPIO and auto-off badges, threshold markers and redundant detail tooltips are hidden; GPIO assignments and persisted segment records remain unchanged.
- Digital input cards retain the primary «فعال»/«غیرفعال» state. PWM output cards retain «روشن»/«خاموش», the percentage and slider without a redundant PWM suffix. Analog-input cards retain the interpreted sensor value and primary bar/gauge; ADC diagnostics, voltage/threshold details and secondary metadata are available only while segment settings menus are enabled. The instant-read action remains available.
- LM35 Gauge presentation uses a per-segment display range with up to four ordered cutoffs. Its title, unit, decimal precision, sweep angles and tick count are also stored in the existing dashboard-side `analogInterpretation` config; normalization bounds these presentation values and remains backward-compatible with older records. Gauge display mode is honored, so selecting text mode no longer forces the dial. The SVG keeps its content aspect ratio inside a compact card body and uses semantic theme tokens only.
- Each analog range rule can select a semantic Gauge tone (accent, success, warning, danger or neutral). When the live raw ADC value enters an enabled configured range, the Gauge arc and indicator adopt that rule's tone immediately. The rule engine remains responsible for automation actions and hysteresis; the Gauge only reflects the current configured range.
- Gauge presentation settings and condition tones are dashboard-side only. They do not modify LM35 conversion/calibration, ADC resolution or sampling settings, MQTT/WebSocket payloads, Cloudflare device configuration, ESP32 firmware contracts or backend behavior.
- These are presentation-only changes. Segment state, ADC/PWM calculations, slider commands, MQTT payloads, persistence and ESP32 firmware contracts are unchanged.

## Optimistic device command dispatch (6 December 2026)

- Digital, PWM, grouped, and sensor-read actions update Dashboard state immediately and dispatch through the existing Local WebSocket JSON or MQTT binary routes.
- Cloudflare pin persistence starts independently from hardware dispatch. The UI does not wait for the database write to complete before the existing hardware dispatch path returns.
- A database-saved success notification is shown only after the Worker confirms persistence for a user-initiated output change. It does not imply ESP32 execution or device acknowledgement.
- No per-card pending indicators, rollback, manual retry actions, or hardware-success notifications are introduced. MQTT connection readiness remains a transport concern.
- Incoming `pin_update` and `state_sync` telemetry continues to update device state, PWM values, timers, and sensor displays.
- MQTT/WebSocket payloads, Cloudflare schemas, GPIO validation, ESP32 firmware, and Native behavior are unchanged.

## Dashboard Select morph interaction (6 December 2026)

- Every dashboard dropdown selector uses the shared `components/ui/select.tsx` implementation. Its trigger and popup share one Motion layout identity: the trigger morphs into the expanded panel and back as a single surface, with the selected value mirrored in the panel header and a staggered option entrance.
- Preserve the shared Select API (`<Select><option /></Select>`), controlled/uncontrolled values, empty-value sentinel, optgroups, disabled options, error descriptions, RTL direction, and Base UI listbox keyboard/focus behavior. Do not introduce native `<select>` or one-off dropdown implementations for ordinary selection fields.
- The morph spring and option entrance use the project's shared reduced-motion preference. When animations are enabled, keep the full morph and stagger; when reduced motion is requested, skip motion without changing selection behavior.

## Mobile auxiliary-board action placement (5 December 2026)

- In `ModulesWorkspace`, the auxiliary ESP board action remains within the «پالایه و ماژول‌ها» workspace. The mobile layout places it below the subsection tabs as a separate row; desktop keeps it inline with the tabs.
- This is a responsive presentation change only. The existing `openAuxNodeModal` store action, auxiliary-node form, persistence, MQTT commands, virtual-segment handling, and ESP32 contracts are unchanged.

## Mobile toast stacking (6 December 2026)

- The global DOM-based toast provider keeps its existing notification state, three-item cap, per-toast timers, dismissal actions, keyboard handling, and polite/assertive live announcements.
- Below the mobile breakpoint, the toast list uses a compact overlapping stack: the newest notification remains nearest the bottom dock and above older cards, while each older card exposes a visible strip behind it. Removing the newest card reveals the next one without replacing or discarding it.
- Desktop keeps the existing separated vertical list. This is a presentation-only CSS/layout change; toast creation, persistence, hardware commands, MQTT/WebSocket payloads, Cloudflare synchronization, and ESP32 behavior are unchanged.

## Current module inventory (4 December 2026)

- Global notifications are owned by `components/dissolve/global-toast-provider.tsx`, mounted from `app/layout.tsx`. The old `ToastNotification.tsx` was a no-op compatibility component and is not part of the active notification path.
- The pre-cleanup Knip graph identified 19 unreferenced files. The obsolete standalone ruler-slider wrapper, icon barrels/unused icons, ReUI IconStack/Scrollspy, obsolete mobile voice button, no-op toast wrapper, unused workflow schematic helpers, old MQTT wizard steps, and dashboard barrel were removed. The active ruler style remains implemented by `DashboardSlider` through Dissolve `RulerPicker`. A subsequent full TypeScript build exposed that `InitialAppLoader` itself had no application consumer but still referenced the deleted Motion loader; the unused `InitialAppLoader` and its three-file private loader chain were therefore removed together. The unused Gooey Radio Group component and its custom-element registration module were also removed together after Knip confirmed no consumer.
- The full Knip audit and production dependency/file audit pass on `main` (4 December 2026): no unused files, dependencies, or exports remain in the full graph.
- `metadata.json` is Google AI Studio host metadata, not a dashboard runtime dependency. Keep `requestFramePermissions` aligned with browser capabilities actually used by the app; leave `majorCapabilities` empty unless a real Gemini API integration and its SDK are added. Browser speech recognition and the Cloudflare Worker do not require `MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API`. `AddSegmentHardwareStep.tsx` is a lazy-loaded wizard entry referenced by `AddSegmentForm`; preserve it and its selector/panel dependencies even though ordinary static imports do not reveal the entry. The ADC high/low fallback constants remain module-private because they are used internally but are not public API.
- Knip CI is an enforcing gate, not a diagnostic-only report. It runs the full audit (`bunx --bun knip@6.50.0 --cache --treat-config-hints-as-errors --treat-tag-hints-as-errors`), the production dependency/file audit (`--production --exclude exports,types`), and a dedicated circular-dependency audit (`--cycles --reporter cycles`). Circular dependencies are configured as errors; the cycle audit intentionally uses Knip's default static-import graph and does not treat deferred dynamic imports as initialization cycles. Both configuration hints and tag hints fail CI. The full audit includes namespace exports and namespace types (`nsExports`, `nsTypes`) in addition to ordinary exports and types. The only targeted `ignoreIssues` exception is the default export of `tools/oxlint/anti-slop/index.ts`: Oxlint loads this plugin entry by its configured file path, outside the static import graph, so the exported plugin is an intentional external contract rather than dead code. Do not broaden this exception or remove the entry export. The `ignoreBinaries: ["cap"]` entry is also intentional: `android:prepare` installs the exact Capacitor CLI and Android platform versions from `package.json` with `--no-save`, keeping native-build-only tooling out of the normal dependency graph while making `cap sync` available to the Android workflow.

## Voice command recognition and semantic matching (6 December 2026)

- Voice command records support an optional `matchingMode` value: `semantic` or `exact`. Existing records without this field default to semantic matching; editing and saving preserves the selected mode. Exact matching normalizes Persian/Arabic character variants, whitespace, diacritics and punctuation but does not apply synonyms or fuzzy matching.
- Semantic matching canonicalizes common Persian command particles and polite verbs, maps equivalent device states (فعال/وصل to روشن; غیرفعال/غیر فعال/قطع to خاموش), and tolerates small ASR spelling errors. It does not collapse opposite states: «پمپ خاموش» cannot execute a command configured as «پمپ روشن».
- Output-segment intents accept state words before or after the equipment name. Short-name fuzzy matches use a lower threshold only for short strings and reject close ties between multiple configured commands or output segments rather than guessing.
- Android recognition selects the on-device SpeechRecognizer on API 31+ when available. If its service cannot be created, the system recognizer is used with offline-only preference disabled so the platform can fall back to its available service. On API 33+, configured command phrases and output names are supplied through `EXTRA_BIASING_STRINGS`. Offline availability is device- and language-dependent; the application does not claim guaranteed offline operation.
- iOS uses the search task hint and supplies configured command phrases and segment names through `contextualStrings`; it requires on-device processing whenever the selected Persian recognizer reports that capability. The browser path remains dependent on the browser's Web Speech implementation and does not receive native vocabulary hints. No external AI/API request is added to the command-matching path.
- Matching only resolves the intended existing voice-command actions or output segment. Macro expansion, GPIO validation, action dispatch, MQTT/WebSocket payloads, persistence and ESP32 firmware contracts remain unchanged.
## Capacitor version policy (3 December 2026)

- `package.json` and `bun.lock` are the single source of truth for `@capacitor/core` and `@capgo/capacitor-updater`. The OTA workflow must consume the locked dependencies from `bun ci`; it must not reinstall hard-coded Capacitor versions after dependency installation. All source-check, bundle-analysis, Pages and release workflows likewise use the same lockfile-installed versions; no workflow may silently downgrade the Capacitor bridge.
- `scripts/install-capacitor-platform.mjs` installs the generated Android platform and CLI at the exact `@capacitor/core` version, and refuses to proceed when the Capacitor App plugin or Capgo updater major does not match the Capacitor major. This prevents a native build from silently mixing incompatible bridge/plugin generations. It also creates the Android platform through Bun when absent, without relying on Unix-only shell directory checks.
- Current compatible line: Capacitor `8.6.3`, `@capacitor/app` `8.1.2`, and Capgo Updater `8.54.2`. Capgo Updater `9.0.1` is now published for Capacitor 9, while `8.54.2` declares a Capacitor 8 peer dependency. Keep this project on the matched v8 line until a coordinated migration is approved: Capacitor 9 requires Node.js 24+, Android Studio `2026.1.4+`, AGP `9.4.1`, Gradle `9.8.2`, Android API 26+, and iOS 16+. Raising minSdk from the current API 24 would drop Android 7/7.1 support. Capacitor Updater v9 also removes the old per-event listeners and changes defaults, so migration must update all Capacitor packages together, review updater API/config changes, regenerate native projects, and validate OTA rollback on representative devices. Do not merge isolated Dependabot major bumps.
- A Capacitor 9 migration is a coordinated native toolchain change, not a package-only bump: Android Studio `2026.1.4+`, AGP `9.4.1`, Gradle `9.8.2`, compile/target SDK `37`, and minimum SDK `26` are required by the current migration guide. The project currently supports Android API `24+`; moving to API 26 would drop Android 7/7.1 devices. Review that support loss explicitly, then migrate the generated Gradle project and validate native permissions, edge-to-edge/safe-area behavior, updater compatibility and rollback before publishing. Keep Capacitor 8 until those prerequisites are resolved.

## Android Release R8 optimization (3 December 2026)

- Capacitor 8.5.4+ supports R8 in Release builds. The generated Android project enables `minifyEnabled true` and uses `proguard-android-optimize.txt`; debug builds remain unchanged. Resource shrinking is intentionally not enabled because resources may be referenced by native APIs and notification presentation.
- `scripts/prepare-android.mjs` adds the Capgo Updater 8.54.2 reflection rules to the generated app-level `proguard-rules.pro`. Capacitor's own consumer rules are supplied by `capacitor-android`; the updater rules preserve its native bridge/reflection entry points without disabling R8 for the rest of the application.
- The Android release workflow requires a non-empty `app/build/outputs/mapping/release/mapping.txt`, hashes it, and stores it alongside the APK in the 90-day fallback artifact. Keep this mapping file with the exact APK for decoding obfuscated native crash traces.
- A successful minified build verifies R8 execution and packaging, not runtime correctness on every device. Validate startup, notifications, permission prompts, OTA download/apply and rollback on representative Android hardware before treating the minified binary as fully field-verified.

## Android and OTA releases (2 December 2026)

- Dashboard releases use immutable `dashboard-vX.Y.Z` tags and publish the static Capacitor-compatible `home-control-ota.zip`; Native releases use independent `native-vX.Y.Z` tags and publish Android APK/AAB artifacts. The parent synchronization workflow creates tags only after successful bidirectional synchronization and canonical version validation. Ordinary pushes to `main` do not publish product artifacts. The separate APK-publication job passes `GITHUB_REPOSITORY` explicitly to `gh release upload`, because that job downloads an artifact without checking out a Git working tree.
- OTA discovery selects the highest stable SemVer `dashboard-vX.Y.Z` release and consumes only its specifically named `home-control-ota.zip`; native Android packages are not included in the OTA payload. Legacy `ota-*` labels are migration compatibility only, not the current release format.
- Per-file OTA delta asset names are path-addressed: the filename hashes the normalized destination path, not the payload bytes. The release manifest separately pins each final payload's SHA-256 and byte size. A retry can therefore encounter an older payload under the same filename; the OTA workflow must compare both GitHub asset size and digest, replace a mismatch only while the release is still a draft, and never mutate a published release. Delta uploads are sequential and paced by two seconds, with bounded exponential backoff for secondary-rate-limit and transient gateway/timeout responses. After an ambiguous response, the workflow checks the asset metadata before retrying. The OTA build job has a longer timeout to accommodate the maximum supported delta asset count without switching to an unsafe upload burst.
- `.github/workflows/release-retention.yml` runs after successful product releases, weekly, or manually. It retains the five newest OTA releases and their matching tags while preserving unrelated manually maintained releases and tags.
- Native code, permissions and Capacitor plugin changes require a separately distributed native APK; OTA remains web assets only. No OTA/backend/device protocol contract is changed.
- **APK certificate verification:** Android Build Tools may report the signer digest as either `Signer #1 certificate SHA-256 digest:` or `V2 Signer: certificate SHA-256 digest:`. The release workflow extracts the suffix after the shared `certificate SHA-256 digest:` label and compares the normalized hexadecimal fingerprint with the pinned persistent JKS certificate; it must not assume a single apksigner output layout.
- **Android download and signing:** the static-export route `app/download/page.tsx` (`/Home-Control-Dashboard/download/` on GitHub Pages) and `AndroidDownloadCard` link to the single universal APK asset in the latest GitHub Release. Every Native release must use the persistent repository JKS configured through the four GitHub Actions secrets and pinned certificate fingerprint. CI must fail before packaging if a secret is missing, the keystore/alias/password is invalid, or the certificate fingerprint differs; generating or falling back to a temporary key is prohibited. The APK and AAB signing certificates are both verified against the pinned fingerprint. Keep the private keystore backed up securely; never commit it or rotate it after distribution. A 90-day Actions artifact is retained as a fallback if Release asset publishing is blocked.

- **CPU package audit and release simplification (4 December 2026):** the published build artifact from workflow run `47282339918` was inspected directly. `Home-Control-Dashboard.apk`, `Home-Control-Dashboard-arm64-v8a.apk`, `Home-Control-Dashboard-armeabi-v7a.apk` and `Home-Control-Dashboard-x86_64.apk` were each exactly `3,752,653` bytes with the same SHA-256 (`a497e0283cc0ad57ffdfc5f2ce24e3bce2ada6dc261a6a745497230ff24b15e4`); none contained a `lib/` native-library entry. The ABI split therefore created four differently named copies, not device-specific binaries. `scripts/prepare-android.mjs` now removes its former project-owned split block, and CI publishes one universal `Home-Control-Dashboard.apk` plus the Play-distribution `Home-Control-Dashboard.aab`. The download UI no longer asks users to choose an ABI. Reintroduce ABI APK splits only when the APK actually packages ABI-specific native libraries and the outputs are verified to differ.
- **OS compatibility is not a separate product variant:** keep the current Capacitor 8 minimum API baseline (`24`, Android 7+) unless a measured plugin/runtime incompatibility requires raising it. Android 9 (API 28) and Android 10 (API 29) are compatibility test targets, not separate APK flavors. CPU ABI splitting is independent of `minSdk`/`targetSdk`; Play App Bundles perform device-targeted APK delivery from one AAB. The universal APK remains available for direct GitHub installation when the ABI is unknown.
- **Release signing:** every Native release requires the persistent JKS configured through the four GitHub Actions secrets and pinned by `docs/android-release-certificate.sha256`. The workflow fails before packaging if a secret is missing, the keystore/alias/password is invalid, or the certificate fingerprint differs; generating or falling back to a temporary key is prohibited. The APK and AAB signatures are both verified against the pinned certificate. Keep an encrypted, recoverable backup of the private keystore outside the repository and never rotate it casually: Android accepts updates only when the signing identity matches the installed app or a valid signing-certificate lineage is supplied. The AAB is an upload artifact for Play Console and is not directly installable; if Play App Signing is enabled, distinguish the upload key from the app-signing key used by Google Play for delivered APKs. See the [Android app-signing guidance](https://developer.android.com/studio/publish/app-signing) and [Play App Signing documentation](https://support.google.com/googleplay/android-developer/answer/9842756).

## Browser performance diagnostics accuracy (5 December 2026)

- The opt-in `window.__dashboardPerf` observer keeps a maximum 1-second-gap / 5-second-duration CLS session window instead of summing every layout shift across the document.
- Event Timing entries are grouped by `interactionId`; the diagnostic worst-interaction estimate uses the longest event in each group and exposes input-delay, processing-duration and presentation-delay subparts. This remains a local in-session approximation, not the official field INP percentile.
- Long Animation Frame attribution now records the worst frame's blocking/work/render/style-layout timing and up to three longest contributing main-thread scripts, including invoker type, function and asset path. Query strings and fragments are excluded from captured script paths; script attribution may be absent for rendering-only work or browser privacy boundaries.
- The interaction grouping cache is capped at 200 recent IDs. `MotionProvider` mounts `usePerfObserver()` exactly once at the root; development starts collection automatically, while production remains opt-in through `?diagnostics=1`, the `dashboard_perf_diagnostics=1` local preference, or an explicit `window.__dashboardPerf.getReport()` call after hydration. `DashboardContainer` does not register a second performance-tier observer; the root provider owns that synchronization. No telemetry, device payload, MQTT contract, or backend behavior is introduced.
- Frame-cadence sampling pauses while the document is hidden and resumes with a fresh timestamp when visible. Background suspension gaps are excluded from dropped-frame calculations, and the visibility listener plus pending animation frame are cleaned up on unmount.

## Mobile Chrome Runtime Diagnostics (2 December 2026)

- ?diagnostics=1 enables an opt-in runtime report for JavaScript errors, unhandled Promise rejections, failed script/stylesheet loads, and React ErrorBoundary catches. The report includes browser/viewport/DPR, online state, and Service Worker control status; it intentionally excludes the configured Cloudflare Worker URL and local configuration data.
- ?bypass-sw=1 is a temporary diagnostic switch. It unregisters only the dashboard Service Worker whose scope matches the current dashboard path and deletes only dashboard-owned CacheStorage entries. If the current document is controlled, it reloads once so the next navigation can be tested without that worker. It does not modify Cloudflare settings, local dashboard preferences, Worker/DB contracts, or ESP32 state.
- Both query switches are opt-in and do not change normal PWA registration or runtime behavior when absent. Use them to distinguish a Service Worker/cache issue from an application runtime/rendering issue on Android Chrome.

## Android WebView profiling workflow (4 December 2026)

- `docs/performance/ANDROID-WEBVIEW-PROFILING.md` defines repeatable battery/memory baselines and adds cold-start, workspace-navigation, MQTT telemetry and motion traces. Use Perfetto for detailed WebView startup/rendering analysis and Android Studio profilers where the platform trace path is unavailable; do not infer FPS gains from APK size, ABI names, or source-level changes.
- The `AndroidDeviceInfoCard` reports Android API, RAM, low-RAM state, supported ABIs, logical CPU cores and the effective visual tier. These diagnostics remain local; the runtime tier follows the user-owned animation preference and does not silently lower visual quality based on hardware.

## Android Native WebView startup (2 December 2026)

- The Android hardware diagnostics bridge reports the actual running process bitness (`Process.is64Bit`) and WebView provider package/version through AndroidX `WebViewCompat.getCurrentWebViewPackage`. The API reads provider metadata without initializing WebView; missing provider metadata remains non-fatal and the Dashboard hides unavailable optional rows.

- The Android platform is generated by Capacitor during `android:prepare`; native customizations therefore live in the tracked `scripts/prepare-android.mjs` generator rather than relying on an untracked local `android/` directory.
- `CapacitorUpdaterBootstrap` is mounted exactly once from `app/layout.tsx`.
- Cloudflare analog-range mapping preserves both ordered edge-specific action arrays (`onEnterActions` / `onExitActions`) and legacy single-action fields. Store types remain permissive for legacy optional fields; MQTT opcode `0x14` remains the active V3 action-batch frame. Keep it out of route-level client entries such as `DashboardClientEntry`; mounting it twice repeats the OTA readiness acknowledgement and legacy Service Worker/cache cleanup.
- `CapacitorUpdaterBootstrap` statically imports only the small Capacitor platform bridge. The larger `@capgo/capacitor-updater` module is dynamically imported only after `Capacitor.isNativePlatform()` succeeds, keeping native OTA code out of the browser's initial client bundle while preserving the single native readiness acknowledgement and cleanup lifecycle.
- The generator idempotently adds the stable AndroidX WebKit 1.16.0 dependency and injects an asynchronous `WebViewCompat.startUpWebView` call into the generated Java `MainActivity` before `BridgeActivity.onCreate()` inflates Capacitor's WebView layout. Startup callbacks release their dedicated background executor; scheduling/startup errors are logged without replacing Capacitor's normal initialization path.
- The generated `<application>` manifest explicitly sets `android:hardwareAccelerated="true"` and rejects any manifest that disables hardware acceleration. Android already defaults this to enabled for the project's API baseline, so this makes the GPU-rendering requirement explicit and guards against accidental software rendering; it does not force per-view hardware layers or blanket `will-change` promotion, which can increase memory pressure.
- The asynchronous WebView startup optimization itself does not create a WebView early, change WebView settings, or alter the existing Capacitor bridge lifecycle. AndroidX WebKit 1.16.0 is stable and supports the project's Android API 24+ baseline.
- The generated Android app registers the project-owned `AndroidRuntimePermissionsPlugin` from `scripts/prepare-android.mjs`. The same local plugin exposes an on-demand, read-only `getDeviceInfo` snapshot for the Stability settings card: Android API/release, manufacturer/model, supported CPU ABIs, total/available RAM and Android low-memory/low-RAM flags. It does not collect device identifiers, request additional permissions, persist the snapshot, or transmit it to the Worker; memory values refresh only when the card is opened or manually refreshed. It requests `POST_NOTIFICATIONS` (Android 13+) and `RECORD_AUDIO` only when the user enables the matching onboarding options; `VIBRATE` is declared for existing haptic feedback. The microphone hardware feature is optional. The generated manifest also explicitly ensures `INTERNET`, `ACCESS_NETWORK_STATE`, `ACCESS_WIFI_STATE`, and `CHANGE_WIFI_MULTICAST_STATE` for the ESP32/Cloudflare connections and native local LAN discovery (`getLocalNetworkInfo`, `discoverLocalEspHosts` via Android `NsdManager` on `_ws._tcp`, and `networkChanged` Wi-Fi callbacks without requiring location permissions). Native permission status is queried from Android rather than inferred from the WebView Notification/Permissions APIs. On Android 13+, the runtime permission state is checked before the app-level notification switch so a fresh install remains `prompt` rather than being mistaken for a permanent denial. Browser consent remains a separate preference record. The Settings permission status card refreshes native/browser permission state when the app regains focus or visibility, so returning from Android Settings updates the displayed state.
- The native bridge exposes an Android notification channel for events received while the app process is active in the background. This is not remote push delivery: reliable notifications after the app is force-stopped or its process is suspended require a separately configured FCM/push transport. No camera, location, broad storage, Bluetooth, or exact-alarm permissions are requested.
- Run `bun run android:prepare` after a fresh clone or platform regeneration; the script is idempotent and is also invoked by the Android CI preparation command. The optimization is a startup scheduling improvement, not a measured startup-time claim; verify on representative physical devices with Android Studio/Perfetto before quantifying impact.

## Native WebView runtime overhead (2 December 2026)

- Browser-only cross-tab synchronization (BroadcastChannel, store subscription and storage listener) is skipped inside Capacitor native runtimes. The persisted workspace display mode is still restored before this guard, so native startup keeps the same persisted UI state without setting up synchronization for sibling browser tabs that cannot share the WebView origin.
- Native app foreground/background transitions are additionally observed through the official `@capacitor/app` `appStateChange` event. The updater bootstrap unregisters only the dashboard's root-scoped `sw.js` registration; unrelated Service Workers on the same WebView origin are left intact. Its local readiness diagnostic timeout is 15 seconds, below the updater's configured 20-second rollback window. The PWA update manager also removes `updatefound` and installing-worker `statechange` listeners on completion or unmount. It feeds the existing page-visibility transition path, so MQTT presence, resume synchronization, wake-lock handling and animation lifecycle continue to share one deduplicated state source; browser visibility/page lifecycle events remain as fallback. The listener is removed on unmount and does not alter MQTT payloads or device command semantics.
- PWA installation prompt listeners and Service Worker registration are browser-only. Native WebViews return before registering beforeinstallprompt / appinstalled listeners; the existing updater bootstrap remains responsible for cleaning up legacy dashboard Service Workers and caches.
- MQTT visibility/resume handling, device state, persistence, and OTA readiness remain unchanged.

## Android Chrome black-screen mitigation (2 December 2026)

- Imperative Canvas/sheet motion in `features/iot/components/canvas/nodeMotion.ts` reads the same `data-dashboard-motion` marker as Motion and Dissolve. It must not independently query OS `prefers-reduced-motion` or read a separate, non-authoritative data attribute; `RuntimeDiagnosticsBootstrap` sets the marker before hydration and `MotionProvider` synchronizes it after hydration.
- Android Chrome keeps ordinary CSS animations/transitions and Motion animations enabled according to the explicit dashboard animation setting; the persisted dashboard choice is authoritative and is not silently overridden by the OS media preference. Route/workspace transitions use the existing DOM-based WAAPI compositor fallback rather than full-screen native View Transition snapshots. The Dissolve provider remains available for destructive-item feedback; global notifications use lightweight DOM rendering and do not create Canvas2D or WebGL grain effects. Native View Transition snapshots remain disabled for route/workspace transitions; the explicitly marked beUI theme reveal is allowed. The compatibility CSS hides only `.dissolve-overlay-webgl` canvases and suppresses native View Transition pseudo-element animation only. Device commands, Worker synchronization, persisted settings and dashboard navigation are unchanged. Other browsers and desktop retain their existing visual effects.
- `?diagnostics=1` is now bootstrapped with a `beforeInteractive` script in the root layout, independently of React hydration. Its plain DOM panel remains available when the React tree fails to hydrate or render and exposes selectable diagnostic text without relying on the Clipboard API.
- The Service Worker extension matchers now correctly recognize dotted file extensions, so public static JS/CSS/media assets are eligible for the intended cache policy. The existing cache limits and Worker/API exclusions remain unchanged.
- The Service Worker stages content-hashed `/_next/static/` chunks using the browser's normal HTTP cache, avoiding a forced second network transfer when those assets were just fetched for the page. Mutable public fonts and shell/manifest/icon precache entries retain forced revalidation. The cache namespace is versioned to `home-control-pwa-v5`; bounded CacheStorage limits and API/MQTT/Worker exclusions remain unchanged.
- The Android Chrome mitigation keeps destructive-item Dissolve feedback on its existing Canvas2D fallback while preventing `WebGLDissolveStage.create()` from allocating its fixed full-viewport WebGL canvas. Global notifications use lightweight DOM rendering and do not create a canvas overlay.

- Active Dissolve choreography now pauses its requestAnimationFrame loop when the document is backgrounded and shifts each time-based burst origin on resume. This preserves the complete animation timeline without spending background frames; idle stages still release immediately when hidden. The pause does not alter animation preferences, frame rate, visual output, or device/backend behavior.
- The hidden-page CSS policy also removes explicit `will-change: transform` promotion hints from the marquee and active node-spark layers while their infinite animations are paused. This lets the browser reclaim compositor/GPU layer memory where possible; foreground animation styles and visual timing remain unchanged.
- Active workflow delay/hold timers use absolute wall-clock deadlines, so countdowns do not drift when Android throttles JavaScript timers. The one-second UI ticker is stopped while hidden and replaced by a single timeout for the next actual deadline; due workflow actions are reconciled when that deadline callback runs or immediately on foreground resume. Schedule-trigger polling remains active to preserve existing automation behavior. This reduces recurring hidden-page timer wakeups without pausing workflow deadlines or changing device commands.
- Desktop WebGL Dissolve now treats context loss as a permanent failure for that stage instance: it does not request restoration unless it can rebuild the invalidated GPU resources. The lost WebGL overlay is hidden immediately and the existing shared Canvas2D overlay continues rendering the same grain bursts; subsequent bursts also stay on Canvas2D. This avoids marking invalid shader/program/VAO/buffer handles as ready after a browser GPU reset.

## Dissolve graphics resource lifecycle (2 December 2026)

- The root `DissolveProvider` owns the lifetime of the shared rendering stage. In addition to full cleanup on unmount, the engine keeps its 2D `overlay` (`0×0`), `goo`, and `flap` backing stores shrunk when idle, allocates them strictly on demand for 2D/fallback bursts, caps full-viewport stage backing stores at `Math.min(2, getDisplayDpr())`, uses `powerPreference: "default"`, zeros per-burst `tinted` canvases immediately on burst completion/cancel, and automatically disposes the entire idle WebGL2/Canvas2D stage after 4.5s of inactivity (or immediately when the tab becomes hidden).
- `WebGLDissolveStage.dispose()` deletes its VAO, static quad buffer, instance buffer and linked program when the context is valid, then explicitly loses the no-longer-needed context. Context-loss fallback behavior remains unchanged: Canvas2D continues rendering the burst without trying to reuse invalid GPU handles.
- The engine remains reusable after idle disposal or provider remount: disposal resets the shared stage reference, and the next burst creates a fresh stage transparently. The WebGL2 grain upload submits only the active `Float32Array` range through the native `bufferSubData` offset/length overload, avoiding a temporary `subarray()` view allocation on every rendered frame without changing instance data or draw count. No device, Worker, MQTT, persistence or animation-preference contract changes.

## 1. Project purpose

Home-Control-Dashboard is a browser-based control and configuration dashboard for ESP32-based home automation. Its UI is built with Next.js and React, while device communication is handled from the browser through MQTT and WebSocket connections. The repository includes dashboard, IoT, settings, audio, and shared UI modules.

The application is configured for static export in its normal production mode. It is therefore not a conventional Next.js server application: do not assume server routes, server-side persistence, or private server-side access to secrets are available.

## 2. Technology stack

- **Framework:** Next.js 16 App Router
- **UI:** React 19.3 and TypeScript 7 (the test loader uses the official TypeScript 6 compatibility package for the legacy JavaScript compiler API)
- **Styling:** Tailwind CSS v4, PostCSS, and CSS custom properties
- **Motion:** `motion`; the root `MotionProvider` applies the persisted preference through `MotionConfig` and loads async `LazyMotion` with `domMax` (without `strict`, because `@animate-ui/react/icons` internally uses `motion.create` inside its `Slot` wrapper, while all first-party animated components use lightweight `m.*`). Keep the existing `motion/react` imports unless a same-environment Turbopack comparison proves `motion/react-m` reduces the initial client graph; the 18 Nov 2026 trial was reverted after the homepage graph grew by 10,134 compressed bytes. Explicit conditional motion in shared primitives uses `components/motion/use-dashboard-reduced-motion.ts` to follow the persisted dashboard animation setting as the authoritative motion preference; reusable animation components must use this shared hook rather than reading the OS preference. Derived `MotionValue`s use range-mapped `useTransform(val, inRange, outRange)` or zero-arg reactive `useTransform(() => ...)` getters (never deprecated callback/array forms), reusable `layoutId` indicators scope per instance via `useId()`, and `AnimatePresence` children keep explicit keys with `relative` parents + forwarded refs for `mode="popLayout"`.
- **Client state:** Zustand
- **Drag and drop:** `@dnd-kit/react` with the DOM sensor adapters from `@dnd-kit/dom`; the sortable hook is imported only by the dynamically loaded Grid workspace; Trellis and Canvas do not statically import it
- **Device messaging:** `mqtt` (MQTT over WebSocket where supported)
- **Forms and validation dependencies:** React Hook Form resolver integration and Zod; use them where the relevant feature already follows this pattern
- **Linting and formatting:** Biome is the required lint/format baseline; Oxlint plus the repository's vendored Anti-Slop plugin is available as a separate diagnostic (`bun run lint:ox`) while its findings are triaged.
- **Language/tooling:** TypeScript 7
- **Package manager:** Bun (`bun.lock` is the committed dependency lockfile)
- **Bundler:** Turbopack is used for development and production builds. The `dev:webpack` script remains available for the AI Studio workflow that disables file watching through the custom Webpack configuration.
- **React optimization:** React Compiler is enabled in `next.config.ts` for production builds (`!isDevServer`, `compilationMode: "infer"`, `panicThreshold: "none"`, skipped in `next dev` so Turbopack stays on native SWC and avoids multi-worker Babel cold-start timeouts); avoid adding manual memoization without profiling or a specific correctness reason. Production builds also enable SWC `removeConsole` (retaining `error`/`warn`), `poweredByHeader: false`, `experimental.inlineCss: false` (retain cacheable external CSS and avoid duplicating the stylesheet in static-export RSC flight scripts), `experimental.cssChunking: "graph"`, `experimental.scrollRestoration`, `experimental.optimizeServerReact`, and Turbopack DCE/tree-shaking/chunking flags (`turbopackRemoveUnusedImports`, `turbopackRemoveUnusedExports`, `turbopackCrossModuleConstants`, `turbopackCjsTreeShaking`, `turbopackCjsScopeHoisting`, `turbopackGc`, `turbopackChunking`).
- **Package import optimization & modern target:** `next.config.ts` optimizes imports for installed packages (`@animate-ui/react`, `@base-ui/react`, `@danfessler/trellis`, `@danfessler/trellis-react`, `@dnd-kit/dom`, `@dnd-kit/react`, `motion`, `zustand`); Next.js already optimizes `lucide-react` by default. `package.json` defines an evergreen `browserslist` aligned with Tailwind CSS v4 (`chrome >= 111`, `edge >= 111`, `safari >= 16.4`, `ios_saf >= 16.4`, `firefox >= 113`) and `tsconfig.json` enforces `"strict": true` targeting `ES2022`.
- **Native transitions:** Route transitions (`app/layout.tsx`) and top-level workspace switching (`DashboardWorkspace.tsx` across `home` / `modules` / `automations` / `settings`) use Animate UI's `PageTransition` primitive (`components/animate-ui/primitives/effects/page-transition.tsx`) with directional RTL-aware effects and dynamic `view-transition-name` isolation from `ThemeToggle`. Browsers outside the Android Chrome compatibility path use dual-layer native `document.startViewTransition` snapshots with scoped keyframes (`styles/view-transitions.css`, 320ms `flow`); Android Chrome and unsupported browsers use the matching DOM-based WAAPI `Element.animate()` compositor fallback without remounting children. ThemeToggle retains the native beUI reveal on Android Chrome through a narrowly scoped compatibility exception. Idle containers stay free of `transform-gpu`, and `WorkspaceSection` is prefetched on navigation hover/focus intent (`preloadWorkspaceSection.ts` wired into `VerticalControls` and `MobileDockNav`) rather than unconditionally during Home idle.

The authoritative dependency and command definitions are in `package.json`; do not document scripts or libraries as active unless they exist there.

## 3. Repository map

```text
app/
  layout.tsx             Root document/layout, PWA metadata, and global providers
  manifest.ts            Static Web App Manifest (`manifest.webmanifest`) with basePath support
  page.tsx               Root route entry
  loading.tsx            Route loading UI
  not-found.tsx          Not-found UI
  globals.css            Global styles and design tokens
components/
  MasterHeader.tsx       Desktop right-rail header/layout dispatcher
  MasterHeader/          Desktop header & shared theme/voice/clock subcomponents
  motion/                Shared Motion primitives (`dock.tsx`, `expandable-tabs.tsx`, `expandable-tabs-layout.ts`, `composited-bezier-particle.tsx`, `tabs.tsx`, `text-shimmer.tsx`, `text-reveal.tsx`, `chromatic-text-reveal.tsx`, `text-scramble.tsx`, `text-cascade.tsx`)
  reui/                  ReUI `@reui/emoji-picker`, `@reui/c-emoji-picker-1`, and `DashboardIconPicker`
  ui/                    Shared Base UI / shadcn `base-nova` primitives (`button`, `card`, `checkbox`, `dropdown-menu`, `empty`, `input`, `input-group`, `popover`, `select`, `skeleton`, `tabs`, `textarea`, `time-input`, `toggle-group`, `tooltip`, etc.)
  animate-ui/            Animate UI primitives (`icons/hugeicons/*` and `primitives/effects/{blur,effect,auto-height,page-transition,index}.tsx` with GPU layer hints, View Transitions isolation & reduced-motion/animationsEnabled gating)
  dissolve/              Official Dissolve UI web cores + React wrappers (`engine.ts`, `webgl-stage.ts`, `dust.tsx`, `toggle.core.ts`, `toggle.tsx`, `elastic-slider.core.ts`, `elastic-slider.tsx`, `ruler-picker.core.ts`, `number-ticker.core.ts`, `ruler-picker.tsx`, `progress-steps.core.ts`, `progress-steps.tsx`, `global-toast-provider.tsx`, `theme.css`) plus shared helpers (`kit.ts`, `react.ts`)
  microinteractions/     Zero-dependency `microinteractions.dev` custom-element & React primitives (`hold-confirm`, `text-swap`, `chevron-morph`, `plucked-underline`, `worm-dots`, `faq-panel`, `resize-handle`), RTL-adapted and gated on `data-dashboard-motion="reduced"`
  stageshow/             RTL-adapted Stageshow product-demo primitives (`useStageLoop.ts`, `StagePrimitives.tsx`, `AndroidAppStageshow.tsx` on `/download`, `WelcomeStageshow.tsx` inside `WelcomePortal`, paused off-screen/hidden and gated on `animationsEnabled`)
  AudioInitializer.tsx   Lazy first-gesture Web Audio bootstrap with retry after transient chunk-load failures
features/
  dashboard/
    components/          Dashboard/workspace UI (`layout/MobileDockNav.tsx`, `DashboardHeader.tsx`, `DashboardBreadcrumb.tsx`, `DashboardMain.tsx`)
    context/             Dashboard-scoped context
    hooks/               Dashboard hooks
    index.ts             Feature entry point
  iot/
    components/          Device controls, status and IoT workspace UI
    hooks/               IoT state and behavior hooks
    services/            Communication and device integration
    utils/               IoT-specific utilities
  settings/
    components/          Settings sections and controls
lib/
  audio/                 Online Archive.org ambient audio manager and Web Audio UI sound effects
  gpuLut.ts              Precomputed typed-array LUTs (color/gamma/palette/HSV/wave/easing/physics/trig/wake/decay/cubic-Bezier)
  gpuDisplay.ts          Native display DPR + reactive DPR subscription bus, on-demand refresh-rate/WebGL2 probes (`powerPreference: "default"`), and device-pixel snapping
  perfObserver.ts        Headless runtime PerformanceObserver (LoAF/INP/LCP/CLS on `window.__dashboardPerf`, auto-attached in dev/`?diagnostics=1` or lazily on `getReport()`)
  hooks/use-gpu-display.ts Root DPR observer (mounted in `DashboardContainer`) syncing `--display-dpr` and `data-display-dpr` via `matchMedia` without booting a WebGL2 probe or rAF loop
  hooks/use-pwa.ts       Service Worker registration, `beforeinstallprompt` install hook, and online status
  hooks/use-wake-lock.ts Screen Wake Lock API observer with visibility re-acquisition and a shared in-flight request guard for overlapping Android resume events
  hooks/use-cross-tab-sync.ts BroadcastChannel + storage cross-tab state sync & hydration-safe mode restore
  presets.ts             Shared presets/configuration values
public/                  Static assets (`Fonts/`, `icons/` PWA PNG icons, `sw.js` static Service Worker)
docs/                    Protocol, configuration, dimensional drawings (`docs/dimensional-drawings/`), and reference docs
tools/                   Persistent CLI bridges (`r`, `agent-bridge.py`, `rtk.sh`, `fast-anything.sh`, and vendored `oxlint/` rules)
agents/skills/           Installed agent skills & `SKILLS-GUIDE.md` (including `fast-anything` CLI profiling skill and `stageshow` product-UI illustration skill with `AGENTS.md` guardrails)
.github/workflows/       GitHub Actions automation
.env.example             Environment-variable template; contains placeholders only
next.config.ts           Next.js export and deployment configuration
biome.json               Lint/format rules
package.json             Scripts and dependency manifest
bun.lock                 Reproducible Bun dependency lockfile
tsconfig.json            TypeScript compiler configuration
```

This is a high-level map, not an exhaustive listing. Inspect the relevant directory before adding files; preserve the existing feature boundaries and naming conventions.

## 4. Application entry and shared UI

- `app/layout.tsx` is the root layout. Global CSS belongs in `app/globals.css`; route-level composition belongs in the App Router files.
- `app/page.tsx` is the root route and should stay focused on composing the application rather than accumulating feature implementation.
- `DashboardContainer` mounts `AudioInitializer` so the Web Audio UI-sound module (`@/lib/audio`) is imported lazily on the first trusted pointer or keyboard gesture (zero idle audio chunk loading on boot) and unlocks the shared `AudioContext`; ambient music remains opt-in and is never started by this initializer. Mobile haptics use the browser Vibration API and the browser-local `hapticsEnabled` preference; unsupported devices and system vibration restrictions remain platform-controlled.
- `components/` contains UI or providers shared by multiple features. Keep feature-specific behavior inside the owning `features/<feature>/` directory.
- `components/dissolve/elastic-slider.core.ts` & `elastic-slider.tsx` implement the official framework-free Dissolve `ElasticSlider` core and React lifecycle/portal wrapper (thick rounded pill track, left-to-right `--dissolve-primary` fill, transform-only GPU `render()` loop with `will-change`/`backface-visibility` promoted strictly while `[data-active]` is set during drag/settle and clip geometry synced on layout/resize, clip-boundary inversion for label, dual-copy portal icons, and ASCII/Persian `0–9`/`۰–۹` rolling digits, relative finger drag + tap-to-jump, press swell, anchored-end rubber-band overscroll thinning + bouncy spring-back, end/low-step haptics, keyboard support, and the dashboard `animationsEnabled` preference gate). `components/dissolve/ruler-picker.core.ts`, `number-ticker.core.ts`, & `ruler-picker.tsx` implement the official Dissolve Canvas `RulerPicker` + rolling `NumberTicker` odometer (1:1 horizontal pan, rubber-band bounds, O(1) `RULER_DECAY_LUT` momentum decay, LUT-baked `CALM` snap, O(1) `RULER_WAKE_LUT` speed-reactive wake stretch near the center needle, live native DPR via `getDisplayDpr()` + `onDisplayChange`, active-only `[data-dragging]` layer promotion and canvas zeroing on destroy, cached digit width/opacity writes + `snapToDevicePixel()` in `NumberTicker`, wheel/trackpad/keyboard `Arrow`/`Shift+Arrow`/`PageUp`/`PageDown`/`Home`/`End` controls, WCAG `outline` focus ring, compact-height geometry adaptation, cached canvas font + shared `resolveTokenColor`, controlled-drag feedback guard, and the dashboard `animationsEnabled` preference gate). Integrated into `DashboardSlider` (`"ruler"` variant for Auto-Off timers & global Appearance switching in `SliderStyleSection`) and `WeatherConditionFields` (`-20..60 °C`, `0.5 °C` step temperature threshold ruler).
- `components/dissolve/` owns copied, source-controlled official `dissolve-ui` web components sharing `kit.ts`, `react.ts`, `engine.ts`, `webgl-stage.ts`, and `theme.css`. `kit.ts` provides pre-baked `createBezierLut` easing (`CALM`, `SPLIT`, `FLOW`), a singleton rAF-coalesced `onThemeChange` watcher, live `onDisplayChange` DPR reactivity, native-DPR `capture()` (`getDisplayDpr()` up to 4x), and shared `resolveCssColor` / `resolveTokenColor` helpers so nested CSS custom properties (`var(--accent3)`, `color-mix()`) always paint accurately; `react.ts` skips redundant frame-1 `update()` calls and suppresses portal state re-renders for non-portal cores (`{ portal?: boolean }`). `engine.ts` + `webgl-stage.ts` pair the official Dissolve grain engine (`play()`, `morph()`, `snapshot()`, `cancelAll()`, `MAX_GRAINS = 6000`, `dust` and 15 other presets) with an on-demand **WebGL2 instanced GPU/VRAM stage** (`gl.drawArraysInstanced`, `powerPreference: "default"`, `desynchronized: true`, persistent `DYNAMIC_DRAW` instance VBO, once-per-burst VRAM `TEXTURE_2D` uploads with immediate texture/tinted-canvas disposal on finish/cancel, automatic idle stage disposal after 4.5s or tab hide, and O(1) `TRIG_UNIT_LUT`/`SIN_PI_LUT` trig math) rendering up to 6,000 grains in 1 GPU draw call per burst at up to `2x` DPR, while lazily sizing its Canvas 2D fallback only when `goo`/`post`/custom-draw bursts or non-WebGL2 environments execute. `dust.tsx` provides root `<DissolveProvider>` (mounted once in `app/layout.tsx`, gating bursts on the explicit dashboard `animationsEnabled` preference), imperative `dissolveElement()`, and the `useDissolve()` hook (`{ ref, dissolving, dissolve, cancel, reset }`, defaulting to `{ preset: "dust", grain: 3, duration: 1500 }`), wired into destructive card/item removals (`SortableSegmentCard`, `SortableGroup`, `SegmentList`, `AutomationList`, `VoiceCommandCard`, `WifiNetworkCard`). `toast.tsx` implements a lightweight DOM-based `ToastProvider`/`useToast` stack (bottom-right, z-index 120, mobile dock and safe-area clearance, max 3 compact cards, semantic status icon and tone, explicit close/action buttons, Escape dismissal, hover/focus timer pause, persistent errors and action toasts, stable polite/assertive live regions, RTL and dashboard motion preference support). It does not load canvas snapshots, particle effects or the WebGL overlay. `GlobalToastProvider` exposes it app-wide and bridges legacy `showToast(message, type)` calls without mounting a duplicate toast component in `DashboardContainer`). `toggle.core.ts` & `toggle.tsx` adapt the official Dissolve grain engine to the dashboard's concentric rounded-square switch geometry (`xs` `36×20`, `sm`/`md` `44×24`, `lg` `50×28`, `500ms` grain flight sharing module-level per-size `Float32Array` grain geometry caches across all toggle instances, allocating per-instance flight buffers and `<=2x` DPR canvas backing stores strictly while `[data-flying]` is active and releasing the canvas back to `0×0` on settle/destroy, using `lookupSinPi` + live theme RGB resolution via `resolveCssColor` + monochrome opposite-polarity rim contrast), exporting both standalone swipeable `Toggle` and non-interactive `GrainToggleEffect` used across all 12 dashboard switch surfaces (`CardFooter`, Stability toggles, `AudioToggleButton`, `AnalogRangeRuleCard`, `AutomationList`, `WorkflowHeaderBar`, `WorkflowNodeBodies`, and `PermissionsOnboardingModal`). Keep `kit.ts`, `engine.ts`, `webgl-stage.ts`, and `react.ts` shared rather than duplicating canvas/mount helpers.
- `components/MasterHeader.tsx` and `components/MasterHeader/` implement the desktop right-rail header system (`md:` and above).
- `components/MasterHeader/ProfileWidget/` adds the local user-profile entry to the desktop sidebar footer beside `ClockWidget`. Clicking it selects the in-dashboard `profile` workspace view through `activeWorkspaceView`; it does not create a route, open a body portal, or replace the dashboard shell. `ProfileWorkspace.tsx` renders the editor inside the existing `DashboardWorkspace` / `PageTransition` surface. Profile metadata is persisted in the browser-only `usePreferencesStore`; the avatar is validated, resized to at most 512px, compressed below 220 KiB, and stored as a data URL in that same local preferences snapshot. It never enters `useIoTStore` configuration, Cloudflare, MQTT/WebSocket messages, or ESP32 payloads. This is a local personalization profile, not an authenticated account or authorization boundary.
- `components/motion/{dock.tsx,expandable-tabs.tsx,expandable-tabs-layout.ts}` and `features/dashboard/components/layout/MobileDockNav.tsx` implement the mobile-only (`< md`) floating bottom Dock with upward-expanding panels and integrated press-and-hold voice control. Before changing navigation or header positioning, inspect both desktop and mobile layout owners.
- `components/ui/{select,checkbox,time-input,tooltip,input,textarea}.tsx` provide shared, dashboard-themed form and overlay primitives built on `@base-ui/react` (`select`, `checkbox`, `popover`, `tooltip`) so every dropdown, checkbox, 24-hour time picker (with `aria-pressed` state and `focus-visible` rings across all hour/minute/preset buttons), and tooltip across forms, cards, pickers, modals, and Workflow Studio renders with dashboard tokens instead of native browser control chrome or native HTML `title` tooltips (`TooltipContent` runs at `z-[150]` with explicit `dir="rtl"`, and `Select` strips native `title` passthrough).
- `components/animate-ui/primitives/effects/{blur,effect,auto-height,page-transition,index}.tsx` expose the project's canonical full-fidelity, GPU-optimized Animate UI motion primitives (`Blur`, `Blurs`, `Effect`, `Effects`, `AutoHeight`, `PageTransition`, `PageTransitionShared`), gated solely on the explicit dashboard `animationsEnabled` preference:
  - **Page & view transitions (`PageTransition` / `PageTransitionShared`):** Root route wrapper in `app/layout.tsx` (`fade`, `260ms`) and directional RTL-aware dual-layer View Transitions in `DashboardWorkspace.tsx` (`flow`, `320ms`, full `fade`/`slide`/`push`/`zoom`/`iris`/`wipe`/`bands`/`stack`/`flow`/`chop`/`random` catalog in `styles/view-transitions.css`). Idle containers stay free of `transform-gpu` (preventing full-document VRAM bloat and preserving `position: fixed` descendants), `view-transition-name` scopes dynamically away from `ThemeToggle`'s `data-beui-vt`, and unsupported browsers seamlessly fall back to a matching pre-paint imperative WAAPI (`Element.animate()`, `280ms`) entrance with automatic `willChange` cleanup and zero child remounts.
  - **Zero-reflow dynamic-height containers (`AutoHeight`):** Observes the inner `flow-root` content wrapper via `ResizeObserver` and keeps `overflow: clip` + `contain: layout style` only during native DPR-snapped height transitions. Presence-driven panels can opt into a coalesced, one-frame content-mutation remeasurement after child nodes mount or leave; nested `AutoHeight` transitions emit one bubbling settle event so ancestors remeasure after the child releases its temporary height instead of waiting for a later viewport resize/zoom. The Add Component wizard opts into this path for its `AnimatePresence mode="wait"` step swaps. Existing transition timing and full-fidelity motion remain unchanged.
  - **Full-fidelity off-main-thread GPU `Blur`/`Blurs` & `Effect`/`Effects`:** Built directly on `LazyMotion`-compatible `m.div` (eliminating `@animate-ui/react`'s heavy `motion.div`, per-instance `<ReducedMotionConfig>`, idle `IntersectionObserver`, and JS spring frames) without sacrificing visual depth: `Blur` defaults to `8px` over `0.34s` `EASE_OUT`, `Effect` defaults to `18px` slide / `8px` blur / `0.32s` `EASE_OUT`, both run off-main-thread GPU WAAPI tweens, mount `IntersectionObserver` only when `inView={true}`, release `filter: none` + `willChange: auto` immediately via `transitionEnd`, and cap stagger budgets cleanly (`450ms`/`480ms`). Used on `WelcomePortal`, `WorkspaceSection` (`<h1>` `Blur` + `SettingsWorkspace` tab `Effect`), `SliderStyleSection`, `OtaSection`, `AutomationForm`, and empty states; high-frequency IoT control tiles, Canvas workspace, and Workflow Studio nodes stay wrapper-free and instantaneous.
- `components/microinteractions/` provides zero-dependency UI microinteraction primitives sourced from `microinteractions.dev` with exact tuned timings/thresholds, RTL support, and `data-dashboard-motion="reduced"` gating: `HoldConfirmButton` (1,200ms press-and-hold confirmation replacing `window.confirm` in `OtaSection` and `PwaUpdateManager`, with `[data-hold-progress]` exempted from instant reduced-motion collapse so the hold timer stays truthful), `TextSwapLabel` (`AndroidDownloadCard`, `BackupRestoreSection`), `ChevronMorphIcon` (`AddSegmentFormActions`, `AutomationForm`, `/download` back link), `PluckedLink`/`PluckedNextLink` (`OtaSection` release link, `/download` back link), `TabIndicator` (`WorkspaceSection` `MobileSubsectionTabs` preserving React 19.3 `<Activity>` panels), `WormDots` (`WelcomePortal` overview carousel driving `WelcomeStageshow`), `FaqPanel` (`/download` Android APK FAQ), and `ResizableSidebar` (desktop `WorkflowStudio` palette split keeping `containerRef` permanently mounted). Additionally, `components/ui/select.tsx` adopts `aligned-select` placement/timings (70ms opacity-only open, 1-frame close, fine-pointer `alignItemWithTrigger`) and `components/motion/range-slider-bubble.tsx` adopts `edge-aware-tooltip` horizontal clamping while keeping its pointer arrow pinned 1:1 to `thumbX`.
- `components/AudioInitializer.tsx` integrates audio initialization with the UI lifecycle.

Avoid introducing duplicate global providers or parallel implementations of existing shared components.

## 5. Feature boundaries

### Dashboard — `features/dashboard/`

Owns the dashboard-level composition and workspace behavior. Its `components/`, `context/`, and `hooks/` directories separate rendering, scoped state/context, and reusable behavior. Keep the feature entry point (`index.ts`) aligned with its public exports.

### IoT — `features/iot/`

Owns ESP32-facing UI and client communication logic.

- `components/` renders device controls, workspace areas, connection/status feedback, and related interactions.
- `hooks/` encapsulates reusable IoT state and operations.
- `services/` contains communication integrations and related service logic.
- `utils/` contains IoT-specific helper functions.
- **Registered segment management UI:** `WorkspaceSection.ModulesWorkspace` owns the Add/List tab navigation and passes the existing tab-switch callback into the presentation-only `modules-drawer/components/SegmentList.tsx` and its presentational `SegmentListItem.tsx`. `SegmentList` owns only ephemeral search/filter state and result composition, while `SegmentListItem` renders a single segment; removal remains delegated to the existing dashboard action. On narrow mobile widths, the delete confirmation is positioned over the card rather than in the row flow, keeping text width and row height stable. Do not move GPIO validation, segment creation, MQTT publishing, persistence or Cloudflare synchronization into this component.
- **Automation creation/editing flow:** `features/iot/components/AutomationsDrawer/components/AutomationForm/` presents the form as three guided steps (trigger, conditions, actions) using the shared Dissolve `ProgressSteps` primitive and the dashboard's existing motion/height primitives. Step navigation and validation state are local presentation concerns; automation draft construction, timer calculation, weather semantics, segment-condition normalization, persistence and enable-state behavior remain in `useAutomationForm.ts` / `AutomationContext.tsx`. Do not move these domain responsibilities into the wizard or change the `Automation` shape, Cloudflare condition evaluation, or action payloads when refining its UI.

Keep transport concerns out of presentational components where practical. Components should call a clear service or hook API rather than independently creating duplicate MQTT clients or subscriptions. Manage connection lifecycle and cleanup carefully; reconnecting, mounting, or changing a screen must not accidentally multiply listeners or publish duplicate commands.

- **Device command contracts (`features/iot/services/ports.ts`):** Application-facing command types are owned by the transport-independent port. MQTT frame encoders consume those contracts and retain legacy type re-exports for source compatibility; the port must never import types from a concrete MQTT adapter. Broker-setting storage failures are diagnostic-only: saved settings fall back to the existing defaults without interrupting MQTT initialization.

Informational MQTT connection and state-message logs are development-only to avoid per-message console overhead in production; warnings and errors remain visible.

- Incoming pin updates are coalesced and applied once per animation frame. Before applying an authoritative full `state_sync`, flush earlier queued pin updates so a delayed frame cannot overwrite the newer snapshot with stale values. A manual flush cancels its pending animation-frame callback before applying the batch.

### Settings — `features/settings/`

Owns settings UI and configuration controls. The current repository groups these under `features/settings/components/`; follow the existing subdivisions found there.

- **Server/client composition boundary:** Keep `app/` pages as Server Components by default. When a server-rendered route needs one interactive Settings component, expose it through a narrow `public/` entry point with `"use client"` and import that entry point directly. Do not import the broad `features/settings` barrel from a Server Component: its unrelated re-exports can pull hook-using Audio/Voice UI and IoT hooks into the server module graph. The download route follows this rule through `public/AndroidDownloadCard.tsx`.

- Stability setting rows use content-driven Base UI Toggle sizing (`h-auto` with a 64px minimum) so multiline labels and descriptions retain their intended internal padding instead of overflowing the primitive's compact default height. Keep editing/validation logic separated from display code when that improves clarity, but avoid creating abstractions for one-off code without a real reuse or testing benefit.

- `features/settings/components/mqtt-section/` owns the MQTT settings interface. `MqttSection` opens with a read-only overview of broker connection state, ESP32 presence, and the active configuration; explicit editing opens the three-step broker/message/review flow. `MqttOverview` treats ESP32 presence as unknown while the broker is disconnected and until the first device status arrives, and displays active Local WebSocket mode when the Capacitor app and ESP32 share a LAN/SoftAP connection (suspending Dashboard MQTT traffic while keeping ESP32's broker standby for remote clients). The MQTT service clears both the received-status marker and the cached MQTT-online flag on broker close/offline/reconnect and before a new connection is accepted, while preserving `isLocal` when Local WebSocket remains connected. The retained ESP32 Status message is authoritative and restores MQTT presence after reconnection. It also exposes a retry action for broker failures. `useMqttConnectionStatus` observes the existing MQTT client events, ignores events from replaced clients, and invokes the existing reconnect service only on explicit retry; `mqttValidation` provides UI-only field validation. Save, reconnect, and Cloudflare persistence remain on the existing service path.

### Shared utilities and audio — `lib/`

- `lib/presets.ts` stores shared preset/configuration values. Keep reusable constants out of individual components when multiple modules depend on them.
- `lib/audio/` contains audio-related implementation. Audio APIs are browser capabilities: guard initialization for browser availability and user-gesture restrictions, avoid creating redundant audio contexts, and clean up resources when appropriate.

## 6. Device communication and security boundaries

The frontend communicates with ESP32 devices and brokers through the transports and adapters implemented under `features/iot/services/`. The older documents `docs/websocket-protocol-esp32.md`, `docs/websocket-protocol-keys-events.md`, and `docs/dashboard-configurations-protocol.md` are historical design notes, not current protocol specifications. For current contracts, inspect the dashboard source together with the [Firmware repository](https://github.com/KavehAhangar051/Home-Control-Hardwar-Codes) and [Cloudflare Worker repository](https://github.com/KavehAhangar051/Home-Control-DB); verify both sides before changing any payload, topic, persistence, or hardware behavior.

Before changing message names, payload formats, pin identifiers, configuration keys, or connection fallback behavior:

1. Read the relevant protocol document.
2. Trace the existing publisher/subscriber or socket service implementation.
3. Keep payload shape and event names compatible with firmware and any existing dashboard configuration.
4. Handle unavailable brokers/devices and malformed or missing data without leaving the UI in a misleading state.
5. Ensure subscriptions and event handlers are removed when no longer needed.

A browser-delivered static app cannot keep secrets confidential. Never put private broker credentials, API keys, tokens, or personal network credentials into committed frontend code or public environment variables. `.env.example` must contain placeholders, not real secrets. Browser MQTT/WebSocket endpoints and any values shipped to the client should be treated as public. Do not use a private server-only environment variable in client code expecting it to be hidden.

**IoT dispatch, acknowledgement, and persistence outcomes (8 December 2026):** `IDeviceSyncPort` keeps transport choice behind `LiveDeviceSyncAdapter`. For normal commands, a true result means only that the browser Local WebSocket send call completed or MQTT.js accepted the publish call; the MQTT publish callback/PUBACK is not awaited, and neither result proves that the ESP32 applied the command. Firmware `command_ack` is emitted after an actual pin-state change, while `pin_update` and `state_sync` carry observed state; Dashboard deliberately does not mutate pin state from `command_ack`. MQTT QoS 1 is at-least-once and may redeliver, so state-setting commands and firmware handling must remain safe under duplicates. Cloudflare Worker acknowledgement is a separate persistence result. Batch persistence fans out to independent per-pin Durable Objects and is not atomic across the full batch; a failed batch may have partially persisted. Keep UI notifications explicit about which outcome failed.

**Untrusted transport and local tooling boundaries:** Local WebSocket JSON is untrusted even on a private ESP32 LAN. Normalize incoming pin identifiers to the managed numeric range `0..127` before state changes, build pin maps from validated entries using `Object.fromEntries` rather than assigning remote-derived property names, and log aggregate state-sync counts rather than raw device payloads. MQTT topics and ESP32/WebSocket message formats remain unchanged. Service Worker control messages require a same-origin client whose URL is inside the registration scope. Impeccable Live uses a fixed loopback `localhost` host and a validated per-session port for its opt-in development helper; detector messages must come from the current window at the exact page origin. The Brainstorming helper uses a `Map` for cookies, launches the configured executable with `execFile` (never a shell), and creates its stop marker exclusively with no-follow semantics.

## 7. State, data flow, and UI behavior

- Use the existing state owner for each domain. Do not introduce a second source of truth for a setting or device state already managed by a feature hook/store.
- Device controls update optimistically and do not wait for firmware feedback after dispatch. Show transport-send failures and connection errors, while keeping incoming telemetry available for normal live-state and sensor displays.
- Report Worker persistence failures separately from command-dispatch results. A successful Worker acknowledgement confirms durable state persistence only; it does not confirm hardware actuation. A failed multi-pin Worker request may have partially persisted because each pin is stored by a separate Durable Object.
- The dashboard currently has no TanStack Query dependency or global query provider. Keep server-state/cache libraries out unless a concrete remote-cache workflow is introduced.
- Keep components accessible: use semantic elements, labels for controls, keyboard-operable interactions, clear focus states, and status text that does not rely on color alone.
- Preserve responsive behavior and test narrow and wide viewports when modifying layouts.
- Treat the explicit dashboard animation setting as the motion authority: enabled means full motion even when the OS reports `prefers-reduced-motion`; disabled suppresses CSS, Motion, WAAPI, and Dissolve motion. Audio feedback must not be required to understand or complete an action.

## 8. Styling and design-system conventions

- The project uses Tailwind CSS v4 with PostCSS (`@import "tailwindcss" source(none)` with explicit `@source` directories for `app/`, `components/`, `features/`, and `lib/` so `agents/` and `docs/` Markdown files never bloat production CSS). Do not introduce a legacy Tailwind configuration file unless a concrete compatibility need is demonstrated.
- Prefer existing CSS custom properties, theme tokens, and established utility patterns over hard-coded duplicate colors.
- Keep global styles and global tokens in `app/globals.css`; component-specific styling should stay near the owning component unless it is genuinely shared.
- Reuse existing motion and icon dependencies rather than introducing overlapping libraries.
- Preserve the project's Persian-inspired visual identity where already implemented, but prioritize legibility, contrast, predictable controls, and consistent spacing over decorative effects.
- Prefer modern Baseline Web Platform APIs across client code: `AbortSignal.timeout()` with `Error(..., { cause })` for timed fetches (`OtaSection`), non-mutating `Array.prototype.toSorted()` (`emoji-picker`, `lib/resilience`), `Promise.withResolvers()` for deferred handles (`components/dissolve/engine.ts`), atomic `Element.replaceChildren()` for DOM canvas mounting (`spatialSceneEngine.ts`), IME-safe `Enter` guards (`!nativeEvent.isComposing && keyCode !== 229`), `:user-invalid` deferred validation styling, and `@supports not (scrollbar-color: auto)` scoped WebKit scrollbar fallbacks.
- Keep the initial `/` boot bundle lean: keep `experimental.inlineCss: false` in `next.config.ts` (avoiding 3x CSS duplication inside static-export RSC flight scripts), serve all Dana weights as `.woff2`, avoid barrel imports of DnD/MQTT modules on the boot path (`WorkspaceSkeleton`, `usePageVisibility`, `useSegmentUpdates`), lazy-load `dissolve/kit` only when a destructive-item effect requires it, and defer workspace engine preloading and idle MQTT bootstrap until configured devices, broker settings, or the Settings workspace require them.
- Do not impose a rigid 100-line file limit. Split modules when responsibility, complexity, reuse, or testability warrants it—not just to satisfy a line count.

## 9. Static export and deployment

`next.config.ts` selects `output: "export"` when `GITHUB_PAGES=true` or `CAPACITOR_BUILD=true`; otherwise production uses `standalone`, and the development server does not set an output mode. `DISABLE_HMR=true` only disables development file watching; it does not select the production output mode. When `GITHUB_PAGES=true`, the config sets the repository path as `basePath` and `assetPrefix`, and enables trailing slashes for GitHub Pages deployment.

Implications:

- Do not add `app/api/*` routes or rely on a persistent Next.js server in the static production build.
- All client-side endpoints must be reachable from the user's browser and comply with browser mixed-content/CORS/WebSocket restrictions.
- Validate internal links, static assets, and route behavior under the GitHub Pages base path, not only at the domain root.
- The Pages workflow is in `.github/workflows/deploy-pages.yml`. Keep its build output, artifact upload, and deployment configuration aligned with Next.js static export.
- Do not claim deployment is configured successfully merely because a workflow file exists; verify repository Pages settings and the workflow run itself.

The `start` script runs `next start`, which is not the normal way to serve a static export. For a production-export preview, serve the generated `out/` directory with a static file server.

## 10. Environment and generated files

- `.env.example` is the committed template. Copy it to `.env.local` for local development and populate values only when the relevant feature requires them.
- Real `.env*` files, dependency directories, build outputs, logs, and TypeScript build metadata should remain untracked.
- `next-env.d.ts` is a standard Next.js-generated type declaration and may be tracked; do not remove it merely because it is generated.
- `bun.lock` is the authoritative lockfile and must be committed with dependency changes. Keep it synchronized with `package.json` using Bun.
- Do not commit console dumps, local machine state, generated build artifacts, private keys, credentials, or one-off output files.

## 11. Developer workflow

Use Node.js 20.9.0 or newer with Bun, as required by Next.js 16.

```bash
bun install --frozen-lockfile
bun run dev
bun run lint
bun run build
```

Available scripts in `package.json`:

- `bun run dev` — start Next.js development with Turbopack.
- `bun run dev:webpack` — start the legacy Webpack development workflow, including the AI Studio file-watching workaround.
- `bun run build` — create the static production export with Turbopack and pre-compress HTML, CSS, JS, JSON, SVG, and WebManifest assets into `.br` (Brotli q=11) and `.gz` (Gzip level=9) sidecars (`scripts/compress-export.mjs`).
- `bun run serve:static` — run the zero-dependency production static server (`scripts/serve-compressed.mjs`) serving `out/` with `br`/`gzip` content negotiation, `Vary: Accept-Encoding`, and cache headers.
- `bun run analyze` — save a Turbopack bundle-analysis snapshot in `.next/diagnostics/analyze` using Next.js's built-in analyzer (`--output`); pass `--snapshot <name>` to keep named before/after captures.
- `bun run analyze:export` — stream the latest or selected saved analyzer graph as JSON Lines; pass `--snapshot <name>` and redirect stdout when a machine-readable report is needed.
- The `Bundle analysis` GitHub Actions workflow captures named snapshots and uploads the matching JSONL graph plus static analyzer report; it runs on relevant pushes to `main` and supports manual `before`/`after` dispatch; hidden `.next/diagnostics/analyze` files are included in the artifact.
- `bun run start` — run the Next.js server with `compress: true` enabled (use `bun run serve:static` for pre-compressed `out/` static preview).
- `bun run lint` — run the required Biome linting over `app`, `components`, `features`, and `lib`.
- `bun run lint:ox` — run Oxlint and the repository's custom Anti-Slop rules as a diagnostic report; current legacy findings are not yet a blocking gate.
- `bun run format` — format those source directories in place; review the resulting diff before committing.
- `bun run typecheck` — run TypeScript compiler check (`tsc --noEmit`).
- `bun run test` — run core domain, hardware/MQTT protocol, and Cloudflare/workflow sync tests (`tests/*.test.mjs`). UI, CSS, layout, and throwaway tests are intentionally excluded.
- `bun run bench` — run CodSpeed CPU Simulation benchmarks for MQTT parsing/encoding, workflow evaluation/validation, Cloudflare/ESP config mapping, macros, Canvas interactions, and pin updates. Synchronous workloads use Tinybench `runSync`; async pin updates run separately. `.github/workflows/codspeed.yml` tracks both suites on `main` and pull requests.
- The precompiled workflow evaluator summarizes incoming signals with a compact bitmask rather than allocating a summary object for every visited node; preserve incoming-edge order, no-input defaults, cycle protection, and action/timer semantics when changing this hot path.
- `bun run lint && bun run typecheck && bun run test` — run lint, TypeScript typecheck, and existing core domain tests together.
- `bun run clean` — remove local Next.js/export/build-metadata outputs.

Before submitting a change, run `bun run lint` and `bun run typecheck`; report existing core tests and build results separately when they are run. **Do not write temporary, throwaway, or UI-detail unit tests** (e.g., Tailwind classes, pixel geometry, animation timings, icon loaders, or visual layout assertions). New tests should only be authored when explicitly requested by the project owner for critical domain or hardware protocol logic. Always clean up temporary artifacts and logs before finishing. **Always update relevant documentation (`ARCHITECTURE.md`, `DESIGN.md`, `README.md`, `docs/*`) immediately after code changes** so repository docs remain accurate and trustworthy for future sessions. Run `bun run build` when requested or when a change needs export validation. The repository owner has asked that tests remain available as a report/diagnostic suite rather than becoming a mandatory production-build gate. Do not wait for GitHub Pages deployment to finish development verification. CI workflows should use the latest Ubuntu runner available to the project (`ubuntu-26.04` at the time of this update). Avoid formatting unrelated files or committing generated output.

## 12. Safe change procedure for coding agents (AI-First Engineering)

1. Read this guide and the relevant protocol/design documentation before editing.
2. Inspect the actual source, package scripts, and current GitHub Actions workflow; do not rely on outdated assumptions.
3. Make the smallest cohesive change within the owning feature, keeping module boundaries explicit and contracts strongly typed (no `any` across domain, service, hook, or component boundaries).
4. Preserve TypeScript types, existing public exports, persisted configuration formats, and ESP32 message compatibility.
5. Do **not** author temporary, pointless, or UI-detail tests. Only touch `tests/*.test.mjs` when updating existing core domain/protocol logic or when explicitly requested by the project owner.
6. Check responsive layouts (desktop `md:`+ and mobile `< md`), loading/error states, keyboard access, and transport failure behavior for UI changes.
7. Run `bun run lint`, `bun run typecheck`, and production build checks where available (and clean up any temporary verification files or logs).
8. Review the diff for unrelated formatting, secrets, logs, generated files, or temporary scripts.
9. **Mandatory documentation sync:** Immediately update `ARCHITECTURE.md`, `DESIGN.md`, `README.md`, `docs/TESTING.md`, or protocol docs whenever code changes alter architecture, navigation, scripts, test inventory, or behavior so documentation stays trustworthy.

When uncertain, prefer inspecting existing patterns and protocol documents over inventing new conventions.

## 13. Current engineering decisions and lessons (November 2026)

- The legacy `@dnd-kit/core`, `@dnd-kit/sortable`, and `@dnd-kit/utilities` stack was replaced by `@dnd-kit/react` and `@dnd-kit/dom` (both locked at 0.5.3). Preserve the existing interaction contract: groups reorder independently, segments stay within their owning group, trash targets remove supported items, and pointer activation retains its 5px threshold.
- TypeScript 7 is the project compiler, but the Node test loader needs the JavaScript compiler API. TypeScript 7 does not expose that API; `tests/ts-loader.mjs` therefore imports `@typescript/typescript6` as a compatibility-only test dependency. Do not downgrade the application compiler to solve a test-loader concern.
- React View Transitions are enabled only for workspace-content changes. Zustand remains the source of truth; `useDeferredValue` supplies the deferred render value because external-store mutations cannot reliably be made non-blocking by wrapping the Zustand setter in `startTransition`.
- The View Transition implementation follows the explicit dashboard animation preference. Do not let the OS `prefers-reduced-motion` media query silently override a dashboard setting that the user explicitly enabled.
- Automated browser E2E testing frameworks are excluded from this repository by project policy; the project owner performs hands-on browser verification directly.
- Performance changes follow a measure → identify → change → re-measure workflow. New libraries, memoization, or architectural abstractions are not improvements without evidence.

## 14. Modernization findings and current direction (18 November 2026)

- The broad \`motion/react-m\` import migration was evaluated against the actual Next.js 16.4.6/Turbopack output and reverted. The trial added five homepage client chunks and 10,134 compressed bytes to the homepage client graph. Keep the existing \`motion/react\` imports and async \`LazyMotion\` + \`domMax\` provider unless a new focused experiment demonstrates a real improvement.
- The post-revert analyzer graph reports unchanged Motion package contributions versus the original baseline. This is stronger evidence than assuming that the library's documented generic bundle-size example maps directly to this application's build.
- The DnD hook is owned by the dynamically loaded Grid workspace. The static graph's DnD contribution decreased slightly, but the key intended benefit is avoiding an unnecessary runtime dependency for Trellis/Canvas. Confirm actual chunk requests in a browser before calling that behavior verified.
- Keep MQTT.js behind its existing asynchronous import. Its large source-module contribution is not equivalent to initial JavaScript cost.
- The next optimization cycle targets runtime responsiveness: MQTT message-to-UI latency, Zustand selector/subscription fan-out, workspace switching, workflow/canvas long tasks, and actual browser chunk requests.
- React \`Activity\`, \`useEffectEvent\`, additional memoization, and more code splitting are candidates to evaluate—not mandatory migrations. Adopt them only when a concrete lifecycle or profiling result justifies the change.
- Continue to treat the project as a static-export, browser-first dashboard. Preserve ESP32 protocol compatibility, Cloudflare data formats, persisted settings, accessibility, touch behavior, and the explicit dashboard animation preference.

- Canvas, Trellis, and Grid subscribe to device state at the smallest useful level. Canvas wire activity is selected per pin, while group active counts are selected as derived scalar values; do not reintroduce whole-pinsState subscriptions in workspace parents or group containers, because a single pin update would invalidate unrelated UI.

- High-frequency sheet gestures (pinch zoom, wheel zoom, pan, Canvas node drag/resize, and Workflow Studio node drag/resize) coalesce pointer and gesture deltas through `requestAnimationFrame`, avoid synchronous `localStorage` serialization during active frames via transient state + debounced/gesture-end persistence, and drive transient drag tilt without triggering parent React re-renders.

- **Zoom-invariant PWM sliders:** All interactive slider variants (`range-slider-fluid.tsx`, `range-slider.tsx`, `range-slider-bubble.tsx`, `range-slider-inline.tsx`) drive fill/handle geometry in local unscaled coordinates (`%` transforms or reactive `clientWidth` `MotionValue`s + scale-adjusted pointer deltas) so Canvas `scale3d(zoom)` and node entry springs never distort visual fill or pointer alignment. Range and Inline align their endpoint handle centers with the first/last visible tick; Bubble expands its focusable hit target beyond the track so the 100% endpoint remains draggable.

## 15. 60 FPS rendering, adaptive tiering, and animation quality

- The dashboard renders at native display resolution (`devicePixelRatio` 1x–4x physical backing stores + sub-pixel snapping) and scales cleanly to native refresh rates (`60/90/120/144/165/240/360 Hz`) without an artificial FPS cap.
- `lib/gpuDisplay.ts` & `lib/hooks/use-gpu-display.ts` (`useGpuDisplayObserver`, mounted immediately in `DashboardContainer`) measure native display resolution, DPR, GPU backend (`webgpu`/`webgl2`/`webgl`/`2d`), and display refresh rate via a one-shot 14-frame `requestAnimationFrame` probe (zero idle CPU), expose `--display-dpr`, `--display-fps`, `--display-pixel`, and `data-display-*` / `data-gpu-backend` on `document.documentElement`, and broadcast monitor/DPR changes through `subscribeDisplayDpr()` so all Dissolve/WebGL2/Canvas surfaces re-rasterize immediately at 1:1 physical resolution.
- `lib/gpuLut.ts` centralizes precomputed typed-array Lookup Tables (sRGB gamma/luminance, hex bytes, dark/light theme palettes, HSV→RGB, Gaussian wave crests, cubic easing, frame-rate-independent zoom/inertia/cursor physics decay, `SIN_PI_LUT`, packed `[sin, cos]` `TRIG_UNIT_LUT`, `RULER_WAKE_LUT`, `RULER_DECAY_LUT`, `createBezierLut` pre-baked cubic-Bezier curves, and cubic Bezier Bernstein basis) used by `themeStyles.ts`, `color-picker.tsx`, `range-slider-wave.tsx`, `sheetViewportAnimator.ts`, `use-cursor-listeners.ts`, `composited-bezier-particle.tsx`, and the Dissolve cores (`kit.ts`, `engine.ts`, `toggle.core.ts`, `progress-steps.core.ts`, `ruler-picker.core.ts`).
- `lib/performanceTier.ts` & `lib/hooks/use-performance-tier.ts` are mounted by `components/MotionProvider.tsx`; the layout-effect observer applies the explicit `animationsEnabled` preference to `html[data-perf-tier="full" | "lite"]` before paint, with **zero continuous background rAF polling**. The `lite` tier is active only when the user disables animations. The Android hardware card also displays WebView logical CPU-core count and the effective visual tier for profiling. Hardware diagnostics do not silently downgrade motion or visual quality; all animations, blur/backdrop-blur effects, springs, transforms, and View Transitions remain fully active unless the user explicitly disables animations in Settings → پایداری. The Settings surface retains a fixed 60 FPS target indicator; no 30 FPS mode or frame-rate preference is persisted.
- Hidden tabs (`html[data-page-hidden="true"]` from `usePageVisibility`) pause infinite CSS keyframes (including `.animate-ping`/`.animate-spin`) and active `CompositedBezierParticle` Web Animations through one shared visibility listener, and `lib/audio/index.ts` suspends an unused `AudioContext` (`audioContextManager.suspend()`) whenever backgrounded without ambient playback. `components/motion/composited-bezier-particle.tsx` pre-samples cubic Bezier geometry via the `BEZIER_BASIS_LUT` with keyframe caching and animates equal-distance `translate3d`/opacity keyframes on GPU compositor layers (`will-change: transform, opacity`, `backface-visibility: hidden`). `ThemeToggle` View Transitions, transient floating overlays in `app/globals.css` (dialogs, popovers, dropdowns, drawers, tooltips, selects, ), canvas world/grid/node layers, active sliders (`[data-dissolve="elastic-slider"][data-active="true"]`), active toggles (`[data-dissolve="toggle"][data-flying="true"]`), OTA progress (`scaleX`), `TabsTrigger`, status dots (`CardFooter`, `AnalogOutputBody`), `AddSegmentForm` type cards, and isolated collapse containers (`contain: layout style`) promote active motion onto 3D compositor surfaces (`translate3d`/`scale3d`/`rotate3d`, `backface-visibility: hidden`) without holding permanent VRAM textures on idle cards or switches.
- **Memory & VRAM reclamation (on-demand canvases, scoped layers, isolated chunks):** `components/dissolve/webgl-stage.ts` caps the instanced particle stage at `2x` DPR and exposes `shrinkToIdle()` (`1×1`, `display: none` after `2.5s` idle) and `dispose()` (`WEBGL_lose_context` + VAO/VBO/program deletion after `30s` idle or immediately on tab hide); `components/dissolve/engine.ts` allocates the 2D `overlay` canvas on demand only for 2D/goo/custom bursts, shrinks `overlay`/`goo`/`flap` to `0×0` immediately when idle, and zeros temporary `tinted` canvases per burst; `components/dissolve/toggle.core.ts` shares immutable per-size grain geometry in a module cache (`SHARED_TOGGLE_GEOMETRY`) and sizes each toggle's `<canvas>` only during the `500ms` flip (`0×0` at rest); `spatialSceneEngine.ts` calls `renderer.forceContextLoss()` and zeros its canvas buffer on unmount; `DashboardWorkspace.tsx` imports `WorkspaceSkeleton` directly (isolating `@dnd-kit` out of the initial Home bundle) and replaces eager idle `WorkspaceSection` preloading with intent-based `preloadWorkspaceSection()` triggers on desktop hover/focus (`VerticalControls.tsx`) and mobile Dock panel opens (`MobileDockNav.tsx`); `DashboardDrawers.tsx` unmounts closed `AutomationsDrawer` and `AuxNodeModal` after exit transitions finish; and `components/reui/dashboard-icon-picker.tsx` dynamically imports `CEmojiPicker1` and `LineIconPicker` via `next/dynamic` while unmounting its portal on exit complete.
- **Hot-path reflow elimination & cooperative async scheduling:** `lib/hooks/use-portal-target.ts` + `DashboardMain.tsx` use an O(1) pub/sub portal target registry (`setPortalTarget`) instead of a `document.body` `MutationObserver({ subtree: true })`; `lib/hooks/use-slider.ts`, `components/motion/color-picker.tsx`, and `useSheetViewportGestures.ts` cache bounding rects across active 60–120 Hz drag/pinch/wheel frames to prevent forced synchronous layout; `lib/i18n.tsx` stabilizes inline `labels` by shallow comparison instead of per-render `JSON.stringify`/`JSON.parse`; `persianDateUtils.ts` caches Persian date formatting once per local calendar day; and `lib/asyncScheduler.ts` adds `yieldToMain()` (`scheduler.yield()` with macrotask fallback) alongside `scheduleIdleStorageWrite` across `createUiSlice.ts`, `lib/fonts.ts`, `useTrellisWorkspaceController.ts`, `AmbientManager.ts`, and `buildEspConfig.ts`.
- **Animated custom cursor (`components/custom-cursor/`, `DashboardContainer.tsx`):** the dynamically loaded GPU/LUT-driven SVG cursor is enabled on fine-pointer devices only after first paint and only while dashboard animations are enabled. The native pointer is hidden on the document and Chromium scrollbar parts; the existing thin/accent `.custom-scrollbar` appearance is mirrored while active, and entering the viewport scrollbar gutter does not prematurely restore the OS cursor. Actual viewport exit, window blur, tab hiding, disabling animations, and component cleanup restore it. With animations disabled, native cursor affordances distinguish actionable controls, text entry, dragging, resizing, zooming, and disabled controls.
- **Always-running global shell GPU/VRAM offload:** `components/MasterHeader/ClockWidget/` updates time text and `rotate3d` SVG hands imperatively via refs with zero per-second React re-renders (only re-rendering React on midnight calendar rollover); `app/globals.css` promotes `.animate-pulse`, `.animate-ping`, `.animate-spin`, and `.animate-node-spark*` onto isolated GPU VRAM layers; `app/reui-nova.css` promotes `.cn-tooltip-content` to `scale3d`/`translate3d` GPU layers; `lib/audio/index.ts` detaches global `pointerdown`/`touchstart`/`keydown` unlock listeners once primed (re-attaching only on tab wake); `nodeMotion.ts` uses frame-rate-independent LUT smoothing + 3D `rotate`/`translate`; and always-mounted shell bars (`VerticalHeader`, `DashboardBreadcrumb`, `DashboardMain` footer) and Trellis/form primitives isolate style containment and remove CPU `box-shadow` transitions.
- **Browser platform & standards flags:** `app/layout.tsx` sets `viewport.colorScheme = "dark light"` and `<link rel="preconnect">` for `broker.emqx.io` (without any hardcoded Cloudflare Worker origin); `app/globals.css` registers typed Houdini `@property` rules (`--display-dpr`, `--display-fps`), enables `interpolate-size: allow-keywords`, `overscroll-behavior: none` (`overscroll-y-contain` on `#dashboard-workspace-scroll`), `touch-action: manipulation` on interactive controls, and `@media (prefers-contrast: more)` / `@media (forced-colors: active)` accessibility rules; `lib/asyncScheduler.ts` adds `scheduler.postTask(..., { priority: "background" })` fallback and Page Lifecycle `freeze` storage flushing; `lib/resilience.ts` prefers native C++ `AbortSignal.timeout()`; `features/iot/services/cloudflare/api.ts` uses Fetch Priority (`priority: "high"`) and size-guarded `keepalive: true` on small POST payloads; `usePageVisibility.ts` handles bfcache `pageshow`, Page Lifecycle `resume`, and bfcache-safe `pagehide`; `lib/audio/context.ts` requests `AudioContext({ latencyHint: "interactive" })`; and `lib/gpuDisplay.ts` / `use-gpu-display.ts` expose `data-color-gamut`, `data-dynamic-range`, and `data-webgpu` on `document.documentElement`.
- Preserve the current async `LazyMotion` + `domMax` setup because all 134 Motion calls already import lightweight `m.*` rather than monolithic `motion`, and the broad `motion/react-m` migration increased homepage bundle size in Next.js 16.4.6/Turbopack.
- Follow `docs/performance/60-FPS-STRATEGY.md` for profiling scenarios and acceptance criteria. Record real browser measurements alongside Turbopack snapshots whenever runtime claims are updated.

## 16. Instant boot, subscription isolation, and icon splitting (18 November 2026)

- **Empty-by-default Cloudflare Worker URL & immediate `/config` sync:** `features/iot/services/cloudflare/config.ts` starts with an empty Worker URL (`""`) on first visit (Web, PWA, and Capacitor mobile builds) until the user configures a valid `http:`/`https:` base URL in Settings → پایداری (`CloudflareIntegration.tsx`), persisting it in `localStorage["cloudflare_worker_url"]` (normalized without trailing slashes or duplicate `/config`). Saving a Worker URL persists it locally, clears stale cross-Worker `cached_esp_config`, resets `cloudflareCircuitBreaker` (including on manual refresh/retry via `resetCloudflareCircuitBreaker()`), fast-fails plain `http://` non-loopback URLs on `https:` pages (`isMixedContentWorkerUrl`) with actionable Persian guidance instead of tripping repeated Mixed Content retries, and immediately fetches `GET <workerUrl>/config` (`cache: "no-store"`) to hydrate the dashboard from the remote database instead of overwriting remote KV with empty local state. During `applyEspConfig` (`createConfigSlice.ts`), `groupsOrder` and `selectedGroupFilter` are always reconciled against the groups referenced by synced `segments` and `auxNodes` (preserving browser-local ordering for active groups while adding missing remote groups and pruning stale ones), ensuring synced segments always appear in all workspace views even when `layout.groups_order` is `[]`.
- **Stale-While-Revalidate (SWR) Cloudflare boot:** `FEATURE_FLAGS.configLocalCache` (`lib/featureFlags.ts`) enables instant local hydration from `localStorage.getItem("cached_esp_config")` inside `cloudflareSyncCoordinator.ts` (`executeCloudflareInitSync`) whenever the cached snapshot matches the active Worker URL. Returning sessions hydrate segments, groups, and dashboard customization immediately without waiting on remote Cloudflare latency, preserve cached state (`cache_recovered`) if the background fetch fails or the browser is offline, and keep `cached_esp_config` synchronized via `persistStoreConfigToCloudflare` (`buildEspConfig.ts`). A successful remote refresh atomically replaces the cached snapshot with `localStorage.setItem`; the coordinator checks the write result before showing a success toast, and reports separately when remote data applied but local persistence failed.
- **Root push-watcher isolation:** `useCloudflarePush.ts` observes configuration changes via an effect-scoped `useIoTStore.subscribe(...)` guarded by shallow reference comparison instead of 19 reactive React hook selectors inside root `DashboardProvider`, eliminating root provider re-renders and eager `JSON.stringify` serialization during pin updates, toasts, and unready boot states.
- **Scoped HugeIcon chunk splitting & lazy segment icon loading:** `components/ui/hugeicon-factory.tsx` isolates the shared delegated pointer hover factory while `components/ui/hugeicons-groups/{navigation,shell,media,welcome,controls}.tsx` separate the 6 boot-path navigation/breadcrumb icons (`navigation.tsx`) from heavier shell/workspace and dynamic-view icon groups (`WelcomePortal`, `AudioSection`, `StabilitySection`, `MqttSection`, `WifiSection`, `AutomationsDrawer`). In addition, `features/iot/utils/icons.ts` and `iconRegistry.ts` keep only `Cpu` (`CircuitBoard`) and `Layers` (`Layers01`) static while loading the remaining 53 segment icons on demand and preloading the full catalog when opening `IconPicker`.
- **Tab-wake & network-online MQTT resume:** `features/iot/services/mqtt/init.ts` (`createMqttResumeController`) and `usePageVisibility.ts` trigger immediate reconnect when disconnected or throttled `PRESENCE_ONLINE_FRAME` + `SYNC_REQUEST_FRAME` synchronization (3s cooldown) on tab wake (`visibilitychange`) and `online` recovery. Reconnect requests are independently coalesced per disconnected client for the same cooldown, preventing overlapping native/browser lifecycle signals from repeatedly restarting one MQTT connection; a new client instance can reconnect immediately.
- **Capacitor-to-renderer lifecycle bridge:** `features/iot/hooks/usePageVisibility.ts` publishes `dashboard:pagevisibilitychange` for native `App.pause`/`App.resume`, the `App.appStateChange` fallback, and browser lifecycle changes. The native `pause` event arrives at Android `Activity.onPause`, earlier than `appStateChange`'s `onStop` signal, so `components/dissolve/engine.ts` and hidden-page CSS stop decorative work sooner. `useScreenWakeLockObserver` also releases a held or late-resolving Screen Wake Lock synchronously on this event, before React effect cleanup. Resume shifts active burst start times rather than skipping frames; the animation preference and foreground fidelity remain unchanged.
- **Dialog/menu keyboard polish:** `AutomationsDrawer` (`role="dialog"`, `aria-modal="true"`) and `GroupSettingsMenu` (`useGroupHeaderLayout.ts`) support `Escape` dismissal with focus restoration.

## 17. Mobile floating Dock navigation, header macro selector & UI polish (19 November 2026)

- **Mobile-only floating Dock (`< md`) with Custom Buttons (`macros`) & width clamping:** Desktop (`md:`+) preserves the right-side vertical rail (`DashboardHeader` / `MasterHeader`), desktop header `MacroSidebar`, and bottom footer (`ThemeToggle`) unchanged. On mobile (`< md`), the right rail, desktop footer, `#dashboard-footer-center` portal target, header `WorkspaceViewModeSelector`, header `MacroSidebar`, and standalone floating voice button are replaced by `features/dashboard/components/layout/MobileDockNav.tsx` built on `components/motion/{dock.tsx,expandable-tabs.tsx,expandable-tabs-layout.ts}` (RTL, `LazyMotion` `m.*`, lite-tier aware, `computeMaxActiveTabWidth` clamping for narrow screens). All user custom buttons (`visibleMacros`) mount inside `MobileDockNav` as an upward-expanding `"macros"` Dock tab. The mobile theme toggle appears as a compact 44px touch target in the Home header (`DashboardBreadcrumb.tsx`) and reuses the same persisted `isDark` preference and beUI View Transition controller as the desktop footer; `ColorsSection.tsx` retains theme-transition style selection without duplicating the day/night action.
- **Mobile-first `WorkspaceSection` & Stability card responsiveness:** `DashboardMain` (`p-2.5 pb-24 sm:p-fluid-sm`), `WorkspaceSection` (`px-0 py-1.5 sm:px-4 sm:py-6`, compact `MobileSubsectionTabs` snap-pill bar, and `min-w-0 sm:bezel-shell` around `SettingsWorkspace`, `AddSegmentForm`, `SegmentList`, and `AutomationForm`), and `InlineStabilitySection` (removing its redundant inner bordered/padded box inside `CardContent`) eliminate stacked mobile margins/frames. `AnimationsToggle`, `LowDataToggle`, `HapticsToggle`, `BackupRestoreSection`, and `CloudflareIntegration` use full-width `flex-1 min-w-0` text containers and proper RTL `justify-start` alignment so controls fill narrow viewports cleanly.
- **Desktop header-integrated Macro selector (`MacroSidebar`):** Custom buttons / macros no longer render as a floating strip above the workspace. On desktop (`md:`+), `features/dashboard/components/widgets/MacroSidebar/index.tsx` mounts inside `DashboardBreadcrumb` next to `WorkspaceViewModeSelector` (offering 1-click execution for a single macro or an anchored popover selector for multiple macros) and exports shared `filterVisibleMacros` / `MacroGlyph` helpers reused by `MobileDockNav`.
- **Global notifications (`GlobalToastProvider`):** `app/layout.tsx` mounts `components/dissolve/global-toast-provider.tsx`; it bridges store-level IoT notifications into the lightweight DOM `ToastProvider` and `useToast` lifecycle.
- **Unified active (`1`) input segment styling & submenu icons:** Active input segments now share the same `accent3` active surface tint (`bg-accent3-transparent`), border (`border-accent3`), icon badge (`bg-accent3 text-accent3-foreground`), and Canvas wire/port styling as output segments while displaying a read-only `ورودی` badge. All submenu entries in `features/dashboard/navigation.ts` (`MODULES_TABS`, `AUTOMATIONS_TABS`, `SETTINGS_TABS`) define Lucide icons rendered across desktop sidebar submenus, mobile Dock panels, mobile subsection tabs, and header breadcrumbs.
- **Breadcrumb active leaf hierarchy (`DashboardBreadcrumb.tsx`) & symmetric exit animations:** When a subsection is active, `DashboardBreadcrumb` renders the terminal subsection crumb as the bold active `<BreadcrumbPage>` (`aria-current="page"`, `font-semibold text-sidebar-text`) and keeps the parent section crumb muted (`font-medium text-sidebar-muted`) instead of bolding the parent. Across all expandable accordions, menus, popovers, toasts, banners, and drawers (`VerticalControls.tsx`, `GroupActions.tsx`/`GroupSettingsMenu.tsx`, `SegmentActions.tsx`/`SegmentSettingsMenu.tsx`/`useCardHeaderLayout.ts`, `DashboardDrawers.tsx`/`AutomationsDrawer.tsx`, `TrellisChromeBar.tsx`, `IconPicker.tsx`, `AddSegmentForm.tsx`, `StabilitySection.tsx`, `MacrosSection.tsx`, `LowDataModeBanner.tsx`, `SegmentControls.tsx`, `WorkflowHeaderBar.tsx`, `components/dissolve/toast.tsx`), conditional mounting happens inside `<AnimatePresence>` (for `createPortal(..., document.body)` popovers like `SegmentSettingsMenu`, `<AnimatePresence>` mounts inside the portal while `useCardHeaderLayout` preserves `menuPosition` until exit completes so the menu fades out in-place rather than jumping to `-9999px`), UI exits use shorter `EASE_OUT` curves so dismissals respond immediately without stalling, `PresenceGate` immediately applies `inert` and `pointer-events: none` to exiting overlays/toasts/menus, `Effect`/`Blur` provide default `EASE_OUT` exit animations, accordions avoid `mode="popLayout"`, and reduced-motion/animation toggles are consistently honored.
- **Test & documentation hygiene:** Removed UI-focused and temporary tests (`mobile-dock.test.mjs`, `lazy-icons.test.mjs`, `performance-tier.test.mjs`, `dynamic-retry.test.mjs`, plus UI/CSS/layout/motion/DnD blocks inside `domain-contracts.test.mjs` and `legacy-seams.test.mjs`) and temporary verification artifacts. Repository policy strictly prohibits UI/throwaway tests and browser E2E automation tooling, and requires updating docs immediately after code changes.

## 18. Platform capability upgrades (19 November 2026)

- **React 19.3 (`useEffectEvent`, `<Activity>`, and `ViewTransition` / external-store discipline):**
  - `features/iot/components/sortable-segment-card/hooks/useOptimisticPinState.ts` delegates button actions directly to the existing pin handlers. Zustand updates immediately; there is no per-card pending indicator or dispatch-failure rollback. **Invariant:** Never wrap external Zustand store pin mutations (`onTogglePin` / `onSetPinState`) in React's `startTransition` so high-frequency IoT toggles remain urgent and never interfere with View Transitions. Similarly, `WorkspaceGrid` and `SortableSegmentCard` do not re-render on global `isLoadingIoT` transitions.
  - `useEffectEvent` decouples non-reactive callbacks from `useEffect` subscriptions in `useCloudflarePush.ts`, `MacroSidebar/index.tsx`, `ExpandableTabs`, and `TrellisChromeBar.tsx` (strictly invoked inside `useEffect`, never inside event handlers).
  - `<Activity mode="visible" | "hidden">` in `WorkspaceSection.tsx` preserves in-progress form state when switching between `AddSegmentForm` ↔ `SegmentList` and `AutomationForm` ↔ `AutomationList`, while keeping `WorkflowsCanvasSection` conditionally unmounted when hidden.
- **Zustand 5 (`subscribeWithSelector`, dev-only `devtools`, `persist`):**
  - `features/iot/hooks/useIoTStore.ts` enables `subscribeWithSelector` and dev-only `devtools` (`HomeControlIoTStore`).
  - `useCloudflarePush.ts` subscribes directly via `useIoTStore.subscribe(selectWatchedConfigSlice, ..., { equalityFn: shallow })` instead of manual full-store diffing.
  - `features/iot/hooks/usePreferencesStore.ts` uses Zustand 5 `persist` (`home-control-preferences-v1`), `subscribeWithSelector`, and dev-only `devtools` for strictly browser-local preferences (`hapticsEnabled`, `wakeLockEnabled`, `sliderStyle`, `savedTrellisLayouts`), keeping `EspConfig` / Cloudflare KV payloads 100% unchanged.
- **Motion 14 (`drag` swipe gestures & `LayoutGroup`):**
  - `components/motion/expandable-tabs.tsx` adds a drag grabber and downward swipe-to-dismiss (`drag="y"`) on open Mobile Dock panels.
  - `WorkspaceGrid.tsx` wraps each `ConnectedGroup` inside `<LayoutGroup id="group-layout-...">` to isolate layout projections per group.
- **`@danfessler/trellis` presets & saved layout snapshots:**
  - `features/iot/components/trellis/trellisLayout.ts` adds the `"wall-panel"` preset (`buildWallPanelDocument`: 62%/38% split highlighting the primary room group for wall tablets) and `sanitizeTrellisDocument` (backed by `@danfessler/trellis`'s `sanitize`).
  - `useTrellisWorkspaceController.ts` and `TrellisChromeBar.tsx` allow saving (`ws.getDocument()`), applying (`ws.setDocument(..., { animate: true })`), and deleting named custom workspace layouts persisted in `usePreferencesStore`.
- **Tailwind CSS v4 (`@container` queries):**
  - Named container queries (`@container/group`, `@container/trellis-group`, `@container/workspace`, `@container/settings-card`, `@container/segment`) adapt Grid group columns/headers, Trellis panel tile grids, and Settings/Workspace cards directly to container width rather than viewport width alone.
- **Web Vibration API (`lib/haptics.ts`) & Mobile Web Audio (`lib/audio/{context,effects,index}.ts`):**
  - `lib/haptics.ts` provides safe semantic haptic patterns (`tap`, `toggleOn`, `toggleOff`, `push`, `macro`, `voice`, `success`, `error`) calibrated above AOSP/Motorola vibrator actuation thresholds (`>= 22ms`) with single-pulse fallback if an OEM HAL rejects array waveforms, gated strictly on browser support, visible tab state, and the persisted `hapticsEnabled` preference exposed via `features/settings/components/stability-section/HapticsToggle.tsx` (never silently suppressed by Android reduced-animation / battery-saver flags).
  - `lib/audio/{context,effects,index}.ts` unlock and silently prime the `AudioContext` on early `pointerdown`/`touchstart`/`keydown` gestures (and re-prime after returning from background), schedule synth tones through `runWithContext()` only after `ctx.resume()` resolves to `"running"`, disconnect finished oscillator/gain nodes, and apply mobile-calibrated gain and click duration (`isMobileAudioDevice()`) so MIUI/Redmi speakers do not gate short UI tones while leaving desktop audio unchanged.
- **File System Access API & Web Share API (`lib/fileTransfer.ts`, `configBackupService.ts`, `BackupRestoreSection.tsx`):**
  - `lib/fileTransfer.ts` provides native `showSaveFilePicker` / `showOpenFilePicker` JSON file I/O (with automatic fallback to `<a download>` and `<input type="file">` inside restricted contexts) and `navigator.canShare` / `navigator.share` (`Web Share API` with File attachment or text/clipboard fallback).
  - `features/iot/services/configBackupService.ts` and `features/settings/components/stability-section/BackupRestoreSection.tsx` allow exporting, sharing, and restoring full dashboard backup bundles (`home-control-backup-v1`: `EspConfig` + `usePreferencesStore` Trellis layouts/haptics + `WorkflowStudioState`) as well as standalone `EspConfig` JSON files.
- **Workflow Studio Sub-flows/Grouping, Undo/Redo, Clipboard & JSON I/O (`features/iot/components/workflows/`):**
  - **Sub-flows / Node Grouping (`parentGroupId`, `workflowSubflowHelpers.ts`):** Nodes can be grouped into a `kind === "group"` sub-flow container box via `Ctrl+G`, the header/footer `Boxes`/`Unlink` button, or by dragging and dropping a node inside a group container. Dragging a parent group moves all nested child nodes in lockstep.
  - **Undo / Redo & Copy / Paste / Duplicate (`useWorkflowHistoryAndClipboard.ts`):** Per-workflow bounded undo/redo stack (40 snapshots) covering node/edge creation, deletion, property edits, drag moves, and resizes (`Ctrl+Z`, `Ctrl+Y`, `Ctrl+Shift+Z`), plus node/sub-flow clipboard Copy (`Ctrl+C`), Paste (`Ctrl+V`), Duplicate (`Ctrl+D`), and `Delete`/`Backspace` shortcuts alongside footer toolbar controls.
  - **Workflow JSON Export / Share / Import:** `WorkflowHeaderBar.tsx` and `WorkflowEmptyState.tsx` support exporting individual workflows to `.workflow.json`, sharing via `Web Share API`, and importing workflow JSON files with automatic ID deduplication.
- **PWA, Screen Wake Lock, Cross-Tab Sync, Strict TS, SSG Shell & Runtime Perf Observer:**
  - **PWA (`app/manifest.ts`, `public/sw.js`, `public/icons/`, `lib/hooks/use-pwa.ts`, `PwaInstallCard.tsx`):** Static Web App Manifest (`manifest.webmanifest`) with `basePath` compatibility, anti-aliased `any` (192/512), `maskable` (512), and `apple-touch-icon` (180) PNG icons, zero-dependency static Service Worker with cache-first, bounded font storage (up to 48 same-origin font files) and bounded static-asset storage (up to 160 eligible same-origin assets, preserving precached shell resources), app-shell/chunk caching, and cross-origin MQTT/Worker/audio bypass, and in-app install / iOS Safari Add-to-Home-Screen controls inside Settings → پایداری.
  - **Screen Wake Lock (`lib/hooks/use-wake-lock.ts`, `WakeLockToggle.tsx`):** Persisted `wakeLockEnabled` toggle acquiring `navigator.wakeLock.request("screen")` for wall-mounted tablets and automatically re-acquiring on visibility/focus recovery.
  - **Cross-Tab Live Sync (`lib/hooks/use-cross-tab-sync.ts`):** `BroadcastChannel("home-control-dashboard-sync-v1")` + `storage` event sync keeps theme, accents, font, display mode, and persisted preferences synchronized across open tabs with sender-ID loop guards and hydration-safe post-mount `workspaceDisplayMode` restoration.
  - **Strict TypeScript, SSG Shell, Online-Only Audio & Headless Perf Observer:** `tsconfig.json` runs with `"strict": true`; `DashboardClientEntry.tsx` renders `DashboardShell` directly (removing `ssr: false`) for real static HTML prerendering; `AmbientManager.ts` + `AudioSection.tsx` use online Archive.org tracks exclusively (bundled `06 Dele Divaneh.mp3` removed); and `lib/perfObserver.ts` exposes headless LoAF/INP/LCP/CLS metrics on `window.__dashboardPerf`.
  - **Brotli/Gzip Static Compression & Post-Paint Script Deferral (`scripts/compress-export.mjs`, `scripts/serve-compressed.mjs`, `DeferredPlatformRuntime.tsx`, `DashboardContainer.tsx`):** `next.config.ts` explicitly enables `compress: true` alongside `experimental.inlineCss: false` + `experimental.cssChunking: "graph"` (keeping cacheable external CSS chunks without duplicating the stylesheet inside static-export RSC flight scripts), while `compress-export.mjs` emits `.br` (Brotli q=11) and `.gz` (Gzip level=9) sidecars for `.html`/`.css`/`.js`/`.json`/`.webmanifest`/`.svg`/`.txt` assets in `out/` (served with content negotiation by `serve-compressed.mjs`). Non-critical runtime modules (`DeferredPlatformRuntime` including Service Worker registration + `usePerfObserver`, `ScrollToTopButton`, `LowDataModeBanner`, desktop-only `GroupFilterSelector`, `lib/audio`, `macroEngine.ts`, `mqtt/init.ts`, `otaReleaseService.ts`, and native `@capacitor/app` lifecycle listeners) are dynamically code-split and deferred until after First Paint or first interaction, while `conditionValidation.ts` isolates lightweight rule condition validation from the full macro evaluator.
  - **Unified ReUI Emoji & Icon Picker (`components/reui/{emoji-picker,c-emoji-picker-1,dashboard-icon-picker}.tsx`, `IconPicker.tsx`, `MacrosSection.tsx`):** Adapted ReUI `@reui/emoji-picker` and `@reui/c-emoji-picker-1` onto shadcn `base-nova` primitives (`dropdown-menu`, `popover`, `tabs`, `empty`, `input-group`, `skeleton`, `textarea`) with Persian UI labels and offline `SUGGESTED_EMOJIS` fallback for air-gapped ESP32 networks. Both Modules Drawer segment/group icon selection (`IconPicker.tsx` → `FormDetailsInput.tsx`) and Settings → Custom Buttons (`MacrosSection.tsx`, including `MacroGlyph` preview and optional short custom label input) share `DashboardIconPicker`.

## 19. Token Tooling (`rtk`)

- **`rtk` (Rust Token Killer `v1.2.1`, pinned in `./tools/rtk.sh`) in Lite Mode:** Installed at `/usr/local/bin/rtk` (`awareness.level = "default"`, `colors = false`, `emoji = false`, `pro_hint = false`, `telemetry.enabled = false`, lossless SQLite gzip recall store via `rtk recall <hash>`, `.rtk/pipeline.toml` `home-control-lite`).
- **Persistent Vault & Unified Shell Bridge (`/.agent-state/rtk/`, `./tools/agent-bridge.py`, `./tools/r`):**
  - Persists binary, `history.db`, and Lite Mode config inside gitignored `/.agent-state/rtk` and restores symlinks + `+x` permissions offline in milliseconds.
  - Prefer **`bun run r -- <cmd>`** (or `bash ./tools/r <cmd>`) so execution succeeds even if `+x` bits reset. `agent-bridge.py` unwraps `bun run {typecheck,lint,format,lint:ox,test,build,check}` into native `rtk` filters (`rtk tsc`, `rtk err bunx biome/oxlint`, `rtk test`, `rtk next`).
  - Run **`bun run tools:check`** for a single-command health, permission, symlink, and binary check for `rtk`, and `bun run rtk:gain` to inspect CLI output token savings.

- **Empty zoom-readout cache fast path (`sheetViewportAnimator.ts`):** when the gesture hook has already primed an empty readout cache, per-frame viewport updates skip document-wide badge discovery. A `null` cache still allows the initial discovery fallback; non-empty cached elements retain the existing text update behavior. This reduces avoidable main-thread DOM queries without changing camera or grid rendering.
## 20. Canvas Sheet Kinetic & Spatial Motion + 60 FPS Compositor Pipeline (`sheetViewportAnimator.ts`, 20–22 November 2026)

- **Unified Multi-Touch Pointer/Pinch State Machine (`useSheetViewportGestures.ts`):**
  - Both `CanvasWorkspace` and `WorkflowStudio` use `overflow-clip` + `overscrollBehavior: "none"` + `onScroll` zero-lock (`DashboardMain` also uses `overflow-clip overscroll-none` in canvas views) so browsers can never programmatically focus-scroll or bounce the viewport container.
  - A single mutually-exclusive pointer-ID-locked state machine (`idle` | `pan` | `scroll-child` | `pinch`) driven by capture-phase `touch` pointer tracking + `window` pointer listeners completely eliminates pre-pinch/post-pinch jumps (`1 ↔ 2` fingers re-anchor `pan` cleanly to `viewportRef.current` with a `90ms` settle window and `18px` re-entry threshold, plus a pinch `frameRatio` spike filter).
  - **Finger-locked touch panning:** Single-finger `touch` panning uses a `10px` threshold (`18px` min pinch spread), disables post-release pan inertia completely on `"touch"` so the sheet locks precisely where lifted (mouse inertia remains with `0.32 px/ms` flick threshold and `0.1px` settle precision), and hands off directional vertical drags inside overflowing `[data-canvas-scroll-area="true"]` containers (`CanvasGroupBody` with `overscroll-contain`) cleanly to `scroll-child` while installing `installOneShotClickSuppressor`.
  - Node drag/resize (`useCanvasNodeInteractions.ts`, `useWorkflowInteractions.ts`) filter strictly by `pointerId`, apply `10px` touch drag/resize thresholds, defer `bringNodeToFront`, `setDraggingNodeId`, and tilt wobble until movement exceeds the threshold, scope touch dragging exclusively to `<GripHorizontal>` (`data-canvas-drag-handle="true"`) on `CanvasSegmentNode`, `CanvasGroupNode`, and `WorkflowNodeHeader` (so header titles pan cleanly on touch, and header taps select only on clean click), omit the outer `240ms` CSS transform transition, and combine with `useSegmentButtonProps` (`10px` touch move/multi-touch cancel + `115ms` touch hold delay before `"push"` activation + `pointer-fine:active:scale-*`) so accidental touches never trigger haptic/pin changes or visual jumps.
- **Zero-Repaint GPU Compositor Pipeline (`sheetViewportAnimator.ts`, `canvasGeometry.ts`, `nodeMotion.ts`):**
  - Instead of mutating `backgroundSize` / `backgroundPosition` on the full-viewport container every frame or mutating `rotate`/`translate` across dozens of inner node layers during sheet pan/inertia, `applyViewportToDom` updates `worldPlaneRef.style.transform` (`translate3d(...) scale(...)`), translates a dedicated oversized `gridLayerRef` (`getCanvasGridTransform`, `inset: -48px`) via `translate3d(...)` (updating `backgroundSize` only when `visualStep` changes), and updates cached `[data-sheet-zoom-readout="true"]` badges with zero React re-renders.
  - `CanvasGroupNode`, `CanvasSegmentNode`, and `WorkflowNodeCard` apply `contain: layout style`, use frozen static motion target objects in `resolveCanvasNodeMotionState`, `CanvasChromeBar` and `WorkflowFooterControls` avoid full-pass `backdrop-blur` over moving canvases, and `CanvasWiresLayer` uses a single particle `<animateMotion>` circle per active wire.
- **Mobile & Tablet Responsive Ergonomics (`canvasGeometry.ts`, `useCanvasController.ts`, `CanvasChromeBar.tsx`, `CanvasResizeHandles.tsx`):**
  - `buildDefaultCanvasNodes` calibrates node/column sizing across `"mobile"` (`< 640px`), `"tablet"` (`640px–1023px`), and `"desktop"` (`>= 1024px`) tiers (`resolveCanvasViewportTier`), while `computeFitCanvasViewport` and `computeFitWorkflowViewport` accept asymmetric `insets` so fitted nodes center inside the unobstructed viewport between the top chrome bar and bottom `MobileDockNav`.
  - On `< md` viewports (`!footerSlot`), `CanvasChromeBar` provides `32px+` top capsule controls (`گروه‌ها` | `قطعات`, `Fit`, `Lock`, `Reset Layout`) plus a dedicated one-handed thumb zoom capsule (`+`, live `%` tap-to-fit readout, `-`) anchored above `MobileDockNav`, and `CanvasResizeHandles` / `WorkflowNodeResizeGrip` enlarge corner touch hit areas (`size-9 sm:size-7`, tagged `data-canvas-resize="true"`).

## 21. ESP32 Analog Output (`analog_output` / LEDC PWM) Support (19 November 2026)

- **Domain helpers & pin validation (`features/iot/utils/analogOutput.ts`, `pinValidation.ts`):**
  - Canonical segment type is `"analog_output"` (normalizing legacy `"pwm_output"` alias in Cloudflare mappers). Clamps LEDC resolution (`8..12` bits, default `8` → `0..255`, max `4095`), frequency (`100..40000` Hz, default `5000`), and raw duty cycle (`0..maxDuty`) with percentage conversion helpers.
  - `validateEsp32Pin(pin, "analog_output")` rejects SPI Flash (`6..11`) and input-only pins (`34, 35, 36, 39`) and emits a non-blocking boot/UART warning for pins `0, 1, 3` while preserving monomorphic 3-key return objects.
- **Zustand store & Cloudflare config (`createSegmentsSlice.ts`, `createConfigSlice.ts`, `cloudflare/mappers.ts`, `cloudflare/api.ts`):**
  - `SegmentsSlice` adds `pinsAnalogValue`, `pinsLastNonZeroValue`, and `pinsPwmResolution` alongside `pinsState` and `pinsTimer` (bridged through `storeBridge.ts` and hydrated from Cloudflare config without overwriting live ESP32 RAM state).
  - `updateAnalogPinOnCloudflare` posts backwards-compatible `{ value: isOn, state: isOn, analogValue }` payloads to `POST /pins/:pin`.
- **Binary MQTT & Local WebSocket protocol (`mqtt/protocol.ts`, `pinPublishers.ts`, `segmentPublishers.ts`, `messageParser.ts`, `mqtt/init.ts`, `useConnectionStrategy.ts`, `deviceGatewayAdapter.ts`):**
  - **Opcode `0x0A` (`SET_ANALOG_OUTPUT`, 8-byte LE frame):** `[0x0A, pin:u8, value:u16LE, timerSeconds:u32LE]` for real-time PWM duty control (and Local WebSocket `{"command":"set_state","pin":P,"value":V,"timer":T}`).
  - **Extended Opcode `0x02` (`ADD_SEGMENT`):** appends a 5-byte PWM tail (`res:u8`, `freq:u16LE`, `initVal:u16LE`) when adding `analog_output` segments.
  - **Opcode `0x0B` (`UPDATE_RULE_ANALOG`, 13-byte action records, max 4/side):** automatically selected by `publishUpdateRuleCommand` whenever any rule action specifies an explicit `targetValue >= 0` (`-1` preserves boolean/last-non-zero mode); pure boolean rules continue using Opcode `0x05`.
  - **Incoming telemetry (`pin_update`, `state_sync`):** parses optional `value`/`resolution` and `values`/`resolutions` maps cleanly (omitting absent keys to preserve legacy snapshot contracts) and preserves the existing Auto-Off countdown rules.
  - **MQTT frame coalescing:** when a newer digital OFF update supersedes a queued analog PWM update for the same pin, the pending analog value is discarded so the OFF telemetry clear cannot be masked by stale PWM data. A later analog update in the same frame remains authoritative.
  - **Local WebSocket fallback:** when an established local socket closes in the foreground, the controller forces the existing MQTT resume path to publish presence and request a fresh state snapshot. This bypasses the ordinary resume cooldown because MQTT snapshots received while Local WebSocket was authoritative were intentionally ignored.
  - **Local WebSocket generation ownership:** incoming messages are accepted only from the socket instance currently owned by the controller. A delayed `message` event from a replaced connection cannot mark the transport online or overwrite pin, timer, PWM, or auxiliary-node state after a newer connection has taken ownership.
  - **Local WebSocket input hardening:** state-sync and pin-update keys are normalized to managed pins `0..127`; maps are constructed from validated entries with `Object.fromEntries`, and the state-sync log emits only pin/timer counts. No ESP32 command or telemetry payload changes.
  - **MQTT snapshot ordering:** a full `state_sync` snapshot is applied before flushing the frame-coalesced pin telemetry queue, so pin updates received while the snapshot response was in flight are not overwritten by that older snapshot. This is a Dashboard-side ordering safeguard and does not change ESP32 topics or payloads.
- **UI controls across Grid, Trellis, Canvas, Modules, Conditions & Macros:**
  - `AnalogOutputBody.tsx` (mounted via shared `CardBody.tsx`) pairs a boolean Power toggle (`0x01`, restoring `lastNonZeroValue` or `maxDuty`) with a `DashboardSlider` (`defaultVariant="fluid"`, overridable via Settings) throttled to `100ms` (`persistToCloud: false` during drag) and immediate final flush on release (`onValueCommit` with `persistToCloud: true`), plus `onPointerDown` propagation stopping so drag-and-drop and Canvas panning never conflict with slider dragging.
  - The shared analog-output segment icon tile derives its accent3 background fill from the existing normalized PWM percentage: `0%` is transparent and `100%` is fully accent3. Border and foreground interpolate between semantic theme tokens in OKLab; Grid, Trellis, and Canvas inherit the same presentation through `CardBody`. This is display-only and does not alter PWM commands, persistence, or ESP32 protocol.
  - `SegmentSettingsMenu.tsx` shows live PWM `% (duty/maxDuty)`, resolution, and frequency; `SegmentControls.tsx` hides the switch/push toggle while retaining Auto-Off timers.
  - `AddSegmentForm.tsx`, `PinSelector.tsx`, `ConditionActionItem.tsx`, `ConditionsSection.tsx`, and `MacrosSection.tsx` support adding `analog_output` modules (recommended PWM pin quick-picker, resolution/frequency/initial brightness), defining exact PWM duty or boolean rules (`0x0B`), and selecting PWM outputs in macros.
  - `SegmentList.tsx` derives its inventory search (name, pin, group, and hardware specs) plus type/group filters entirely in the Dashboard UI; responsive results and filtered-empty recovery do not change segment records, Cloudflare payloads, MQTT commands, or ESP32 protocol. The existing delete callback and confirmation flow remain authoritative.

## 22. Adaptive beUI Motion Slider Suite & Settings Switcher (19 November 2026)

- **All 6 beUI motion slider primitives (`components/motion/range-slider*.tsx`):**
  - `range-slider.tsx` (`RangeSlider`), `range-slider-inline.tsx` (`InlineSlider`), `range-slider-fluid.tsx` (`FluidSlider`), `range-slider-wave.tsx` (`WaveSlider`), `range-slider-bubble.tsx` (`BubbleSlider`) all share `lib/hooks/use-slider.ts`, `lib/touch.ts`, and `lib/ease.ts`, adapted to `LazyMotion` (`m.*`), RTL-safe LTR track geometry (`dir="ltr"`), and `onValueCommit` release callbacks.
- **Unified adaptive facade (`components/motion/dashboard-slider.tsx` & `lib/sliderStyles.ts`):**
  - `DashboardSlider` reads `sliderStyle` (`"auto" | "inline" | "range" | "fluid" | "wave" | "bubble" | "ruler"`) from `usePreferencesStore` (persisted locally in `home-control-preferences-v1` and included in `configBackupService.ts` backups without altering `EspConfig` / Cloudflare KV payloads).
  - In `"auto"` mode (default), each dashboard slot renders its best-fit UX variant: `FluidSlider` for PWM dimmer cards (`AnalogOutputBody`), `InlineSlider` for theme darkness/whiteness (`ColorsSection`), `DashboardSlider`'s `"ruler"` variant (Dissolve `RulerPicker`) for Auto-Off timers (`SegmentControls`), `BubbleSlider` for initial PWM intensity (`AddSegmentForm`), and `RangeSlider` for exact PWM rule targets (`ConditionActionItem`). Large raw ranges (such as 12-bit PWM `0..4095` or `0..600s` timers) automatically use the `DashboardRulerSlider` adapter to cap tick density cleanly.
- **Appearance Settings switcher (`features/settings/components/colors-section/SliderStyleSection.tsx`):**
  - Mounted inside `ColorsSection.tsx` alongside `FontSection`, exposing `"auto"` plus all 6 beUI slider designs with an interactive live preview and instant dashboard-wide switching.

## 23. 60 FPS Main-Thread, Subscription, Async/Idle & Compositor Pipeline (19 November 2026)

### Phase 1 — Subscription, MQTT Batching, Context & CSSOM

- **Zero-broadcast `useAutoOffTimer` & no-op slice guards (`useAutoOffTimer.ts`, `createSegmentsSlice.ts`):**
  - `useAutoOffTimer` subscribes to `state.autoOffRemaining[pin]` (single-pin primitive selector) instead of the entire `autoOffRemaining` map, preventing a single pin's MQTT frame from re-rendering every segment card across the dashboard, and skips redundant mount `setTimeout(..., 0)` churn on inactive cards.
  - `createSegmentsSlice` setters (`setAutoOffRemaining`, `setSegments`, `setPinsState`, `setPinsAnalogValue`, `setPinsLastNonZeroValue`, `setPinsPwmResolution`) short-circuit and return the existing `state` reference whenever unchanged, eliminating spurious Zustand subscriber notifications.
- **Single-rAF coalesced MQTT telemetry commits (`features/iot/services/mqtt/init.ts`):**
  - `createStateUpdateQueue` accepts an optional `PinTelemetryPatch` (`analogValue`, `resolution`, `clearAutoOffTimer`) alongside boolean pin state and merges all queued updates into **one atomic `requestAnimationFrame` flush**, eliminating 3–4 synchronous back-to-back store broadcasts per incoming `pin_update` packet while preserving backward compatibility for `tests/legacy-seams.test.mjs`. Manual flushes cancel the pending frame handle; scheduled callbacks clear their handle before applying the batch, so a preceding authoritative `state_sync` does not leave an empty frame callback.
- **Zero-churn pin operations & split `DashboardActionsContext` (`usePinOperations.ts`, `DashboardContext.tsx`, `DashboardWorkspace.tsx`, `WorkspaceSection.tsx`):**
  - `usePinOperations` tracks in-flight request counts in a `useRef` instead of `useState`, stopping every relay click and PWM drag tick from triggering two full-tree `DashboardContext` re-renders.
  - `DashboardContext.tsx` exposes a separate memoized `DashboardActionsContext` + `useDashboardActions()` hook so action-only subtrees (`HomeWorkspaceMainContent`, `WorkflowsCanvasSection`) remain isolated from transient state changes (`mounted`, `isFullyReady`, `targetPlaceholderId`, `workerUrl`).
- **Zero-`<style>`-reparse live CSS custom property engine (`themeStyles.ts`, `DashboardStyles.tsx`):**
  - `themeStyles.ts` splits pure `computeThemeCssVariables(...)` (22 dynamic `:root` CSS custom properties) from `getStaticThemeRules(isDark)` (keeping `getThemeStyles` backward-compatible).
  - `DashboardStyles.tsx` keeps `<style>{staticCss}</style>` strictly keyed to `(isDark, animationsEnabled)` and patches only changed CSS variables via `document.documentElement.style.setProperty(...)` synchronously on first mount/polarity flip and `requestAnimationFrame`-coalesced during continuous darkness/whiteness/accent slider drags.
- **Zero idle rAF polling & strictly user-controlled tiering (`lib/performanceTier.ts`, `lib/hooks/use-performance-tier.ts`):**
  - Removed the continuous 60 Hz idle `requestAnimationFrame(tick)` polling loop from `usePerformanceTierObserver` and locked `resolveEffectivePerformanceTier` to the explicit animation toggle (`animationsEnabled === false`), guaranteeing full animations and full visual fidelity on every device unless the user disables them. The former 30 FPS option has been removed; the Settings UI now presents 60 FPS as the fixed target indicator.

### Phase 2 — Asynchronous / Idle Serialization, Concurrent Switches & Workflow/Canvas Isolation

- **Reusable Idle Scheduler & Safe Storage Coalescer (`lib/asyncScheduler.ts`):**
  - `scheduleIdleTask` wraps `requestIdleCallback` (with bounded `setTimeout` fallback) and `scheduleIdleStorageWrite` / `cancelIdleStorageWrite` / `flushIdleStorageWrites` coalesce per-key `JSON.stringify` + `localStorage.setItem` writes into browser idle slices with automatic `pagehide` and `visibilitychange` (`hidden`) flush guarantees so zero user state is lost on tab close.
- **Idle-deferred Cloudflare & Web Storage serialization (`useCloudflarePush.ts`, `buildEspConfig.ts`, `useCloudflareInit.ts`, `canvasStorage.ts`, `workflowStorage.ts`, `useTrellisWorkspaceController.ts`):**
  - `useCloudflarePush` compares durable segment configuration fields while ignoring live output values (`state`, `analogValue`, `lastNonZeroValue`), so pin updates use the existing pin-specific Cloudflare endpoints instead of causing full `/config` writes. Durable edits are coalesced in one microtask with no fixed debounce/idle wait; only the initial signature baseline remains idle-deferred.
  - `cached_esp_config`, Canvas settings/nodes/viewport, Workflow Studio state, and Trellis preset writes update in-memory caches synchronously and defer `JSON.stringify` + `localStorage.setItem` to `scheduleIdleStorageWrite` (preserving synchronous writes when injected custom `storage` mocks are supplied).
- **Consolidated Workflow Runtime & Non-Pin Node Isolation (`useWorkflowRuntime.ts`, `WorkflowStudio.tsx`):**
  - All active workflow countdown timers share **one single 1-second `setInterval`** committing one batched state update per second instead of N independent timers.
  - The 30-second schedule trigger interval depends on a primitive `hasScheduleNode` boolean so dragging/moving nodes never destroys/recreates the timer.
  - `useWorkflowRuntime` scopes DAG evaluation to a lightweight signature of pins actually referenced by `activeWorkflow`, and `WorkflowStudio` passes a stable `EMPTY_PINS_STATE` object to non-pin nodes (`logic_*`, `timer`, `trigger_*`) so unrelated MQTT pin updates never break `React.memo`.
- **Concurrent Heavy Mode/Tab Deferral & Scoped Drag GPU Promotion (`DashboardWorkspace.tsx`, `IoTWorkspace.tsx`, `WorkspaceSection.tsx`, `CanvasGroupNode.tsx`, `CanvasSegmentNode.tsx`, `WorkflowNodeCard.tsx`):**
  - `workspaceDisplayMode` (`grid | trellis | canvas`) and `SettingsWorkspace`'s `ActiveSettingsPanel` tab use `useDeferredValue` so header/sidebar/dock button feedback stays instant at 60 FPS while heavy workspace engines or settings sections render concurrently (without ever wrapping urgent pin mutations).
  - Active node drags temporarily set `willChange: isDragging ? "transform" : undefined` on `CanvasGroupNode`, `CanvasSegmentNode`, and `WorkflowNodeCard` and release GPU memory immediately upon drop.

## 24. Impeccable Design Audit, Accessibility, Touch & RTL Hardening (20 November 2026)

- **Typography & Token Integrity (`app/globals.css`, `themeStyles.ts`, `WorkflowEdgeItem.tsx`, `WorkflowNodeCard.tsx`, `WorkflowCanvasGateDiagram.tsx`, `CanvasWiresLayer.tsx`, `AudioToggleButton.tsx`):**
  - Added explicit `--font-mono` token + `tabular-nums` on mono/code elements and excluded `.font-mono` from `getStaticThemeRules`'s `!important` sans override so GPIO pins, timers, Hz readouts, and logic gates render in crisp tabular monospace.
  - Replaced hardcoded workflow/canvas/audio hex & indigo glow literals with semantic tokens (`var(--success)`, `var(--color-success-soft)`, `var(--accent3-foreground)`), improved dark `--info-foreground` and light-mode warning contrast (`PinSelector.tsx`), and scoped `bezel-shell`/`bezel-core` inset highlights to dark mode.
- **Accessibility, Heading Hierarchy & RTL Logical Layout (`VerticalBrandBox.tsx`, `DashboardContainer.tsx`, `app/reui-nova.css`, `range-slider-inline.tsx`, `WorkflowNodeBodies.tsx`, `WorkflowHeaderBar.tsx`, `PlaceholderCard.tsx`):**
  - Converted sidebar brand wordmark from `<h1>` to `<div>` so every screen maintains a single primary `<h1>` inside `<main>`; upgraded `PlaceholderCard` drag handle to an accessible `<button type="button">`; restored `focus-visible` rings across `InlineSlider`, `WorkflowNodeBodies`, `WorkflowHeaderBar`, `PinSelector`, and `DashboardContainer`'s skip-to-content link; converted `.cn-alert` physical LTR classes to logical `text-start`/`pe-18`/`end-2`; and calmed `.animate-pulse` under `prefers-reduced-motion`.
- **Touch Scroll Isolation, Interrupted Gesture Hardening & Persian Input Resilience (`SortableGroup.tsx`, `GroupHeader.tsx`, `SortableSegmentCard.tsx`, `CardHeader.tsx`, `baseStyles.ts`, `lib/hooks/use-slider.ts`, `color-picker.tsx`, `lib/persianText.ts`, `PinSelector.tsx`, `WorkflowPalettePanel.tsx`):**
  - Scoped `touch-none` strictly to drag handles instead of full resting Group/Segment cards so vertical touch scrolling works smoothly over dashboard cards; gated CSS hover states on `@media (hover: hover) and (pointer: fine)`; hardened `useSlider`, `InlineSlider`, and `ColorPicker` `useDrag` with `activePointerIdRef` multi-touch isolation, `lostpointercapture`, and `window` `blur` cleanup; and added `lib/persianText.ts` (`toAsciiDigits`, `normalizePersianSearch`) so Persian/Arabic numerals (`۰-۹`/`٠-٩`) and `ي`/`ك` variants work cleanly in GPIO entry and Workflow search without stripping ZWNJ (`\u200C`).

## 25. Dashboard Color Token & SSR Theme Unification (20 November 2026)

- **SSR & Hydration Theme Synchronization (`app/layout.tsx`, `DashboardStyles.tsx`, `DashboardContainer.tsx`, `app/icon.svg`, `cloudflare/mappers.ts`):**
  - `app/layout.tsx` sets `dark` and `suppressHydrationWarning` on `<html>` to match default `isDark: true` before client hydration; `DashboardStyles.tsx` synchronizes `root.classList` (`.dark`/`.light`) and `<meta name="theme-color">` inside `useLayoutEffect`; `DashboardContainer.tsx` applies explicit `"dark" | "light"` classes; and `app/icon.svg` + `cloudflare/mappers.ts` use Graphite/Blue defaults (`#141415` / `#E5E7EB` / `#3B82F6`) rather than legacy `#D4AF37` / `#10B981` values.
- **Unified Light/Dark CSS Variables & Dynamic Accent Hover (`app/globals.css`, `themeStyles.ts`):**
  - `app/globals.css` aligns `:root, .dark` and `.light` ReUI tokens (`--background`, `--card`, `--sidebar`, `--primary`, `--secondary`, `--border`, `--muted-foreground`) alongside full `.light` dashboard custom properties (`--bg-main`, `--card-bg*`, `--border-color`, `--text-*`, `--accent3*`, `--accent4*`, `--sidebar-bg`).
  - `themeStyles.ts` separates Light Mode chrome (`deepest` `#f3f3f5`) from `--bg-main`, computes dynamic `--accent3-dark` hover shades via `computeAccentHoverHex`, and binds `--primary` / `--primary-foreground` / `--sidebar-primary*` to the active `accent3` customization.
- **Component Token & Light Mode Polish (`components/motion/range-slider*.tsx`, `AddSegmentForm.tsx`, `IconPicker.tsx`, `SegmentControls.tsx`, `MacrosSection.tsx`, `ConditionActionItem.tsx`, `ConditionActionsList.tsx`, `ConditionSegment.tsx`, `VoiceCommandsSection.tsx`, `VoiceCommandEditor.tsx`, `VoiceCommandActionsEditor.tsx`, `WifiNetworkEditor.tsx`, `CloudflareIntegration.tsx`, `BackupRestoreSection.tsx`, `AnimationsToggle.tsx`, `LowDataToggle.tsx`, `HapticsToggle.tsx`, `AutomationList`, `WelcomePortal.tsx`, `LowDataModeBanner.tsx`, cards & chrome):**
  - Unified all 6 beUI motion slider variants with `accent3` and semantic track/text tokens; replaced `text-bg-main` / hardcoded `text-white` / `bg-white` switch knobs on accent/destructive surfaces with `accent3-foreground`, `accent4-foreground`, and `destructive-foreground`; unified `WelcomePortal` and `LowDataModeBanner` onto dashboard semantic tokens; and scoped white top-edge inset highlights strictly to `dark:shadow-[...]` (retaining `text-amber-800 dark:text-amber-300` on `bg-warning-soft` in `PinSelector.tsx`).

## 26. ESP32 Analog Input (`analog_input` / ADC1) Support (20 November 2026)

- **Domain helpers & ADC1-only pin validation (`features/iot/utils/analogInput.ts`, `pinValidation.ts`):**
  - Canonical segment type is `"analog_input"` (`isAnalogInputType`, `isAnalogInputSegment`, `isReadOnlyInputType`, `isReadOnlyInputSegment`).
  - Strictly enforces ESP32 **ADC1-only pins (`32, 33, 34, 35, 36, 39`)** in `validateEsp32Pin(pin, "analog_input")` (blocking ADC2 pins that conflict with active Wi-Fi and preserving monomorphic 3-key validation objects without unnecessary pull-up warnings on `34, 35, 36, 39`).
  - Clamps ADC resolution (`8..12` bits, default `12` → `0..4095`), sampling interval (`50..60000` ms, default `500`), delta threshold (`1..maxVal`, default `40`), and Schmitt-Trigger hysteresis thresholds (`0 <= atl <= ath <= maxVal`, forcing `atl = 0` when `ath = 0`), with percentage/approximate voltage (`3.3V` reference) conversions and 3 built-in sensor presets (Potentiometer, LDR, Soil Moisture/NTC).
- **Binary MQTT & Local WebSocket protocol (`mqtt/protocol.ts`, `segmentPublishers.ts`, `ports.ts`, `deviceGatewayAdapter.ts`):**
  - **Extended Opcode `0x02` (`ADD_SEGMENT`):** appends a 9-byte Little-Endian tail (`res:u8`, `sint:u16LE`, `delta:u16LE`, `ath:u16LE`, `atl:u16LE`, `buf[2] = 0x00`) when adding `analog_input` segments.
  - **Opcode `0x0C` (`UPDATE_ANALOG_INPUT_CONFIG`, 10 or 11 bytes):** `[0x0C][pin:u8][sint:u16LE][delta:u16LE][ath:u16LE][atl:u16LE]` + optional `[res:u8]` (and Local WebSocket `{"command":"config_analog_input","pin":P,"sint":...,"delta":...,"ath":...,"atl":...,"res"?:...}`) for live reconfiguration without recreating the segment.
  - **Opcode `0x0D` (`READ_ANALOG_INPUT`, 2 bytes):** `[0x0D][pin:u8]` (and Local WebSocket `{"command":"read_analog","pin":P}`) for on-demand immediate ADC sampling.
  - Reuses existing incoming telemetry (`pin_update`, `state_sync` `values`/`resolutions`/`states`) and existing Rules Engine opcodes (`0x05` / `0x0B`) driven by the firmware's Schmitt-Trigger boolean transitions (`HIGH`/`LOW`).
- **Store, Cloudflare config & Read-Only Guards (`createConfigSlice.ts`, `cloudflare/mappers.ts`, `useSegmentManagement.ts`, `useSegmentUpdates.ts`, `usePinOperations.ts`, `DashboardContext.tsx`):**
  - Normalizes and seeds `adcResolution`, `adcSampleIntervalMs`, `adcDeltaThreshold`, `adcHighThreshold`, `adcLowThreshold`, `pinsPwmResolution`, `pinsAnalogValue`, and `pinsState` from Cloudflare config and on creation.
  - Exposes `handleUpdateAnalogInputConfig` and `handleReadAnalogInput` on `DashboardActions` while guarding `executeSinglePinUpdate`, `executeAnalogPinUpdate`, Canvas group toggles, Automations `ActionBuilder`, Voice Commands, Macros, Conditions target pins, and Workflow Studio (`workflowGraphEvaluator.ts`) so `analog_input` is strictly read-only.
- **UI controls across Grid, Trellis, Canvas, Modules, Conditions & Workflow Studio:**
  - `AnalogInputBody.tsx` (mounted via shared `CardBody.tsx`) renders live `%`, `~V`, raw ADC readout, `HIGH`/`LOW` alert badge, semantic `<meter>` with visual Schmitt-Trigger hysteresis dead-zone (`ATL..ATH`), and an instant Refresh button (`0x0D`).
  - `AnalogInputConfigEditor.tsx` inside `SegmentSettingsMenu.tsx` provides live sensor preset, resolution, interval, delta, and `ATH`/`ATL` updates (`0x0C`).
  - `AddSegmentForm.tsx`, `PinSelector.tsx`, `AnalogInputSettingsPanel.tsx`, `SegmentList.tsx`, `ConditionsSection.tsx`, `ConditionSegment.tsx`, and `WorkflowNodeBodies.tsx` support creating, configuring, inspecting, and building Schmitt-Trigger / workflow rules from `analog_input` sensors.

## 27. Dimensional Drawing Reference Suite & Concentric Radius Alignment (20 November 2026)

- **Monochrome architectural spec sheets (`docs/dimensional-drawings/`):** Added self-contained Apple-style monochrome dimensional drawings measured directly from source components (`index.html`, `segment-card-sheet.html` / `UI-SEG-001`, `mobile-dock-sheet.html` / `UI-DOCK-001`, and `group-bezel-sheet.html` / `UI-GRP-001`), using variable-based dimensions, closed formulas, RTL slot architecture, exploded axonometric layer stacks, concentric corner details, and viewport/container-query schematics.
- **Concentric corner radius precision (`app/globals.css`, `SortableGroup.tsx`, `GroupHeader.tsx`, `CardFooter.tsx`):** Aligned `.bezel-core` and group inner card corners to exact concentric geometry (`calc(1.25rem - 1px - 0.375rem)` = `13px`, satisfying `R2 = R1 − B − S6 = 20 − 1 − 6`), and aligned `SwitchModeTrack` thumb radii to exact concentric geometry (`rounded-[4px]` standard = `7 − 1 − 2`, `rounded-[3px]` small = `6 − 1 − 2`).

## 28. Dashboard-Wide Compositor-Oriented Rendering Optimizations (20 November 2026)

> **Terminology and verification:** These changes favor compositor-friendly properties and reduce recurring layout/paint work. CSS `will-change`, `transform-gpu`, `translateZ(0)`, and WAAPI do not force a specific physical GPU, guarantee compositor promotion, or prove that backing surfaces reside in dedicated VRAM. The browser, OS, and driver choose the rendering path. Treat every item below as a source-level optimization candidate until verified in a browser trace on the target device.

- **Per-frame SVG Path Work Removal (`app/globals.css`, `NodePerimeterSpark.tsx`, `CanvasWiresLayer.tsx`, `WorkflowWiresSvg.tsx`):** Workflow draft connections also share one per-frame Bezier geometry object between the visible draft path and the optional magnetic signal particle. `WorkflowWiresSvg` also memoizes each edge's port-anchor/Bezier geometry and shares it between `WorkflowEdgeItem` and its active signal particles, avoiding duplicate path calculation and string allocation. `CanvasWiresLayer` memoizes Bezier geometry once per connection and shares the result between static wire SVG and its optional signal particles, avoiding duplicate endpoint/control-point math and path-string allocation when inputs are stable. Paired signal particles now share one WeakMap-cached transform/opacity keyframe array per curve object, avoiding duplicate Bezier sampling and string/keyframe allocation while retaining separate WAAPI timelines.
  - Replaced continuously repainted SVG perimeter/wire paths and SMIL `<animateMotion>` path-position evaluation with:
    1. Masked concentric conic-gradient layers in `NodePerimeterSpark.tsx`, animated with compositor-friendly `transform` rotation. The browser still performs initial paint/rasterization and layer composition; this avoids repeated SVG path painting, not all CPU work.
    2. Static cached Bezier `<svg>` rails paired with `CompositedBezierParticle`: Bezier geometry is sampled when endpoints change, then Web Animations API keyframes animate only `translate3d` and `opacity`. These are compositor candidates; actual layer promotion is browser-dependent. The shared component pauses when the document is hidden and respects the explicit dashboard animation preference.
- **Compositor layer budget:** Keep `will-change` and GPU-promotion hints scoped to actively animated elements. Do not blanket-promote dashboard layers; graphics memory and compositor bookkeeping are finite, and excess layers can regress performance. Use DevTools paint flashing and Performance tracks to verify each candidate.
- **Workflow Edge Hover Compositing Candidate (`WorkflowEdgeItem.tsx`):** Main Bezier strokes and endpoint rings retain stable colors during hover. Destructive hover styling is cross-faded through opacity overlays instead of animating SVG `stroke`/`stroke-opacity`. This is a compositor-friendly candidate, not a guarantee of GPU-only SVG rendering; browser layer promotion must be profiled.
- **Zero Per-Frame Layout Reflow & Clip-Path Paint in Sliders & Loaders (`range-slider-fluid.tsx`, `range-slider-bubble.tsx`, `range-slider-wave.tsx`, `range-slider.tsx`, `range-slider-inline.tsx`):**
  - `FluidSlider` replaces per-frame `clipPath: inset(...)` painting with `ResizeObserver`-measured pixel `fillX` sliding and exact `-fillX` label counter-translation (`willChange: "transform"`), preserving glyph-for-glyph text inversion and rounded liquid caps while making the animated fill compositor-friendly.
  - `BubbleSlider` replaces CSS `width` and `left` layout animations with `origin-left scaleX` fill and transform-based thumb/bubble translations.
  - `WaveSlider` replaces `32` concurrent JS Motion spring instances with `scaleY(...) translateZ(0)` CSS transitions (`will-change-transform`) and staggered delays; actual compositor execution is browser-dependent.
  - `RangeSlider`, `InlineSlider`, the `DashboardSlider`/`RulerPicker` variant, and `Percent` loader use fills/strips/bars (`scaleX` / `translate3d`) as compositor-oriented animations; no dedicated-VRAM allocation is guaranteed.
- **Blur Pass & Software Transition Cleanup (`expandable-tabs.tsx`, `dock.tsx`, `action-swap-variants.ts`, `action-swap.tsx`, `color-picker.tsx`, `theme-toggle-config.ts`, `AnalogInputBody.tsx`, `AnalogOutputBody.tsx`, `CardFooter.tsx`, `SegmentControls.tsx`, `SegmentSettingsMenu.tsx`, `GroupSettingsMenu.tsx`, `WorkflowPalettePanel.tsx`, `WorkflowHeaderBar.tsx`, `WorkflowStudio.tsx`, `WorkflowNodePorts.tsx`, `AudioTrackInfo.tsx`, `VoiceTranscriptOverlay.tsx`, `MacroSidebar/index.tsx`, `button-variants.ts`, `cursor-svg.tsx`):**
  - Eliminated offscreen nested/character `filter: blur(...)` texture reallocations in `ExpandableTabs`, `ActionSwap`, and `ColorPicker`, dead `backdrop-blur-xl`/`backdrop-blur-md` passes on opaque `bg-card-bg-solid` menus and moving Workflow canvas chrome, `AnalogInputBody` telemetry `width` reflows (`scaleX translateZ(0)`), and `transition-all`/`box-shadow` transitions, while applying scoped compositing hints (`will-change`, `transform-gpu`, `backface-visibility: hidden`) to active dots, thumbs, cursor layers, and ViewTransition textures.
  - The stationary `Dock` shell no longer forces an additional `transform-gpu` promotion; only its moving active pill retains a scoped transform hint. The existing backdrop filter may still require browser-managed compositing/raster resources, and the dock surface styling is unchanged.
  - The theme reveal remains full fidelity in both performance tiers whenever dashboard animations are enabled. Only the active Circle blur View Transition snapshot receives a short-lived `will-change: filter` hint; no page-wide idle layer is promoted, and the hint disappears with transition cleanup.

## 9. Android native development and distribution

The Android shell uses Capacitor 8.6.3 and packages the existing static Next.js export; it does not duplicate the React UI or change MQTT/WebSocket application services.

- `capacitor.config.json` declares the native application ID/name and points `webDir` to `out`.
- `bun run android:prepare` installs the pinned Capacitor 8 packages without changing `package.json` or `bun.lock`, then generates the Android platform if it is not present.
- `scripts/prepare-android.mjs` restores the custom `MainActivity` and stable AndroidX WebKit 1.16.0 dependency after platform generation.
- `bun run android:debug-apk` builds the static dashboard, synchronizes Capacitor assets, and invokes Gradle `assembleDebug` for local development.
- Automated CI publishes `home-control-ota.zip` and a signed Android Release APK. The APK uses a fresh CI-only signing key for each run, so users must uninstall the previous APK before installing an update; app-local data may be lost.
- OTA updates web assets only. Native code, permissions, Capacitor plugins, and Android configuration require a separately distributed native APK.

## 29. WebGL 2 3D LUT rendering foundation (20 November 2026)

- `lib/gpu/lut3d.ts` parses bounded standard 3D `.cube` LUT files (2–64 edge length), validates the domain and entry count, and creates identity LUTs.
- `lib/gpu/webgl2-lut-renderer.ts` owns a WebGL 2 context, uploads the source image and a `TEXTURE_3D` LUT, and applies color grading in a fragment shader using a fullscreen triangle. It uses immutable RGBA16F LUT storage populated from Float32 values, linear filtering, no mipmaps, no GPU-to-CPU readback, and explicit resource disposal. Shader initialization is asynchronous: when `KHR_parallel_shader_compile` is supported, program completion is polled without a premature blocking status query; browsers without it use the synchronous compatibility path.
- `components/gpu/GpuLutImage.tsx` is an opt-in image surface. It lazily creates the context near the viewport, redraws on content/size changes rather than running a permanent frame loop, sizes its backing buffer from the device DPR subject to the WebGL viewport/renderbuffer limits and a 4096-pixel maximum edge, and keeps the original image as a fallback when hardware WebGL 2 is unavailable or the context is lost.
- The component is intentionally not mounted globally. Apply LUT grading only to non-semantic decorative imagery; do not recolor live device states, warning colors, controls, text, charts, or theme tokens.
- This is a source-level foundation, not a measured production integration. Browser/OS policy still selects the physical GPU, and runtime GPU memory, context count, shader output, and visual quality must be profiled before wider adoption. See `docs/performance/GPU-RENDERING.md`.

- **Exact identity-LUT bypass (`lib/gpu/lut3d.ts`, `components/gpu/GpuLutImage.tsx`):** `isIdentityLut()` recognizes an exact Float32 identity grid and standard domain. `GpuLutImage` keeps the original browser image visible and skips WebGL context/resource allocation for identity LUTs or non-positive intensity; a live transition back to identity disposes its renderer and hides the overlay. Creative LUTs continue through the existing WebGL2 shader. This is a no-op fast path, not a global LUT filter or a claim that browser image decode/DOM work uses VRAM exclusively.

### Demand-driven LUT redraw scheduling (20 November 2026)

`components/gpu/GpuLutImage.tsx` coalesces image, resize, device-pixel-ratio, visibility, and LUT-state redraw requests into a single animation-frame callback. The callback is cancelled on unmount. This keeps the WebGL2 LUT surface demand-driven without adding a continuous render loop or changing shader output, image fit, transition, or fallback behavior. This is a source-level scheduling optimization; it does not guarantee GPU-only execution, dedicated VRAM placement, or a measured FPS improvement.

### Wave slider compositor-layer lifetime (20 November 2026)

`components/motion/range-slider-wave.tsx` animates each bar using CSS `transform: scaleY(...)` transitions. The bars no longer carry permanent `will-change`, `backface-visibility`, or `translateZ(0)` promotion hints; the browser may promote them while transitions are active instead of being asked to retain 32 decorative layers while idle. Bar count, geometry, easing, stagger, reduced-motion behavior, and interaction remain unchanged. This is a source-level GPU-layer memory hygiene measure, not a measured VRAM/FPS gain; actual promotion is browser-dependent.

### Newton loader compositor hints (20 November 2026)

### Helix loader reduced-motion compositor hints (20 November 2026)

### Comet and Bubble Slider layer-hint policy (20 November 2026)

### Workspace swipe transient state (20 November 2026)

`features/dashboard/hooks/useWorkspaceSwipe.ts` keeps touch-start and touch-move coordinates in refs rather than component state. Frequent touch-move events no longer trigger React renders merely to store pointer coordinates; swipe classification and selected-group updates still occur on touch end using the same thresholds and ordering. This is a main-thread React-work reduction, not a GPU operation or a visual change.

### Color Picker drag frame scheduling (20 November 2026)

`components/motion/color-picker.tsx` coalesces shared drag-hook pointer coordinates into one `requestAnimationFrame` update. Pointer-down is applied immediately; pointer-up flushes the final coordinates before commit. Pointer cancellation, lost pointer capture, window blur, and unmount cancel pending work. This limits redundant React context updates during high-frequency pointer input while preserving coordinate mapping and visible color behavior. It is a main-thread scheduling optimization, not a GPU-rendering change or a measured performance result.

### Shared slider pointer-frame scheduling (20 November 2026)

`lib/hooks/use-slider.ts` coalesces active pointer X coordinates and runs the shared value update at most once per animation frame. Pointer-down is still immediate, pointer-up flushes the final coordinate before the existing commit callback, and cancellation/blur/lost capture/unmount clear pending work. The change covers the Range, Fluid, and Bubble sliders that use this hook; it preserves step snapping, keyboard input, controlled/uncontrolled behavior, and the existing visual motion. This is a main-thread update-scheduling optimization, not GPU execution or a measured performance result.

## 30. Rule Engine V2 — Double Click & Analog Multi-Range Rules (21 November 2026)

- **Digital Input Double Click (`requiredHoldTime` / `reqHold = -1`):**
  - `features/iot/utils/analogInput.ts` defines `RULE_TRIGGER_DOUBLE_CLICK = -1`, `DEFAULT_DOUBLE_CLICK_WINDOW_MS = 400`, and `DIGITAL_HOLD_TIME_VALUES = [0, -1, 3, 5, 10]`.
  - `writeRuleActionChunk` and `writeRuleAnalogActionChunk` (`features/iot/services/mqtt/segmentPublishers.ts`) encode `reqHold = -1` as `int32 LE` (`0xFF 0xFF 0xFF 0xFF`) inside Opcodes `0x05` (`UPDATE_RULE`) and `0x0B` (`UPDATE_RULE_ANALOG`).
  - `ConditionActionItem.tsx` exposes `"دابل کلیک (۲ بار فشردن سریع)"` (`value={-1}`), and `ConditionActionsList.tsx` displays a 400ms coexistence banner whenever both Single Click (`0`) and Double Click (`-1`) are configured on the same polarity.
- **Analog Input Multi-Range Rules (`analogRanges`, Opcode `0x0E`):**
  - **Protocol (`mqtt/protocol.ts`, `segmentPublishers.ts`, `ports.ts`, `deviceGatewayAdapter.ts`):** `MQTT_OPCODES.UPDATE_ANALOG_RANGE_RULES = 0x0e` encodes `[0x0E][inputPin:u8][rangeCount:u8]` + up to `6` 12-byte Little-Endian records (`minValue:u16LE`, `maxValue:u16LE`, `hysteresis:u16LE`, `targetPin:i8`, bit-packed `flags:u8` (`actionState | (actionType << 1) | (triggerMode << 3)`), `delay:u8`, `targetValue:i16LE`, `reserved:u8 = 0`), with zero enabled ranges producing a 3-byte clear-all frame `[0x0E, inputPin, 0x00]`.
  - **Cloudflare & Domain Validation (`cloudflare/mappers.ts`, `segmentOperations.ts`, `useSegmentUpdates.ts`):** `normalizeAnalogRangeRule`, `normalizeSegmentRule`, and `isSegmentRuleActive` preserve legacy `{ highActions, lowActions }` shapes when unconfigured, normalize `analogRanges` (supporting `"enter"`/`"exit"` aliases, numeric/string `targetPin`, ADC resolution bounds, and per-range `enabled`), and stamp `rule.active` on Cloudflare serialization. `validateAnalogRangeRuleList` enforces max 6 ranges, `0 <= min <= max <= maxAdcValue`, `0 <= hysteresis <= floor(maxAdcValue / 2)`, non-self valid `output`/`analog_output` targets, `delay` bounds (`1..60` for delayed/timed modes), and target PWM resolution limits.
  - **Conditions UI (`AnalogRangeRuleEditor.tsx`, `AnalogRangeRuleCard.tsx`, `ConditionSegment.tsx`, `ConditionsSection.tsx`, `AnalogInputConfigEditor.tsx`):** `analog_input` segments render a live sensor bar (`pinsAnalogValue`, `%`, `~V`, GPU-composited `scaleX` progress bar with active range overlays, and instant `0x0D` read button) plus up to 6 independent range cards supporting live matching indicator (`"فعال در مقدار فعلی"`), `minValue`/`maxValue`, `hysteresis`, `triggerMode` (`0=ورود` / `1=خروج`), filtered output pin selection (`output`/`analog_output`), digital ON/OFF or PWM `<DashboardSlider>` + presets, `actionType` (`0|1|2`) + `delay`, and enable toggle, saving directly to `0x0E`.
  - **External boundary:** The Cloudflare Worker (`ESP_CFG_V2` text format generator and KV storage API) resides outside this static-export dashboard repository.

## 31. Custom Buttons (Macros) — Analog PWM Actions & Client-Side Condition Engine (22 November 2026)

- **Schema & Normalization (`features/iot/services/config/types.ts`, `features/iot/hooks/store/types.ts`, `features/iot/services/cloudflare/mappers.ts`):**
  - `MacroAction` adds optional `targetValue?: number | null` (explicit PWM duty `0..4095` for `analog_output` segments) and optional `condition?: MacroActionCondition` while remaining backward-compatible with legacy `{ targetPin, actionOn }` macros.
  - `normalizeMacroRecord` / `normalizeMacroActionCondition` normalize persisted macro records at the Cloudflare serialization/deserialization boundary.
- **Pure Client-Side Evaluation Engine (`features/iot/utils/macroEngine.ts`):**
  - Evaluates per-action guard conditions strictly inside the browser dashboard at button-click time (completely separate from ESP32 hardware rules `0x05`/`0x0B`/`0x0E`).
  - Supports extensible condition parameters: `time_range` (click time with overnight window support, inside/outside mode, and optional weekday filters), `digital_input`, `analog_input` (raw ADC or `%` with `gt/gte/lt/lte/eq/between/outside`), `digital_output`, and `analog_output` (`is_on/is_off` or numeric raw/`%` comparisons).
  - `evaluateMacroExecution` splits passing actions into digital batch (`0x08`) and explicit analog PWM (`0x0A`) dispatch lists and collects each blocked action's user-defined `failureMessage` (or Persian fallback).
- **Unified Execution & UI (`usePinOperations.ts`, `useAchaemenidState.ts`, `DashboardContext.tsx`, `MacroSidebar/index.tsx`, `MobileDockNav.tsx`, `features/settings/components/macros-section/{MacrosSection,MacroActionCard,MacroConditionEditor}.tsx`):**
  - `handleExecuteMacro` evaluates live store state, dispatches only passing commands to ESP32 (`executeBatchPinUpdate` + `executeAnalogPinUpdate`), and surfaces custom failure messages through the store-to-toast bridge (upgraded to wrap cleanly up to 2 lines).
  - `MacrosSection`, `MacroActionCard`, and `MacroConditionEditor` allow configuring digital ON/OFF or analog PWM (`<DashboardSlider>` + presets + raw duty input) actions alongside per-action live-preview conditions and custom failure messages.
- **Ordered action editing:** The editor presents `Macro.actions` as an ordered list with explicit move-up/down controls. Reordering moves the existing draft action object without rebuilding its configuration; the stable draft ID keeps the row identity and focus. `evaluateMacroExecution` evaluates the array by index, so order is meaningful when multiple actions target the same output and when analog step operations accumulate. Digital/analog dispatch remains grouped by the existing engine; this UI does not promise serial hardware execution.

## 32. First-Run Cookie & Browser Permissions Coordinator (22 November 2026)

- **Coordinator & Cookie Persistence (`lib/permissions.ts`):**
  - Persists user setup state under the 1-year browser Cookie `hc_permissions_consent_v1` (`Path=/; SameSite=Lax`, plus `Secure` over HTTPS) mirrored to `localStorage` so Web, PWA, embedded frames, and Capacitor Android WebViews retain setup status reliably.
  - Probes and requests real browser/OS capabilities required by the dashboard: `storage` (`navigator.storage.persist()`), `microphone` (`navigator.mediaDevices.getUserMedia({ audio: true })` with immediate track cleanup for push-to-talk Voice Commands), `audio` (synchronous Web Audio `audioContextManager.unlock()` + tactile confirmation), `notifications` (`Notification.requestPermission()` + `notifyWhenBackgrounded` on hidden-tab ESP32 online/offline transitions), and optional `wakeLock` (`usePreferencesStore.wakeLockEnabled`).
- **Lazy Onboarding & Settings Integration (`PermissionsOnboardingModal.tsx`, `DeferredPlatformRuntime.tsx`, `DashboardContainer.tsx`, `PermissionsStatusCard.tsx`):**
  - `DeferredPlatformRuntime` dynamically mounts `PermissionsOnboardingModal` only when `!hasDashboardConsent()` or when triggered via Settings, keeping repeat visits at zero extra bundle cost.
  - `DashboardContainer` registers a one-time passive `pointerdown`/`keydown` listener to unlock `audioContextManager` cleanly on returning sessions.
  - `StabilitySection` embeds `PermissionsStatusCard` so users can inspect live permission/cookie status, re-open the setup modal, or reset the consent cookie at any time.

## 34. Wi-Fi Access Point Explicit Save (`WifiSection.tsx`, 22 November 2026)

- `features/settings/components/wifi-section/WifiSection.tsx` composes two Cloudflare-inspired settings modules without an enclosing card: router networks and the provisioning Access Point. Both modules use an RTL two-column layout (section context on the right, controls/current values on the left) that collapses to one column on narrow screens. `WifiNetworksSection` presents saved networks in their existing connection order with inline edit/delete actions; add/edit forms stay in the list flow and use the shared field/button components without nested cards. New network credentials remain in local draft state until validation and save; cancel never mutates `wifiNetworks`. `wifiValidation.ts` enforces the firmware's five-network limit, SSID (1..32 UTF-8 bytes), open or WPA passphrase (8..63 UTF-8 bytes), and exact duplicate detection. Removing the last saved network is preceded by a visible warning that the ESP32 restarts into its provisioning AP mode.
- `WifiAccessPointCard` keeps the provisioning AP read-only until edit and displays the current SSID/default mode plus whether a custom password is stored. `WifiAccessPointEditor` owns its labeled fields, byte counters, password reveal, inline validation, and explicit reset-to-default draft. `WifiNetworkEditor` and `WifiAccessPointEditor` share the same visual field rhythm: compact 32px label/metadata rows, 44px inputs, and reserved helper/error regions. Validation text replaces helper copy within the reserved region, preventing one invalid field from shifting its paired field or the form actions. Their two-column layout is container-aware and stacks below a 512px form width. Password visibility and reset actions use the shared dashboard `Button` primitive and 44px minimum touch targets; matching header heights preserve input alignment. The AP edit action uses the same icon family as network actions, while deletion retains the shared confirmation-aware `DeleteButton`. Failed Cloudflare saves restore the previous store value while retaining the attempted draft for retry. The explicit empty/empty reset maps to the device's MAC-derived default, and persistence remains on the existing `persistStoreConfigToCloudflare` path.

## 35. Segment ID Sync & `DELETE_SEGMENT (0x03)` v2 Protocol (22 November 2026)

- **`DELETE_SEGMENT (0x03)` v2 Binary Pin Fallback (`segmentPublishers.ts`, `ports.ts`, `deviceGatewayAdapter.ts`, `useSegmentManagement.ts`):**
  - `buildDeleteSegmentFrame(id, pin?)` and `publishDeleteSegmentCommand(id, pin?)` slice `id` to 31 characters and append `[pin:u8]` immediately after the `0x00` terminator when `pin` parses to an integer in `0..39`, preserving v1 `[0x03][id...][0x00]` when `pin` is omitted or invalid.
  - `IDeviceCommandPort.publishDeleteSegment` and `DeviceCommandAdapter.publishDeleteSegment` accept optional `pin`, and `useSegmentManagement` passes `target.pin` / `segment.pin` during segment and group deletion.
- **Deterministic Hardware Segment IDs (`segmentOperations.ts`):**
  - `createHardwareSegmentId(pin)` generates `gpio_<pin>` for valid physical ESP32 GPIO segments (`0..39`), while `planAddSegment` keeps random IDs for `placeholder` tiles, respects custom `createId` overrides, and leaves previously persisted Cloudflare/localStorage segment IDs intact on deserialization.
- **`state_sync` `ids` Map & Drift Diagnostics (`messageParser.ts`, `mqtt/init.ts`):**
  - `parseMqttStateMessage` parses optional `ids?: Record<string, string>` (trimmed `1..31` chars) alongside conditional `values`/`resolutions` spreads without emitting `undefined` keys.
  - `createMqttMessageHandler` logs `logMqttDebug` diagnostics when `parsedState.ids[pin]` differs from the dashboard store's segment ID without mutating dashboard `segment.id` references.
- **External Worker note:** Cloudflare Worker (`ESP_CFG_V2` serializer returning `C n=<count>` even for `n=0` and preserving `seg.id`) lives outside this repository.

## 36. Auxiliary ESP Nodes & Virtual Segments — Phase 1 (23 November 2026)

- **Unified Pin Space & Domain Module (`features/iot/utils/auxNodeUtils.ts`, `pinValidation.ts`, `config/types.ts`, `createConfigSlice.ts`):**
  - Extends managed pins to `0..39` (local ESP32 GPIO, deterministic ID `gpio_<pin>`) and `40..127` (virtual segments on auxiliary ESP boards, deterministic ID `vpin_<pin>`), supporting up to `16` auxiliary nodes (`nodeId: 1..16`), `1..32` pins per node, and `48` total active segments across the central hub.
  - Defines `AuxChipType` (`unknown | esp8266_01 | esp8266_12 | esp32 | esp32_c3 | esp32_s3`), `AUX_CHIP_CODE_MAP` (`0..5`), `AuxNodeConfig`, optional `isVirtual`/`nodeId`/`remotePin` on `Segment`, and `auxNodes` CRUD + live `online` sync in `ConfigSlice`.
  - Provides strict IEEE 802 MAC validation (`parseAndValidateMac`, rejecting all-zero, broadcast, and multicast addresses), UTF-8 byte-safe 31-byte name truncation, and pure lifecycle planners (`planCreateAuxNode`, `planUpdateAuxNode`, `planRemoveSegmentWithAuxRestore`).
- **Binary MQTT Opcodes & State Sync (`protocol.ts`, `segmentPublishers.ts`, `ports.ts`, `deviceGatewayAdapter.ts`, `messageParser.ts`, `mqtt/init.ts`, `useConnectionStrategy.ts`):**
  - Adds `UPSERT_AUX_NODE (0x0F)`, `DELETE_AUX_NODE (0x10)` (with cascade flag & optional 6-byte MAC fallback), and `ADD_VIRTUAL_SEGMENT (0x11)` (with shared 5-byte PWM / 9-byte ADC trailing metadata).
  - Widens pin guards on `0x03`, `0x05`, `0x0B`, `0x0C`, `0x0D`, and `0x0E` from `0..39` to `0..127`.
  - Parses optional `virtual` & `nodes` fields in `state_sync` (updating `auxNodes[].online`) and `aux_node_ack` confirmation messages on both MQTT and Local WebSocket transports while staying backward-compatible with legacy payloads.
- **Dashboard UX (`AuxNodeModal.tsx`, `VirtualPinSelector.tsx`, `AddSegmentForm.tsx`, `GroupHeader.tsx`, `TrellisGroupView.tsx`, `CanvasGroupNode.tsx`, `CardFooter.tsx`, `CardBody.tsx`, `AnalogOutputBody.tsx`, `AnalogInputBody.tsx`):**
  - Users can register/edit auxiliary ESP boards via the header, sidebar, or Modules workspace (`افزودن برد کمکی (ESP)`), automatically creating a dedicated group with `pinCapacity` virtual placeholder slots (`isVirtual: true, nodeId`) and displaying a compact `chip · MAC · used/cap` badge with online dot on Grid, Trellis, and Canvas group headers.
  - Clicking a virtual placeholder opens `AddSegmentForm` pre-configured in **برد کمکی (مجازی)** mode for that board with chip-filtered Remote GPIO buttons (disabling occupied remote pins); active virtual cards display `Remote GPIO X · vPin Y`, deleting a virtual segment sends `0x03` and restores its placeholder slot, and deleting an auxiliary group sends cascading `0x10`.
- **Cloudflare & `ESP_CFG_V2` (`mappers.ts`, `buildEspConfig.ts`, `useCloudflarePush.ts`):**
  - Persists `auxNodes` and virtual segment metadata (`isVirtual`, `nodeId`, `remotePin`) across Cloudflare KV serialization/deserialization and watches `auxNodes` in `useCloudflarePush`.
  - Exports `buildEspCfgV2Text` emitting `E n=...` / `E id=... mac=... cap=... chip=... name=...` records before `C n=...` and appending `virt=1 node=... rpin=...` strictly on virtual `S ...` lines.

## 37. Workflow-Tailored Forms, Official `dissolve-ui` `ProgressSteps` & Copy De-Slopping (23 November 2026)

- **Official `dissolve-ui` Stepper (`components/dissolve/{progress-steps.tsx,progress-steps.core.ts,kit.ts,react.ts}`, `dissolve.json`, `features/iot/components/styles/themeStyles.ts`, `app/globals.css`):**
  - Installed directly via `dissolve-ui add progress-steps --web` (`variant="numbers"` and `variant="bars"`), with resolved `--dissolve-*` tokens emitted by `themeStyles.ts` to match `.dark`/`.light` polarity and custom `--accent3` / `--accent3-foreground` with zero hardcoded blue fallbacks.
  - Extended `progress-steps.core.ts` with direction-aware RTL layout mirroring (`X` coordinates, `transform-origin: right center`, hit target positioning, line fill front, and `bars` dust flow) and an optional `reducedMotion` prop wired to `animationsEnabled`.
- **Distinct Form Architecture per Workflow:**
  - **Hardware Wizard (`AddSegmentForm.tsx` + `useAddSegmentForm.ts` + subcomponents):** Keeps the 3-step `ProgressSteps` wizard (`نوع قطعه` → `پایه و رفتار` → `نام و گروه`) tailored for branching hardware configuration (2×2 type cards, board switcher, GPIO quick-picks, progressive-disclosure PWM/ADC accordions, live step-3 summary strip), stripped of redundant subtitles, footer hints, and obvious info boxes.
  - **Direct Split Rule Builder (`AutomationForm/index.tsx` + `AutomationFields.tsx` + `ActionBuilder.tsx`):** Purpose-built single-screen 2-column split rule builder (title + compact 3-way `زمان‌بندی / تایمر / دما` switcher, trigger fields on leading column, live `ActionBuilder` on trailing column, unified `accent3` active state) with zero wizard pagination.
  - **Single-Panel Inline Composer (`MacrosSection.tsx` + `MacroConditionEditor.tsx`):** Direct expandable single-panel composer (live glyph header, title + `DashboardIconPicker` row, inline actions list, one-click save) above the custom-button grid.
- **Icon, Surface & Copy De-Slopping:**
  - Expanded `components/ui/hugeicons-groups/{controls,shell,media}.tsx` with `Activity`, `Cpu`, `Power`, `ShieldCheck`, `Waves`, `Bell`, `Lock`, `Zap`, `Volume2`, `Smartphone`, `Monitor`, and `Share`, migrating drifted `lucide-react` imports across workspace, module, automation, Stability (`HapticsToggle`, `WakeLockToggle`, `PermissionsStatusCard`, `PwaInstallCard`, `BackupRestoreSection`), `PermissionsOnboardingModal`, `WorkflowEmptyState`, and `MacroSidebar`.
  - Fixed a React button-reconciliation submit cascade in `AddSegmentForm.tsx` where unkeyed ternary `<m.button>` nodes mutated `type="button"` to `type="submit"` synchronously during the Step 2 → Step 3 click (triggering immediate `<form onSubmit>` and resetting to Step 1); both buttons now carry distinct `key` props and `handleNext` calls `event.preventDefault()`.
  - Unified interactive switches, active tabs, and primary CTAs across Stability (`AnimationsToggle`, `LowDataToggle`, `HapticsToggle`, `WakeLockToggle`, `PermissionsStatusCard`, `PwaInstallCard`), `PermissionsOnboardingModal`, Conditions (`ConditionActionsList`, `AnalogRangeRuleEditor`, `AnalogRangeRuleCard`), and Macros (`MacroActionCard`, `MacroConditionEditor`) from mismatched blue `accent4` to `accent3` / `accent3-foreground`, aligned saved-state buttons in `MqttSection`/`WifiSection` to semantic `success`, and fixed cancel-button hovers in `WifiNetworkEditor`/`VoiceCommandEditor`.
  - Removed triple-stacked headings, duplicate outer descriptions, decorative static pill badges (`WorkflowEmptyState`), telemetry badges (`BackupRestoreSection`), unreadable `text-[9px]` hints (`MqttQosSelector`), trailing colons, and legacy «سگمنت» copy across `WorkspaceSection.tsx`, `navigation.ts`, `SegmentList`, `AutomationList`, `AuxNodeModal`, `AudioToggleButton`, `CloudflareIntegration`, and Settings subcomponents.
- **Typographic Hierarchy & Visual Guidance Pilot (`WorkspaceSection.tsx`, `AddSegmentForm.tsx`, `PinSelector.tsx`, `VirtualPinSelector.tsx`, `ButtonModeSelector.tsx`, `AnalogInputSettingsPanel.tsx`, `FormDetailsInput.tsx`, `DashboardIconPicker.tsx`, `progress-steps.core.ts`):**
  - Established a distinct descending type scale for `خانه → پالایه و ماژول‌ها → افزودن قطعه جدید`: commanding `<h1>` (`text-2xl sm:text-[1.75rem] lg:text-[2rem] font-bold`), `size="lg"` `ProgressSteps` with bold active label, direct step-level `<h2>` anchors (`text-lg sm:text-xl font-bold`), full-contrast `<h3>`/`<Label>`/`<legend>` titles (`text-sm font-bold text-text-primary`), tactile option cards (`text-sm sm:text-[15px] font-bold` + `text-xs sm:text-[13px] text-text-secondary`), mobile-safe `h-11 text-base sm:text-sm` inputs/selects, whitespace-driven group separation (`space-y-7` vs `space-y-3`), and fixed RTL label/trigger ordering in `DashboardIconPicker`.

## 38. ESP32 Rule Guard Conditions (`0x12`/`0x13`) & Multi-Condition Custom Buttons (26 November 2026)

- **Multi-Condition Custom Buttons (`MacroAction.conditions` / `conditionLogic`):**
  - `MacroAction` supports multiple `conditions?: MacroActionCondition[]` combined with `conditionLogic?: "and" | "or"` (`"and"` default), while retaining read-time fallback compatibility for legacy single `action.condition` (`getMacroActionConditions`, `evaluateMacroConditionList`, `normalizeMacroRecord`, `validateMacroDraft`).
  - `ActionConditionsEditor.tsx` provides the shared multi-condition UI builder, wrapped by `MacroConditionEditor.tsx` (allowing `time_range` + all segment parameters + per-condition `failureMessage`) inside `MacroActionCard.tsx` and `MacrosSection.tsx`.
- **Hardware Guard Conditions on Digital & Analog Input Rules (`0x12` & `0x13`):**
  - Digital input rules (`highActions`/`lowActions`, expanded to `MAX_RULE_ACTIONS_PER_SIDE = 6`) and `analogRanges` each support up to `MAX_RULE_CONDITIONS_PER_ACTION = 4` `RuleGuardCondition` entries (`digital_input`, `analog_input`, `digital_output`, `analog_output` across local GPIO `0..39` and virtual pins `40..127`) with `"and" | "or"` logic and allow multiple actions sharing the same `reqHold` trigger mode.
  - `segmentPublishers.ts` keeps legacy Opcodes `0x05`/`0x0B`/`0x0E` when unconditional and `<= 4` digital actions, automatically switching to `UPDATE_RULE_CONDITIONAL (0x12)` (14-byte digital action headers + 6-byte `RuleCondition` records) or `UPDATE_ANALOG_RANGE_RULES_CONDITIONAL (0x13)` (12-byte range headers + 6-byte `RuleCondition` records) when guard conditions or >4 digital actions are present.
  - Shared `RuleGuardConditionsEditor` (`ActionConditionsEditor.tsx`) is integrated into `ConditionActionItem.tsx`, `ConditionActionsList.tsx`, `ConditionSegment.tsx`, `ConditionsSection.tsx`, and `AnalogRangeRuleCard.tsx`.
  - Firmware decodes `0x12`/`0x13` via `uniuno::rule_codec`, persists guard conditions in `NvsSegmentStorage` (`STORAGE_VERSION = 7`, keeping V2..V6 backwards compatibility), stores per-pin `RuleConfig*` on the heap only for active rule owners (saving `.dram0.bss`), and evaluates conditions using a pre-action snapshot via `ConditionEvaluator` in `RuleEngine`, `DoubleClickEvaluator`, `HoldTimeEvaluator`, and `AnalogRangeEvaluator`.

## 39. Mobile-First Add Segment Top Layout & Categorized Icon Picker Sheet/Modal (27 November 2026)

- **Mobile-First `WorkspaceSection` & `AddSegmentForm` Header/Step-0 Consolidation:**
  - `WorkspaceSection.tsx` condenses its mobile (`< md`) `<header>` into a single horizontal row (`<h1>` + compact `برد کمکی` trigger) without repeating the `DashboardBreadcrumb` parent kicker or 40px icon badge (retained at `md:`+). `MobileSubsectionTabs` switches to an equal-width grid (`grid-cols-2` / `grid-cols-3` with `min-h-10` targets) whenever `items.length <= 3` (`MODULES_TABS`, `AUTOMATIONS_TABS`) while keeping horizontal snap scroll for `SETTINGS_TABS`.
  - `AddSegmentForm.tsx` adapts `ProgressSteps` size responsively (`size="md"` below `640px`, `size="lg"` on `sm:`+), removes the redundant Step 0 double heading, and uses compact 2-column type & board selection cards (`grid-cols-2`, tighter mobile padding) so Step 0 renders cleanly above the fold on narrow phones.
- **Categorized Line Icons (`features/iot/utils/iconCatalog.ts`, `lucideSegmentIcons.ts`, `icons.ts`):**
  - Expands `LAZY_ICON_LOADERS` and `AVAILABLE_ICONS` from 58 to 158 smart-home/UI line icons by adding 98 `lucide-react` wrappers in `lucideSegmentIcons.ts` behind a single shared lazy dynamic `import()`, keeping `Cpu` (`CircuitBoard`) and `Layers` (`Layers01`) static and preserving all 60 historical keys.
  - `iconCatalog.ts` organizes every line icon into 8 Persian folders (`روشنایی و برق`, `اقلیم و دما`, `امنیت و ورود`, `خانه و اتاق‌ها`, `رسانه و صوت`, `سنسور و پایش`, `شبکه و سخت‌افزار`, `عمومی و کاربردی`) with Persian labels and bilingual search keywords.
- **Global Sheet/Modal `DashboardIconPicker` (`components/reui/{dashboard-icon-picker.tsx,line-icon-picker.tsx,c-emoji-picker-1.tsx}`):**
  - Replaces the inline accordion and double-bordered `CEmojiPicker1` wrapper in `DashboardIconPicker` across both `AddSegmentForm` (`FormDetailsInput.tsx`) and `MacrosSection.tsx` with a clean `44px` trigger + quick-clear button that opens a portal-mounted Bottom Sheet (`< md`) / centered Dialog (`md:`+).
  - `CEmojiPicker1` adds a `bare` unboxed mode with responsive `columns="auto"` and `size="lg"` touch cells (zero horizontal overflow). `LineIconPicker` mirrors `EmojiPickerPanel` with a bilingual search bar, 8-folder tab bar with scroll-spy & jump-to-section, sticky folder headers, `44px` icon cells, and a live preview footer.

## 40. Workflow Magnetic-Port Validation Hot Path (29 November 2026)

- **Reusable connection validator (workflowGraphEvaluator.ts, workflowEngine.ts):** `createWorkflowConnectionValidator(edges, nodes, sourceId)` builds the node lookup, outgoing adjacency index, and source duplicate-target set once for a stable graph snapshot. Its returned candidate validator reuses one visited set and queue while checking multiple target ports. The existing `canConnectWorkflowPorts` API remains backward-compatible by creating a one-shot validator.
- **Canvas magnetic targeting (nodeMotion.ts):** `findMagneticInputPort` creates one validator per pointer-frame candidate scan instead of invoking `canConnectWorkflowPorts` for every nearby node. This removes repeated full-edge adjacency reconstruction for each candidate while preserving nearest-valid-port selection, self-loop rejection, duplicate-edge rejection, trigger-node rejection, and directed-cycle detection.
- **Measurement status:** This is an algorithmic allocation/work reduction confirmed by source inspection, not a measured CPU percentage. Benchmark representative sparse/dense workflows and verify interaction latency before claiming a runtime speedup.

## 41. MQTT Pending Pin Patch Reuse (29 November 2026)

- **`features/iot/services/mqtt/init.ts` (`createStateUpdateQueue`):** When a pin already has a pending entry in the active queue buffer, merge the new state and telemetry fields into that existing fixed-shape patch object rather than allocating and replacing a new object for every packet. Allocate only when a pin first enters the pending buffer; bounded-queue eviction, last-state/telemetry merge semantics, double-buffer isolation, and frame scheduling remain unchanged.
- **Measurement status:** Source-level allocation reduction for repeated updates to the same pending pin. Validate under burst MQTT traffic with allocation sampling and confirm state/telemetry coalescing before assigning a runtime percentage.

## 42. Lazy Magnetic-Port Graph Indexing (29 November 2026)

- **`features/iot/components/canvas/nodeMotion.ts` (`findMagneticInputPort`):** Resolve the default input anchor directly from node coordinates (same rounded midpoint as `getPortAnchor(node, "in")`) to avoid allocating a temporary point object for every candidate. Defer creation of the graph connection validator until the first candidate is inside the current snap radius; pointer frames with no nearby candidates now avoid building node/edge indexes entirely. A single validator is still reused for all in-range candidates in that scan.
- **Behavior:** Candidate iteration order, nearest-valid-target selection, snap-radius boundary, and cycle/duplicate/trigger checks are unchanged.
- **Measurement status:** Source-level allocation and skipped-work reduction; confirm on dense workflows using pointer traces before assigning a runtime percentage.

## 43. Canvas Wire Geometry Pair Cache (29 November 2026)

- **`features/iot/components/canvas/CanvasWiresLayer.tsx`:** Cache Bezier wire geometry by the immutable source/target node-rectangle object pair using nested `WeakMap`s. When the canvas node map changes, the layer still checks connections, but geometry is recalculated only for edges whose source or target rectangle reference changed. Unchanged geometry objects retain identity, allowing memoized wire and particle items to skip unnecessary renders. Weak keys allow obsolete rectangle snapshots to be collected without an unbounded strong-reference cache.
- **Behavior contract:** Node rectangle updates must remain immutable (replace the changed rectangle object). This matches the Canvas state update model; in-place mutation would invalidate reference-based caching and is not supported by the cache.
- **Measurement status:** Reduces repeated Bezier construction and stabilizes memoized child props for unaffected edges at source level; confirm with a node-drag trace on a dense canvas.

## 53. Allocation-Free Canvas Wire Particle Track Sampling (8 December 2026)

- `lib/gpuLut.ts` adds a caller-owned packed-buffer Bezier sampler that reuses bounded module scratch arrays instead of allocating three temporary typed arrays, a point array, and per-sample objects for every wire.
- `wireParticleGeometry.ts` writes directly into each immutable track's `Float32Array`; sample count, equal-arc interpolation, two-decimal coordinate rounding, particle timing, and rendering output remain unchanged.
- CodSpeed baseline on `main` (commit `7628091`): cold construction of 96 tracks costs 22.9 ms simulated CPU, with `sampleEqualArcCubicBezier` accounting for 91.2%. Re-measure the same benchmark after this change; no improvement percentage is claimed before a comparable run.

## 44. Skip Pin-State Subscriptions for Unbound Canvas Wires (29 November 2026)

- **`features/iot/components/canvas/CanvasWiresLayer.tsx`:** Separate the static SVG wire renderer from the pin-aware subscription wrapper. Connections without a `pin` now render with `isActive=false` and do not subscribe to the global IoT store. Signal-particle components are also mounted only for pin-bound connections. This removes inert Zustand subscriptions (and unused particle component instances) from non-device workflow/structural wires while preserving active-state rendering for bound wires.
- **Behavior:** Pin-bound wires retain the same selector and active styling; unbound wires remain inactive and keep the same geometry/highlight appearance.
- **Measurement status:** Subscription count is reduced by the number of unbound connections; verify with a representative Canvas store-update profile before claiming an overall CPU percentage.

## 45. Reuse Immutable Bezier Curve Input for Particle Keyframes (29 November 2026)

- **`components/motion/composited-bezier-particle.tsx`:** Pass the existing immutable curve object directly to the bounded keyframe cache instead of allocating a second object containing the same eight coordinates whenever a particle effect initializes or its geometry changes. The effect still depends on the individual numeric coordinates, duration, delay, and reduced-motion state, so animation restart semantics remain unchanged.
- **Measurement status:** Removes one short-lived object allocation per keyframe lookup; this is a narrow allocation cleanup, not a claim of frame-time improvement.

## 46. Consolidate Canvas Wire Pin-State Subscription (29 November 2026)

- **`features/iot/components/canvas/CanvasWiresLayer.tsx`:** Replace the two independent Zustand subscriptions per pin-bound connection (wire styling and signal particles) with one shallow-compared selector at the layer boundary. The selector derives an ordered boolean snapshot for the current connection list. Both memoized wire rendering and particle mounting consume the same snapshot; only active pin-bound connections mount particle components.
- **Expected work reduction:** Store notifications execute one selector instead of up to two selectors per pin-bound edge. Shallow equality prevents the layer from rerendering when unrelated store fields change or pin values remain unchanged. A pin-state change still updates the affected visual state without changing MQTT/device behavior.
- **Measurement status:** Subscription fan-out is reduced structurally. Confirm render counts and interaction frame times on a large canvas before assigning a runtime percentage.

## 47. Consolidate Canvas Group Store Selectors (29 November 2026)

- **`features/iot/components/canvas/CanvasGroupNode.tsx`:** Combine group icon, auxiliary-node lookup, auxiliary segment count, modal action, and group pin counts into one `useShallow`-compared Zustand selector. The previous implementation registered five subscriptions per group node; the consolidated selector registers one and returns a shallow-stable snapshot. The same fields and derived values feed the existing UI, so group status, auxiliary-board controls, and pin counts retain their behavior.
- **Measurement status:** Reduces subscription registrations and selector fan-out from five to one per group node. Validate large-canvas store-update profiles; no measured frame-time percentage is claimed.

## 48. Single-Pass Canvas Wire Element Assembly (29 November 2026)

- **`features/iot/components/canvas/CanvasWiresLayer.tsx`:** Assemble SVG wire elements and active particle elements in one indexed pass over the connection list, rather than running two independent `map` traversals. The particle array is populated only when particle animation is enabled and the corresponding pin is active; inactive and unbound connections no longer create null particle entries or inactive particle component elements. The existing geometry cache and bounded keyframe cache remain intact.
- **Behavior:** Wire ordering, connection keys, active-state styling, particle timing, and animation gating remain unchanged.
- **Measurement status:** Removes one full connection-list traversal and avoids inactive particle element creation per render. Validate with a dense-canvas React profiler trace.

## 49. Coalesce Canvas Viewport Measurement and Reuse Touch Iterators (29 November 2026)

- **`features/iot/components/canvas/useSheetViewportGestures.ts`:** Coalesce ResizeObserver, window resize, and captured scroll notifications into one `requestAnimationFrame` measurement. The initial container measurement remains synchronous; subsequent measurements are performed at most once per frame, and a pending frame is cancelled during cleanup. This avoids repeated `getBoundingClientRect` reads and redundant state checks during bursts of nested scrolling/resizing.
- **Touch gesture allocation:** Replace temporary `Array.from(Map.entries())` arrays when initializing pinch and transitioning from pinch to one-finger pan with direct Map iterator reads. Pointer ordering and the existing gesture state machine remain unchanged.
- **Behavior:** No change to pinch anchors, pan thresholds, pointer identity, gesture handoff, viewport rounding, or commit timing.
- **Measurement status:** Bounds container measurements to one per animation frame during event bursts and removes two short-lived arrays on gesture transitions; validate with nested-scroll and multi-touch traces.

- **Focal zoom correctness:** The wheel handler refreshes the container's client rect synchronously before calculating the pointer anchor. This keeps wheel zoom accurate when a captured page/nested scroll occurred earlier in the same frame, while resize/scroll observer notifications remain coalesced.

## 50. Zero Browser-Default Controls, Themed Tooltips & Official Dissolve Core Lessons (29 November 2026)

Hard-won invariants established while eliminating all remaining native browser tooltips/form chrome and replacing lookalike stubs with official `dissolve-ui` cores:

- **Verify real `dissolve-ui` cores instead of writing stubs:** Inspect/fetch official `dissolve-ui` `*.core.ts` implementations (using a temporary directory that is deleted afterward) and mount them via `components/dissolve/{kit.ts,react.ts}`. Never leave simplified CSS/dot lookalikes in `components/dissolve/`; adapt only geometry, `--dissolve-*` tokens, `animationsEnabled`, and RTL handling while preserving the official physics and state machines.
- **Canvas 2D color resolution & monochrome polarity contrast (`toggle.core.ts`):** Canvas 2D cannot evaluate CSS `var(...)` expressions directly; always resolve thumb/fill tokens against live DOM elements (`getComputedStyle` + `rgbOf`) on theme change and flip start. On monochrome themes where thumb and track flip opposite polarity simultaneously (e.g. Graphite Dark `#ededed` ↔ `#0f0f10`), linear RGB interpolation turns flying grains the exact same mid-gray as the half-faded track; offset the grain color transition curve and add a subtle opposite-polarity hairline rim peaking mid-flight whenever `|lum(from) - lum(to)| > 0.45`.
- **RTL safety for transform-driven Dissolve cores (`toggle.core.ts`, `elastic-slider.core.ts`):** Set `direction: ltr` on the core host so `left: 0`, `translate3d(...)`, clip boundaries, anchored-end rubber-band stretch, and rolling digit order never invert under `<html dir="rtl">`, while putting `dir="auto"` on Persian label spans and supporting both ASCII (`0–9`) and Persian (`۰–۹`) digits in rolling odometers.
- **Prevent `layout()` thrash on inline React closures in `useDissolveCore`:** Inline props like `formatValue={(v) => `${v}%`}` receive a new function reference on every parent render during drag. Never trigger full `layout()` on function-prop identity changes in `core.update()`; instead guard value writes by comparing the formatted string, line height, and visibility before mutating digit columns. Scale rubber-band `REACH` proportionally on narrow tiles (`min(46, max(18, W * 0.14))`) so compact PWM dimmer cards stretch cleanly without overflowing neighboring tiles.
- **Single-track switches & native HiDPI sizing:** Never wrap `GrainToggleEffect` inside an outer button that also paints a bordered switch track/background (avoiding nested double tracks), and prefer native presets (`size="xs"` `36×20` for compact `CardFooter`, `AnalogRangeRuleCard`, and Workflow Studio switches) over CSS `scale(...)` so Canvas DPR backing stores remain pixel-sharp.
- **Zero native browser tooltips across the entire dashboard:** Never emit native HTML `title="..."` attributes on interactive elements or `<title>` children inside decorative SVGs (decorative SVGs remain `aria-hidden="true"` when the owning control already has an accessible label). Use `@/components/ui/tooltip` (`TooltipContent` layered at `z-[150]` above modals/portals with explicit `dir="rtl"` even inside `dir="ltr"` GPIO pin grids), strip `title` passthrough in `components/ui/select.tsx`, and wrap `disabled` buttons (e.g. occupied GPIO pins in `PinSelector`/`VirtualPinSelector`) in `<span className="inline-flex">` on `TooltipTrigger` so hover tooltips still work on disabled controls.
- **Dust DOM snapshot fidelity & zero-ghost hiding (`kit.ts`, `engine.ts`, `dust.tsx`):** In `kit.ts`'s `capture(node)`, set `ctx.textAlign = "left"` and `ctx.direction` from computed style before `fillText(word, b.left - r.left, ...)` so Persian RTL text snaps to exact `Range.getClientRects()` positions instead of shifting left. Always keep a dissolving DOM node mounted until `capture()` resolves before mutating React list state, and disable CSS/Motion opacity transitions (`transition-none` / `{ duration: 0 }`) while `dissolving === true` so the underlying element hides on frame 0 with zero ghosting underneath the grain canvas.
- **Controlled-drag safety & Canvas token probing (`ruler-picker.core.ts`, `number-ticker.core.ts`):** When a controlled parent binds both `onChanging` and `value` to `RulerPicker`, ignore `value` prop echoes in `update()` while `live || mode === "drag" || mode === "decay"` (without prematurely overwriting `emitted`, so `commit()` still fires `onChange` on rest). Always resolve `--dissolve-*` tokens through a temporary DOM `color` probe before passing them to Canvas 2D `fillStyle` (since nested `var(--accent3)` strings cannot be parsed directly by Canvas 2D), and enforce `direction: ltr` on `[data-dissolve="number-ticker"]` and `[data-dissolve="ruler-picker"]` so digits never reverse under RTL.

## Service Worker Cache Boundaries & Mobile Macro Imports (1 December 2026)

- **Navigation HTML:** Uses Network First. Successful same-origin HTML navigations are stored in a dedicated page cache capped at 24 entries; offline navigation falls back to the exact cached page, then the precached application shell.
- **Fonts and static assets:** Fonts remain Cache First with a 48-entry cap. Explicitly recognized static assets use the shell cache with a 160-entry cap; precache entries are retained outside that limit. Storage failures never block successful network delivery.
- **Dynamic requests:** Unknown same-origin GET requests are no longer intercepted or read from CacheStorage. API/dynamic data therefore cannot be replayed from stale service-worker entries or grow the static cache without bound. Cross-origin Worker/MQTT traffic and non-GET requests remain outside the handler.
- **Worker message trust boundary:** `SKIP_WAITING` and `GET_VERSION` require a same-origin page client within this Service Worker registration scope; out-of-scope, foreign-origin, malformed or non-client messages are ignored.
- **Cache migration:** The shell cache version is advanced so activation removes legacy shell entries created by the previous catch-all caching strategy.
- **Mobile macro dependency boundary:** `filterVisibleMacros`, `isMultiCharTextIcon`, and `MacroGlyph` live in `MacroSidebar/macro-utils.tsx`. The mobile dock imports this focused module instead of the desktop sidebar entry, avoiding a dependency on its Motion menu implementation. Macro filtering, icon rendering, and macro execution contracts remain unchanged.
- **Measurement status:** These are source-level cache-boundary and module-graph corrections. Device storage, cold-start time, memory use, and runtime bundle impact remain unmeasured until tested on representative Android/iOS devices and production bundle analysis.

## Dissolve Runtime Code Splitting (1 December 2026)

- The WebGL/Canvas grain engine is loaded only when an explicit destructive-item dissolve burst runs. Global toast creation never imports the engine runtime.
- The public dust.tsx API keeps its existing types, MAX_GRAINS, and synchronous cancelAll() contract. Cleanup does not trigger a network chunk load if no effect has ever used the engine.
- MAX_GRAINS is defined in the small engine.constants.ts module. Canvas snapshot drawing remains part of the destructive-item dissolve pipeline and is not used by toast rendering.
- engine.ts re-exports MAX_GRAINS and snapshot to preserve existing dissolve compatibility. Toasts use CSS-only entry feedback and skip it when dashboard motion is disabled.
- This is a source-level module-graph optimization. Bundle size and real-device startup impact must be confirmed by the production Bundle Analysis workflow; no runtime performance percentage is claimed.

## GitHub Automation, Provenance & Static Export (1 December 2026)

- Dependabot monitors the committed Bun dependency graph and GitHub Actions references on a weekly schedule. Minor and patch updates are grouped; major updates remain individually reviewable.
- CodeQL analyzes JavaScript/TypeScript and GitHub Actions workflow code on pushes and pull requests to `main`, plus a weekly full scheduled pass.
- The Android debug APK and OTA ZIP are each given a GitHub Artifact Attestation after the build output is verified. The attestation records signed build provenance for the exact artifact path and workflow identity; it does not provide production signing or change OTA activation policy.
- `scripts/compress-export.mjs` still generates Gzip/Brotli sidecars for the compression-aware local static server. It removes/skips those sidecars for GitHub Pages exports (where static sidecars are not content-negotiated) and Capacitor Android packaging (where duplicate asset variants are unnecessary).
- CI verifies each attested artifact with `gh attestation verify` before publication, pinning the expected signer workflow path and `refs/heads/main`; a failed or missing attestation blocks the upload/release step.

## Permissions Onboarding Mobile Layout (2 December 2026)

- The first-visit dashboard permissions dialog uses a mobile bottom-sheet alignment with dynamic viewport and safe-area-aware outer spacing. The dialog shell is height-constrained and non-scrolling; its permission list is the independently scrollable region, while the confirmation actions remain visible in a fixed footer region. The desktop centered-dialog presentation, permission selection, browser permission requests, consent persistence, and onboarding completion flow are unchanged.

## Mobile Navigation and Macro Code Boundaries (1 December 2026)

- `DashboardMain` loads `MobileDockNav` only after a browser media-query check confirms a viewport below 768px. Desktop sessions therefore do not request the mobile dock, voice-command gesture, or expandable-tab modules. The mobile dock remains mounted only while the viewport is in the mobile range; resizing across the breakpoint updates that state.
- The mobile dock's macro list uses the pure `macro-visibility.ts` filter, which has no icon-registry or UI dependency. Mobile navigation can determine whether a macro tab exists without importing the icon registry or macro glyph renderer.
- The macro tab content is a separate `MobileDockMacrosPanel` dynamic chunk and is requested only when the user opens that tab; its layout, filtering rule, execution callback, haptic feedback, and manage navigation are retained.
- The desktop MacroSidebar and mobile dock now consume the stable `useDashboardActions` context for macro execution rather than subscribing to the full dashboard context. Their macro execution, haptic feedback, and navigation callbacks are unchanged.
- The original `filterVisibleMacros` export remains available from the previous utility and MacroSidebar entry points for compatibility.

## Dashboard Context Subscription Boundaries (1 December 2026)

- Dashboard readiness uses the scalar `DashboardReadinessContext` / `useDashboardReadiness`; cloud-configuration loading remains in `DashboardStatusContext` / `useDashboardStatus`. `GroupFilterSelector` subscribes only to `isFullyReady`, while `DashboardMain` and `DashboardWorkspace` subscribe only to `isCheckingCloudConfig`, so changes to the other status signal do not invalidate those consumers.
- `ModulesWorkspace` remains on the combined compatibility context because it consumes `targetPlaceholderId` alongside multiple workspace actions; no additional one-off context is introduced.
- The shared voice-command pointer handler reads pin-dispatch actions through `useDashboardActions`; voice recognition, pointer capture, command matching, and execution semantics are unchanged.
- The desktop macro launcher is mounted only when the UI-free macro filter finds at least one visible macro. Empty macro configurations no longer trigger its dynamic chunk download.

## Responsive Desktop Sidebar Boundary (1 December 2026)

- `DashboardContainer` renders a lightweight, geometry-matched sidebar placeholder by default and loads `DashboardHeader` only when the viewport matches the desktop breakpoint (768px and wider). The placeholder preserves the collapsed/expanded width, header row, navigation rhythm, and footer height while the desktop module loads.
- Mobile and small-tablet sessions keep the desktop `MasterHeader`, animated navigation, clock, and voice-command module graph out of their client route. Resizing to desktop mounts the real header; resizing back removes it and returns to the lightweight placeholder.
- The sidebar's actual controls, persisted collapse state, navigation actions, and desktop visual structure remain owned by the original `DashboardHeader` and `MasterHeader` components.

### Responsive chunk analysis — 1 December 2026

The Bundle Analysis comparison between `26d291f` and `57d2ea1` confirms that the synchronous client dependency closure rooted at `DashboardContainer.tsx` dropped from 795 to 766 project modules. Summed project-module parts in that closure fell from 1,176,169 raw / 516,107 compressed bytes to 1,115,863 raw / 489,421 compressed bytes (net -60,306 raw / -26,686 compressed, about 5.1%). Baseline modules totaling 64,501 raw / 28,151 compressed bytes moved behind responsive or interaction-specific entries. Dedicated dynamic chunks: desktop sidebar 33,574 / 15,718 bytes; mobile dock 37,090 / 15,573 bytes; macro panel plus local utility 4,992 / 2,035 bytes (raw / compressed). These are WebView JavaScript chunk measurements, not APK size or runtime LCP claims. Full methodology: `docs/performance/RESPONSIVE-CHUNK-BOUNDARIES-2026-12-01.md`.

## Isolated Desktop Macro Subscription (1 December 2026)

- The footer's desktop macro launcher now lives in a small `DesktopMacroSidebarSlot` child. Only that child subscribes to the macro list to decide whether the dynamic MacroSidebar should mount.
- Macro additions, removals, or title changes no longer cause `DashboardMain` itself to re-render solely to update the footer launcher. The main workspace shell retains its existing readiness, navigation, and banner subscriptions.
- The slot is mounted only at the desktop breakpoint and preserves the exact existing macro visibility predicate and menu behavior.

## Continuous Verification Gates (1 December 2026)

- The code-quality workflow runs Biome lint, TypeScript typecheck, the repository's existing Node domain/protocol test suite, and a format gate scoped to source files changed in the current push or pull request. The formatter runs only on the runner and the job fails if it would modify a changed file; it never commits formatter output.
- The workflow has a 20-minute job timeout to bound runner consumption. Oxlint remains diagnostic-only with `continue-on-error`, while Biome, typecheck, formatting, and existing tests are blocking gates.
- No new UI-detail tests were added. Existing MQTT ordering/resilience, state-sync, SWR, voice/domain-contract, virtual-segment, and legacy-seam tests are now executed on every main push and pull request.

## AI-assisted GitHub Actions Failure Review (8 December 2026)

- `.github/workflows/ai-actions-failure-review.yml` listens for completed Actions runs on `main` and analyzes failed, timed-out, action-required, or startup-failure conclusions. Pull-request runs and the analyzer's own runs are excluded. A manual `workflow_dispatch` input accepts a prior run ID for historical diagnosis, with repository, branch, event, workflow, and conclusion validation.
- The workflow reads run metadata, failed job/step summaries, and failed-step logs through the GitHub CLI/API. It never checks out the failed run's commit; it checks out only trusted `main` for the prompt. Logs are bounded to 120,000 characters and passed as untrusted text.
- GitHub Copilot CLI is invoked through `actions/ai-inference@v3`. The repository secret `ADMIN_GITHUB_TOKEN` is mapped only to `COPILOT_GITHUB_TOKEN` for the inference step; it must be a personal fine-grained PAT with account-level `Copilot Requests` and no unnecessary repository write/admin permissions. The short-lived `GITHUB_TOKEN` is limited to read-only Actions API access. No Copilot CLI tools or GitHub MCP tools are enabled. Failure context is line-indented before prompt templating so arbitrary run titles and logs cannot corrupt the `.prompt.yml` structure. The report is written to the analyzer run summary and uploaded as a 30-day artifact; no issue, PR, commit, retry, deployment, or application mutation is performed.
- Copilot installation/inference failures do not hide the original failure: a fallback report retains run metadata and failed job/step evidence. The report remains advisory and requires maintainer verification before code changes.

## Mobile Dock First-Paint Continuity (1 December 2026)

- The viewport-gated mobile dock now has a lightweight, non-interactive placeholder matching the real dock's fixed position, rounded shell, border, surface, spacing, and safe-area offset. It is rendered in the initial mobile HTML and remains visible while the interactive dock chunk loads.
- The placeholder is hidden at desktop widths and carries no event handlers, icon registry, Motion, or voice-recognition dependencies. The real dock replaces it when its dynamic import resolves.

### Existing test-suite status

The existing Node suite is executed as a non-blocking diagnostic because several legacy assertions currently disagree with the live contracts (including MQTT status-store mocks, discovery ordering, binary frame inputs, Cloudflare cache-busting, default font, and SWR epoch expectations). These failures were present in untouched protocol/configuration areas and were not “fixed” by changing backend behavior. Reconcile the test contracts in a separate, domain-reviewed task before promoting the suite to a required gate.

## 3D Spatial View Display Mode (`spatial`) (1 December 2026)

- **Fourth workspace display mode (`WorkspaceDisplayMode = "grid" | "trellis" | "canvas" | "spatial"`):** Selectable in both desktop `WorkspaceViewModeSelector` (`فضای سه‌بعدی`) and mobile `MobileDockNav` (`سه‌بعدی`), persisted via `iot_workspace_display_mode`, and dynamically loaded (`ssr: false`) via `IoTWorkspace.tsx` (`./spatial/SpatialWorkspace`) with a dedicated `SpatialModeSkeleton`.
- **Architecture (`features/iot/components/spatial/`):**
  - Pure `three` WebGL scene (`spatialSceneEngine.ts`, `spatialGroundBuilder.ts`, `spatialNodeMeshBuilder.ts`, `spatialTheme.ts`) paired with a perspective-synchronized CSS3D React overlay (`spatialCss3dSync.ts`, `SpatialNodeHtml.tsx`) inside the same React tree so real Dashboard contexts (`useIoTStore`, `LazyMotion`, `TooltipProvider`, `CardBody`, `SegmentActions`, `CanvasGroupBody`, optimistic pin state, ACK, Auto-Off) execute directly with zero parallel IoT state and zero per-frame React re-renders.
  - **Tabletop lying-flat orientation & rounded physical realism:** Every segment and group lies flat with its rubberized base undercut flush on `Z = 0` and its interactive UI surface facing straight up toward the sky (`frontFaceAnchor.rotation.x = -Math.PI / 2`). Rounded-corner chamfered `ExtrudeGeometry` slabs (`SPATIAL_CORNER_RADIUS = 0.14`, matching card `rounded-[14px]`) use `MeshPhysicalMaterial` with clearcoat, bead-blasted bump/roughness textures, brushed metallic top bezels, recessed perimeter LED status grooves, and soft rounded-rectangle contact shadows.
  - **Full 3-axis interaction, collision pushing & tactile toggle bounce:** Demand-rendered WebGL loop with `RoomEnvironment` PBR reflections, `2048×2048` soft directional shadows, procedural anti-aliased infinite-feel floor grid with major intersection ticks, `OrbitControls` mounted strictly on the sibling WebGL `<canvas>` (`renderer.domElement`, with overlay wheel forwarding) so native pointer capture never intercepts React card button/slider clicks, parallax-free top-plane floor dragging & horizontal resizing backed by an iterative BFS floor collision solver (`resolveSpatialFloorCollisions`) so colliding modules push each other cleanly without overlapping, a tactile 3D vertical press-and-rebound spring animation (`triggerNodePressPulse` / `applySpatialNodePressOffset`) on digital output toggles, full 3-axis resizing (`W`, `L`, and header `ArrowUpDown` `+Z` elevation), footer-portaled `SpatialChromeBar`, and graceful `SpatialWebGLFallback`.
- **Storage isolation (`spatialStorage.ts`):** Uses independent versioned keys (`iot_spatial_layout_${subMode}_v2`, `iot_spatial_camera_${subMode}_v2`, `iot_spatial_settings_v2`). On first entry into an empty sub-mode, deterministically migrates existing 2D Free Canvas positions (`readStoredCanvasNodes`, read-only) onto the 3D floor; resetting 3D layout clears only 3D spatial keys without mutating `iot_canvas_*`.

## Mobile PWA updates

- The browser-installed mobile experience uses the existing Next.js static export and web app manifest. The Service Worker is registered only for mobile browsers; Capacitor native builds use the separate Capgo updater flow, and desktop browsers do not register this mobile worker.
- During installation, the worker downloads the application shell, stages same-origin Next.js static scripts/styles and local fonts referenced by that shell, and opportunistically caches manifest icons. A required shell/chunk/style download failure aborts installation, leaving the currently active worker and cache in place.
- The new worker remains in the browser's `waiting` state until the user explicitly chooses **Apply update** in Settings. The page sends `SKIP_WAITING`, the worker activates and claims clients, and the page reloads on `controllerchange`.
- Navigation uses network-first delivery with cached-page/shell fallback. Same-origin static assets and fonts use cache-first delivery with bounded caches. API paths, Worker endpoints, MQTT/WebSocket traffic, and cross-origin requests bypass Cache Storage. Previous versioned and legacy dashboard caches are removed only after the replacement worker activates.
- This browser-managed update mechanism changes web assets only; it is separate from native APK/plugin updates and does not alter ESP32, MQTT, Worker, or database contracts.

## 51. Add Segment Wizard Composition and Demand-Loaded Icon Picker (2 December 2026)

- `AddSegmentForm` is a composition shell for `AddSegmentTypeStep`, `AddSegmentHardwareStep`, `AddSegmentDetailsStep`, `AddSegmentWizardStepFrame`, and `AddSegmentFormActions`. The form shell owns step orchestration and presentation only; the wizard intentionally has no dashboard-card preview.
- `useAddSegmentForm` remains the single owner of form draft state, hardware validation, GPIO collision/capacity checks, and segment creation. This UI work does not change ESP32 payloads, MQTT topics, auxiliary-node routing, Cloudflare persistence, store actions, or segment data contracts.
- `PinSelector` exposes a persistent, hover/focus/click-driven GPIO inspection panel for the recommended pin keycaps. It identifies an occupied pin's segment title, type, group, and stable ID, alongside classic ESP32 pin functions and hardware cautions (strapping, UART, JTAG, ADC2/Wi-Fi, input-only, and module-dependent PSRAM) sourced from `features/iot/utils/esp32PinMetadata.ts`. The panel is presentation-only: it does not relax occupied-pin blocking or alter validation, firmware payloads, or pin assignment behavior.
- `AuxNodeModal`, opened from the Add Segment flow, is rendered in a dedicated body portal. It traps focus, inerts other body children, locks scrolling until exit completion, restores the invoking control, and associates name/MAC/capacity validation with the relevant input without changing auxiliary-node payload or persistence logic.
- Interactive `ProgressSteps` retains its existing visual indicator while exposing a named step group, disabling locked steps, and expanding pointer targets to at least 44px; non-interactive progress indicators retain progressbar semantics.
- `AddSegmentHardwareStep` and `AddSegmentDetailsStep` are separate React lazy chunks. The initial type-selection step does not prefetch hardware until next-button hover, focus, or pointer-down signals intent; once the hardware step is active, the details chunk is prefetched in the background. The initial type-selection UI remains synchronous.
- `ProgressSteps` remains a progressbar when it is display-only. When step targets are interactive, its host becomes a named group, the active target receives `aria-current="step"`, and `canStepPress` disables locked targets so interactive descendants are not hidden by progressbar semantics.
- Add Segment UX hardening (2 December 2026): `FormDetailsInput` keeps existing-group selection and new-group text in separate drafts, commits only the active mode to `useAddSegmentForm.groupName`, and animates the mode switch through the shared zero-reflow `AutoHeight`. Choice grids and paired fields use Tailwind v4 container queries so they respond to drawer content width rather than viewport width. GPIO/ADC error descriptions have distinct IDs from warnings and remain programmatically associated with the focused input. The wizard-level `TooltipProvider` uses the design-system 110ms settle delay.
- Mutually exclusive segment type, source-board, button-behavior, existing/new group choices, icon-picker mode, and the line-icon grid use native radio inputs with visible labels. This preserves existing controlled state while enabling standard Tab/arrow-key radio navigation; the custom dialog focus trap treats each radio group as one Tab stop.
- `DashboardIconPicker` lazy-loads the emoji and line-icon picker modules and the localized icon catalog. Its emoji picker uses the additive `xl` size token (44px cells) while other emoji-picker consumers retain their existing sizes. `LineIconPicker` uses an `IntersectionObserver` rooted in its scroll container so icon category modules load near the viewport rather than on trigger hover/focus. Its selectable grid uses a native radio group instead of an ARIA listbox with nested buttons, matching the browser keyboard model. The dialog keeps background siblings inert and body scrolling locked until the exit animation completes, then restores focus to its trigger; its focus trap counts only the checked (or first) radio in each group as a Tab stop.
- Motion behavior follows the explicit dashboard animation setting; OS reduced-motion does not override an enabled dashboard preference. Quick-name suggestions are explicit buttons rather than browser-native `datalist` UI.
- Validation feedback stays adjacent to the responsible field and is connected with `aria-invalid` / `aria-describedby`; the form focuses the first invalid control on the hardware step, and editing an invalid GPIO/ADC field clears its stale error state. Disabled GPIO states remain understandable without hover-only tooltips.
- Local GPIO collision checks canonicalize numeric pin values before comparison, so alternate numeric spellings cannot bypass occupied-pin protection. Occupied local GPIO suggestions remain disabled but expose the owning segment title, type, and group through keyboard-focusable tooltips; inline conflicts appear for manual entry. Warning text uses the primary foreground on the semantic warning surface to retain contrast in both themes. Existing animation choreography and the `animationsEnabled` gate are unchanged.
- Add Segment copy contract: type cards use the Persian functional labels «خروجی دیجیتال»، «خروجی PWM»، «ورودی دیجیتال» and «ورودی آنالوگ»; the digital-output summary is «خاموش و روشن کردن تجهیزات و المان‌ها». Decorative technical badges such as `GPIO OUT · Digital` are omitted from type-selection cards, while required GPIO/ADC/PWM identifiers remain available in hardware configuration. Visible progress, selected values and graphic states are not repeated in helper prose; the semantic current-step announcement and accessible field associations remain intact.
- Copy simplification is presentation-only: it must not rename persisted segment types, alter `useAddSegmentForm`, change hardware validation, or modify ESP32 payloads, MQTT topics, auxiliary-node routing, Cloudflare persistence or store actions.
- Content guidance follows [GOV.UK interface writing](https://www.gov.uk/service-manual/design/writing-for-user-interfaces), [GOV.UK labels and legends](https://design-system.service.gov.uk/get-started/labels-legends-headings/), [DWP hint-text guidance](https://design-system.dwp.gov.uk/guidance/hint-text) and [Nielsen Norman Group microcopy principles](https://www.nngroup.com/articles/3-cs-microcopy/).

## Android Chrome compatibility rendering mode (2 December 2026)

- The parser-executed bootstrap detects Android Chrome before React hydration and enables the mobile compatibility CSS mode automatically; users no longer need a query parameter or diagnostic panel.
- The compatibility mode is limited to Android Chrome viewports below 768px. It preserves ordinary CSS and Motion animations according to the user's explicit dashboard setting; it skips the full-viewport WebGL grain stage and route/workspace View Transition snapshots. The same Dissolve grain choreography runs through the existing Canvas2D renderer. Route/workspace changes use DOM-based WAAPI, while the explicitly marked beUI theme reveal retains native View Transition snapshots. Layout, dashboard state and device interactions remain unchanged.
- Dashboard-level MotionConfig and the shared PageTransition primitive preserve user-enabled CSS/Motion animations and use the DOM-based WAAPI route/workspace fallback on Android Chrome. Theme changes use the original beUI View Transition API reveal on web and Android Chrome; the mobile compatibility stylesheet permits only the explicitly marked `data-beui-vt` theme transition while route/workspace snapshots remain suppressed. The persisted local appearance preference selects Circle blur by default, with Circle and Rectangle alternatives. `ColorsSection.tsx` exposes them through responsive RTL ToggleGroup tiles with static reveal-shape previews; selection continues to write the same persisted `ThemeVariant` values and does not alter the theme-transition runtime. Version 2 preference migration maps the retired Blinds value to Circle blur without touching dashboard/device configuration. Theme reveal compositor hints are scoped to the short-lived View Transition snapshot; no permanent full-page GPU layer is retained. Only the full-viewport WebGL grain renderer is skipped on Android; Destructive-item Dissolve effects remain available through Canvas2D; global toasts use lightweight DOM rendering. Theme animation settings do not alter device state or communication contracts.
- Other mobile browsers and desktop keep the existing motion and visual effects.
- Shared `Effect` and `Blur` wrappers preserve caller-supplied DOM/accessibility props in the disabled-motion state while bypassing their entrance/exit targets; the reduced branch explicitly disables initial/animate/exit motion and applies a zero-duration transition. This prevents loss of IDs, ARIA labels, event handlers and data attributes when the preference is off.

## Dashboard motion preference (2 December 2026)

- The persisted `animationsEnabled` preference is the single source of truth for all dashboard motion. Enabling it activates CSS, Motion, WAAPI and Dissolve UI motion regardless of the OS `prefers-reduced-motion` media query; toast entry feedback uses a short CSS animation when enabled; disabling it applies `data-dashboard-motion="reduced"`, suppresses CSS animations/transitions, and causes shared Motion/Dissolve primitives to render without motion.
- `RuntimeDiagnosticsBootstrap` reads `home-control-preferences-v1.state.animationsEnabled` before hydration to prevent a first-paint mismatch. `MotionProvider` synchronizes `data-dashboard-motion` from the live Zustand preference after hydration and on changes.
- `AutoHeight` synchronizes the authoritative preference in a layout effect. If the user disables animations during an active height transition, it cancels pending animation-frame and settle-timer work, clears transition-only inline styles, and returns to natural content height in the same commit; subsequent ResizeObserver updates remain immediate until motion is re-enabled.
- The frequently mounted ActionSwap, Dock and ExpandableTabs primitives do not pin compositor layers with persistent `will-change` hints. Motion/WAAPI may promote the specific animated element when an actual transition starts; the expandable shell no longer hints `width`/`height`, which cannot be accelerated by compositor promotion.
- `PageTransition` cancels queued compositor entrances, active WAAPI animations, and native View Transition snapshots as soon as the persisted dashboard animation preference is disabled mid-flight. Re-enabling motion does not replay the canceled route transition.
- On Android Chrome, full-screen route/workspace View Transition snapshots and the full-viewport WebGL dissolve canvas remain disabled; the beUI theme transition is the sole native snapshot exception. The Dissolve engine instead uses its existing Canvas2D particle renderer, preserving the same grain animation choreography without creating a WebGL compositor layer. Global notifications remain DOM-based and do not allocate Canvas2D effects.

## Analog input segment setup (3 December 2026)

- The analog-input creation wizard asks whether the connected component is an analog sensor or a plain resistor. This `analogInputSource` value is dashboard metadata and is persisted with the segment; it is not added to the ESP32 MQTT binary frame.
- Analog-input setup keeps ADC resolution, sampling interval and minimum-change reporting settings. The three preset profiles and per-segment high/low threshold inputs were removed from creation; range-based conditions remain the responsibility of the Conditions workspace.
- The legacy ADC metadata fields remain in the device protocol for backward compatibility. Newly created segments leave ATH/ATL at their normalized zero defaults, so the device-side ADC sampling contract is unchanged.
- The four segment type labels use Digital Input, Digital Output, Analog Input and Analog Output terminology; PWM remains the implementation used by analog output, not its user-facing type name.

## Native page visibility for compositor-driven animation loops (3 December 2026)

- `usePageVisibility` is the shared lifecycle authority for browser visibility and Capacitor Android `pause`/`resume`; it publishes `dashboard:pagevisibilitychange` with a boolean visibility detail and mirrors the state to `html[data-page-hidden]`.
- WAAPI wire particles (`CompositedBezierParticle`) and the fine-pointer custom cursor subscribe to both browser `visibilitychange` and the shared dashboard event. Android's native Activity lifecycle can pause the WebView without immediately changing `document.hidden`.
- Backgrounding pauses particle timelines and cancels cursor rAF work; resuming continues the existing particle timeline and allows the cursor to restart on the next pointer interaction.
- The native local ESP32 WebSocket controller also consumes this shared event: it cancels pending discovery retries while hidden, does not start new probes in the background, and requests a fresh `get_state` snapshot when an already-open socket returns to the foreground. A stale in-progress connection is closed on resume so normal discovery can restart. The existing MQTT state suppression while Local WebSocket is authoritative, MQTT fallback, reconnect backoff and wire protocol remain unchanged.

## Idle compositor-hint release (3 December 2026)

- The header marquee's `will-change: transform` hint is released when the marquee is hovered and paused, when `data-dashboard-motion="reduced"` disables motion, and when the page is hidden. The running animation keeps its existing transform, duration, and infinite loop.
- Do not apply blanket `translateZ(0)` or `will-change` promotion to static UI. Keep hints scoped to active motion and let the browser manage ordinary transform/opacity animation layers.

## Analog input interpretation engine (3 December 2026)

The dashboard owns sensor interpretation metadata for `analog_input` segments. The first physical sensor model is LM35, with two-point raw ADC calibration, text/Gauge presentation, and a shared forward/inverse conversion contract. Raw ADC telemetry remains available for diagnostics and the ESP32 protocol is unchanged. Analog range rules continue to be stored and transmitted in raw counts; the conditions editor displays interpreted units and converts edited boundaries back to raw counts before validation and device publication. Macro guard conditions support interpreted LM35 thresholds and convert them at the dashboard/device boundary. See [Analog Interpretation Spec](docs/ANALOG_INTERPRETATION_SPEC.md) for the conversion, calibration, and compatibility contract.

## Lazy activation of workspace tabs (4 December 2026)

- React `Activity` keeps a previously visited tab's component state while it is hidden, but it still renders its children. Wrapping every lazy tab in `Activity` alone therefore does not defer the first dynamic import.
- The Modules and Automations workspaces now mount each tab's lazy component only when that tab is first selected. Once visited, the component remains under `Activity` so in-progress Add Segment and Automation form state is preserved when switching tabs.
- The initial active tab is mounted immediately, and tab changes made through the shared store are also recognized. This only changes when UI modules are loaded; device state, persistence, MQTT commands, and backend contracts remain unchanged.

## Lazy settings panels and Activity boundaries (4 December 2026)

- Settings panels mount on first selection rather than all mounting in the background. Each visited panel stays inside a React 19.2 `Activity` boundary so partially edited settings forms retain their local state when users switch categories.
- Hidden settings panels have their Effects cleaned up by React Activity; do not place hardware command lifecycles or long-lived external subscriptions in a hidden panel without a correct cleanup path. The global MQTT/device runtime remains owned by its existing service/bootstrap layer.
- Heavy Canvas, Spatial and Trellis workspaces remain separate lazy workspaces; this optimization is limited to lightweight settings panels and the existing Modules/Automations forms and lists.

## Capacitor System Bars and Android safe areas (4 December 2026)

- Capacitor 8 bundles the `SystemBars` API in `@capacitor/core`; do not add a separate StatusBar dependency for modern edge-to-edge behavior.
- The native app explicitly configures `SystemBars.insetsHandling: "css"` and `initialViewportFitValueHint: "cover"`. This preserves Capacitor's compatibility handling for older Android WebViews while retaining the existing `viewport-fit: cover` metadata.
- System bar visibility remains enabled and icon styling follows the device/content appearance (`DEFAULT`). The dashboard does not force immersive mode or alter the ESP32/MQTT lifecycle.
- Keep `css` rather than switching to `native` until the app has been audited for any dependency on Capacitor's injected `--safe-area-inset-*` variables and tested on WebView versions below and above Chromium 140. Avoid adding global safe-area padding without confirming the native WebView's inset behavior, as that can double-apply offsets.
- Validate Android 9/API 28, Android 10/API 29, and Android 15+/API 35+ with gesture and three-button navigation. Confirm top/bottom content, keyboard resizing, display cutouts, and both dashboard themes before changing inset strategy.

## Zustand selector memoization for Grid and Trellis (4 December 2026)

- `features/iot/hooks/store/segmentSelectors.ts` builds one shared, immutable segment index per `segments` array reference using a `WeakMap`. Grid card lookups become O(1) after the index is built, and group segment arrays/IDs are reused until their source references change.
- Grid display ordering is derived only when the canonical segment list or that group's saved order changes. It does not reorder or mutate the persisted segment array.
- Trellis group membership, auxiliary-node lookup, auxiliary usage counts, and active-pin counts each cache against their actual dependencies (`segments`, `auxNodes`, or `pinsState`). MQTT telemetry and unrelated UI/store updates therefore avoid repeating these scans.
- These selectors change presentation read costs only. Store actions, MQTT topics/payloads, ESP32 behavior, Cloudflare persistence, and segment schemas remain unchanged. Source-level complexity is improved; no device frame-time or React render reduction is claimed without profiling.

## Capacitor and Android capability audit (4 December 2026)

The detailed current API inventory, adoption decisions, Android API/ABI distribution matrix and staged implementation policy are maintained in [docs/CAPACITOR-ANDROID-CAPABILITY-AUDIT.md](docs/CAPACITOR-ANDROID-CAPABILITY-AUDIT.md). Keep that audit synchronized with package.json, capacitor.config.json, lib/capacitor/, features/iot/hooks/usePageVisibility.ts, scripts/prepare-android.mjs and .github/workflows/ota-release.yml. Do not introduce a plugin merely because Capacitor offers it; preserve the existing MQTT, native-permission and OTA contracts, and profile before adopting performance changes.

## Capacitor platform runtime boundary (8 December 2026)

- `lib/capacitor/runtime.ts` is the single zero-dependency owner of browser/Native detection. It reads the injected bridge only at runtime, normalizes the supported `web` / `android` / `ios` platform values, and preserves the legacy `isNative` boolean fallback when `isNativePlatform()` is absent.
- Shared feature logic and feature-level adapters use `isCapacitorNativePlatform()`, `isAndroidNativePlatform()`, and `isIosNativePlatform()` rather than re-reading `window.Capacitor` or importing the core runtime solely to identify a platform. Android/iOS plugin registration and native method calls remain inside their platform integration modules.
- The IoT Local WebSocket controller keeps its dependency-injected native-runtime override; its default now delegates to the shared detector. Android local-network discovery remains behind `lib/capacitor/local-network-discovery.ts` and is not moved into browser or iOS code.
- `CapacitorUpdaterBootstrap` remains mounted once and dynamically imports the Capgo updater only after the shared native guard succeeds. The readiness acknowledgement, timeout, rollback, legacy Service Worker cleanup and OTA download behavior are unchanged.
- Browser APIs remain runtime-only: client components are prerendered during static export, so access to `window`, `navigator` and browser storage must stay behind runtime guards/effects. GitHub Pages and Capacitor continue to use the same static-export output.

Official references: [Capacitor v8 platform utilities](https://capacitorjs.com/docs/v8/basics/utilities) and [Next.js static exports](https://nextjs.org/docs/app/guides/static-exports).

## Android process ABI diagnostics and Native OTA selection

The generated AndroidRuntimePermissions bridge reports the ordered device ABI list from Build.SUPPORTED_ABIS, plus the current process bitness and processAbi for compatibility with older bridges. Native in-app updates select the first ABI in the device list for which the current Native release publishes a verified ABI-specific APK. ARM64, ARMv7, x86 and x86_64 variants are supported. The universal APK is reserved for manual installation/recovery and is never an automatic OTA fallback; if no matching asset or ABI metadata is available, the updater stops with a clear error instead of downloading the universal package.

## Android installer guidance

The mobile-web Android download card points to the universal APK and explicitly states the Android 7/API 24 minimum. Android 9/API 28 and Android 10/API 29 use the same package; do not advertise per-version APK downloads unless the release pipeline actually produces distinct compatible artifacts.

The APK download link exposes its Android API compatibility note through aria-describedby so assistive technology announces the minimum OS requirement with the download action.

## Spatial group selector reuse (4 December 2026)

- CSS3D Spatial group cards now use the same dependency-aware selector factory as Canvas group cards. Auxiliary-node lookup, auxiliary usage counts, active-pin counts, and controllable counts are recalculated only when their corresponding store slices change.
- This removes the per-store-update full group-segment scan and auxiliary-node search previously performed by every mounted Spatial group card. The selector factory is recreated only when the group identity or its immutable segment-list reference changes.
- This is a source-level reduction in repeated work; no FPS, INP, or device-performance gain is claimed without browser profiling. Spatial rendering, node transforms, persisted layouts, store actions, MQTT/device commands, and ESP32 contracts are unchanged.

## Spatial and Trellis indexed segment lookup (4 December 2026)

- Spatial now builds one group-to-segments index per immutable `segments` reference inside `useSpatialController`. The same index supplies discovered group names, the selected group's visible segment list, and the CSS3D group cards; the Workspace no longer performs a second full pass to rebuild the same grouping map.
- Trellis floating segment views now use the shared WeakMap-backed `createSegmentByIdSelector` instead of running `segments.find()` independently in every mounted view after each Zustand update. Lookups reuse the cached ID index until the canonical segment-array reference changes.
- Both changes affect presentation-side data selection only. Segment ordering, layout persistence, store actions, MQTT/device commands, ESP32 behavior, and backend contracts are unchanged. No frame-rate or INP improvement is claimed without a browser trace.

## Canvas drag-path derivation reuse (4 December 2026)

- The Canvas controller now builds one group-to-segments index from the canonical segment-array reference. Group-filtered segment selection and group-card contents consume the same index instead of independently filtering and regrouping the visible list.
- Canvas wire rendering now resolves cached Bezier geometry in its existing connection pass. It no longer creates a second per-render geometry Map and traverses every connection a second time during node movement.
- These changes reduce duplicated presentation-side iteration and transient Map allocation on the Canvas update path. They preserve segment order, node layout, drag/resize behavior, wire activity, animation behavior, persistence and all device/backend contracts. No FPS or INP improvement is claimed without a browser trace.

## Canvas cascade-drag group lookup (4 December 2026)

- Graph-mode cascade dragging now obtains a group's child segments from the controller's existing `segmentsByGroup` index rather than scanning every segment and resolving each segment's group on pointer-down.
- Child-node order, node existence checks, drag deltas, snapping, persistence and drag lifecycle are unchanged. The lookup is limited to the selected group's segments; no hardware, MQTT, Worker, database or firmware contract changes.

## Optional animated fourth dashboard color (4 December 2026)

- The fourth accent supports a second browser-local color through the persisted accent4Secondary preference. The independent accent4CycleEnabled switch is exposed in Stability and defaults to off, preserving the existing single-color appearance.
- When enabled, DashboardStyles supplies both endpoints and the CSS utility layer animates only the registered solid `--accent4` color token in a 30-second round trip. The alpha variants are derived from that token with `color-mix()` where supported, with the precomputed inline colors retained as a compatibility fallback. A shared foreground is selected for the better worst-case contrast across both endpoints. Only two 250ms windows interpolate, reducing active color-interpolation time from 5% to about 1.67% of the cycle and cutting registered inherited color animations from five to one. No JavaScript timer or per-frame JavaScript loop is introduced; ESP32 payloads, MQTT messages, Cloudflare configuration and backend contracts remain unchanged.
- The cycle runs only while the global UI-animation preference is enabled, the browser exposes CSS.registerProperty (needed for typed color interpolation), and the operating system does not request reduced motion. Older browsers retain the primary accent without a discrete color jump. Turning the feature off removes the animation rule and restores the primary accent. The secondary color remains browser-local and is shown in Personalization only while the feature is enabled.
- Color interpolation still causes style updates and repaints for affected accent consumers; CSS.registerProperty and `color-mix()` do not make color interpolation compositor-only or guarantee GPU execution. The shorter transition windows and single animated token reduce the amount of work requested, but do not eliminate per-frame paint during each fade. The root animation pauses when the dashboard is backgrounded. Keep the feature opt-in and disable it when reduced motion is requested. Use Chrome Performance, Paint Flashing and matched hardware traces before claiming an FPS gain.


## Digital input component-aware behavior (8 December 2026)

- New digital input segments store dashboard-only digitalInputSource (switch / sensor) and, for sensors, digitalSensorModel (pir / generic). Older records without these fields retain the legacy key/switch behavior.
- The Add Segment hardware step asks whether an input segment is connected to a key/button or a digital sensor. Sensor models are selected separately; PIR and generic digital sensors expose immediate state-change rules only, while keys retain single-click, double-click and hold triggers.
- Digital classification is normalized and persisted as dashboard configuration metadata. It is not included in ESP32/auxiliary-node add commands, MQTT frames, firmware settings, GPIO validation or backend rule encoding. When a sensor rule is saved, its trigger is normalized to immediate (reqHold = 0) so hidden key-only trigger modes cannot be dispatched.
- Analog inputs continue to use the existing analogInputSource / analogInterpretation engine: LM35 conditions are edited in Celsius and converted back to raw ADC counts at the device boundary; generic analog sensors and resistors remain raw ADC values. No parallel analog interpretation system is introduced.
- The Conditions workspace provides presentation-only discovery controls: normalized Persian/Arabic search across segment title, GPIO and component metadata; combined digital/analog type and component-model filters; counts derived from the registered input list; and a clear-all/filtered-empty recovery path. The active component model is also visible on each condition card. These controls do not modify segment records, rule drafts, save validation, MQTT commands or ESP32 payloads.

## Custom digital segment state labels (4 December 2026)

- Digital output (`gpio_toggle`) and digital input (`input`) segments may store optional user-facing `stateLabels.active` and `stateLabels.inactive` strings. They are dashboard metadata persisted with the segment record through the existing Cloudflare configuration mapper; older records without these fields keep the existing default labels.
- The Add Segment details step collects these labels only for digital input/output types. Output defaults remain «روشن/خاموش» and input defaults remain «فعال/غیرفعال»; users can provide domain-specific text such as «باز/بسته» for a lock. Labels are trimmed and capped at 24 characters before storage.
- State labels are not included in ESP32 or auxiliary-node MQTT commands, binary frames, firmware schemas, automation rules, or backend contracts. They change only dashboard presentation; boolean pin state and control behavior are unchanged.

## Lookup-table assessment for the animated fourth accent (4 December 2026)

- A CPU-side lookup table is not an appropriate optimization for the fourth-accent cycle: the runtime interpolates only a small fixed set of CSS color tokens, while the expensive work is browser style/paint invalidation of DOM elements consuming those tokens. Replacing color interpolation with per-frame JavaScript LUT reads and CSS writes would keep work on the main thread and add DOM updates.
- A WebGL/Canvas LUT shader would require rasterizing or duplicating the interactive dashboard surface, compromising native DOM semantics, accessibility, text rendering, input handling and responsive layout. Keep WebGL for pixel-processing surfaces (images/video/canvas), not the interactive dashboard's ordinary CSS theme.
- GPU compositing is most reliable for `transform` and `opacity`, not arbitrary CSS color changes. A future compositor-only experiment must be scoped to isolated decorative overlays or a small set of explicitly layered elements; promoting every dashboard card creates excessive GPU memory/layer pressure. For a global theme color cycle, prefer reducing affected elements and update frequency or using discrete color changes; do not claim a LUT or `will-change` forces GPU execution.
- No LUT, WebGL, Canvas, firmware, MQTT or backend change is introduced by this assessment. Any further animation rewrite must be justified with matched Chrome Performance traces and Paint Flashing before/after on the same hardware.

## OTA Delta delivery (4 December 2026)

- Dashboard OTA releases retain the SHA-256-verified `home-control-ota.zip` as a compatibility and recovery fallback. When the output contains at most 900 files, CI also generates `home-control-ota-manifest.json`, gzip-compresses it, embeds its digest-pinned Base64 payload in a hidden GitHub Release body comment, and publishes per-file assets.
- `scripts/package-ota-delta.mjs` hashes each original output file, Brotli-compresses eligible text assets at quality 11, and creates immutable GitHub Release asset URLs. The manifest records the final file path, SHA-256 of the uncompressed file, download URL, and compressed download size. Brotli entries use a `.br` file-name suffix understood by Capgo Updater 8.54.2; the plugin decompresses the payload and verifies the final file hash before staging it.
- The app reads the gzip-compressed manifest from the CORS-enabled GitHub Releases API JSON response, verifies the compressed payload's SHA-256 digest, decompresses it, validates every path and URL against the exact official release, and calls `getMissingBundleFiles()` to identify files reusable from the built-in bundle or updater cache. Only missing entries are sent to `CapacitorUpdater.download({ manifest })`. The UI displays the estimated bytes for missing assets, not the full ZIP size.
- If a manifest is absent, invalid, too large, unsupported by the WebView, or unavailable, the updater safely falls back to the existing full ZIP download with its release SHA-256. If a manifest transfer fails before the five-minute timeout, the app retries once with the verified full ZIP; a timed-out transfer is not duplicated in the background. The full ZIP is packaged with maximum DEFLATE compression (`zip -9`) for older clients and recovery.
- Each release includes all of its own per-file assets, so a delta never depends on an older release remaining available after GitHub release retention. CI embeds the manifest only after uploading its referenced assets, then verifies every referenced asset, size, GitHub digest, URL, and target path before publication. Keeping the manifest in the release API body avoids browser CORS failures on GitHub's release-asset CDN.
- Android release packaging already enables R8 optimization. The universal direct-download APK remains the compatibility artifact; the AAB is retained for Google Play's device-targeted APK generation. Resource shrinking remains disabled until native resource references are audited and device-tested; do not enable it as a blind size optimization.

## Free Canvas compact segment presentation (4 December 2026)

- `canvasStorage.ts` persists the `compactView` presentation preference inside the existing scoped Canvas settings record. Older records default to `false`; the preference does not change node positions, viewport, sub-mode, or workflow graph behavior.
- `CanvasChromeBar` exposes the compact-view toggle for the Home Canvas. `CanvasWorkspace` forwards it to both group and standalone-segment layouts.
- Group layout keeps its group container/header and applies compact rendering to each `TrellisSegmentTile`. Segment layout removes the explanatory group header text and keeps drag/settings affordances in a small selected/hover toolbar.
- `CardBody` forwards a presentation-only flag to the digital output, digital input, analog input and analog output bodies. Digital outputs keep the existing Toggle and its haptics/optimistic command path. Analog outputs use the existing throttled/committed PWM slider as the sole control, with zero duty as the OFF endpoint. Input bodies display only their name and current state/value.
- The preference is UI-only. No segment schema, persistence contract, MQTT topic/payload, store action, GPIO mapping, PWM resolution or ESP32 firmware behavior changes.

## Spatial WebGL interaction hot-path optimization (4 December 2026)

- The spatial renderer keeps a reusable raycast target list and intersection buffer. The list is rebuilt only when visible node meshes are added or removed; pointer hover probes no longer allocate a fresh target array and hit array on every probe. Raycast targets remain the same body, bezel and foot meshes, so hit testing and selection semantics are unchanged.
- CSS3D overlay synchronization reads each front-face anchor's existing `matrixWorld` after the WebGL renderer has updated the scene graph for the frame. It no longer recursively recalculates the anchor's parent transforms once per HTML card. This preserves the same projection matrices and visibility tests while removing redundant matrix work from camera-motion frames.
- Both changes are internal rendering optimizations. No node geometry, camera behavior, pointer threshold, selection behavior, persistence, MQTT command, ESP32 protocol or device state transition changes.
- Source-level optimization only: no physical-device before/after Perfetto trace was available during this change. Validate with the documented Android WebView profiling procedure before claiming a quantified FPS or battery improvement.

- Node synchronization now skips transform and material updates for unchanged node references. Selection, dragging, hover and pin-activity feedback update only the affected node meshes; a full visual refresh remains reserved for theme changes. Pixel-ratio updates are also skipped when the effective DPR has not changed, avoiding redundant drawing-buffer resizes during unrelated runtime-preference updates.

## Analog input range action batches

- Each analog input range has independent `onEnterActions` and `onExitActions` arrays. A transition can run up to six ordered actions on either edge; it is no longer limited to one trigger mode or one target.
- Each action can target a digital output or an analog/PWM output. PWM actions carry an explicit duty value in the target pin's configured resolution; digital actions use the boolean state.
- Legacy single-action range records are normalized into the matching edge list when loaded. The dashboard sends the V3 `0x14` binary frame, while the firmware continues accepting legacy `0x0E`/`0x13` frames.
- The backend and ESP32 retain the existing action execution semantics for immediate, delayed and duration actions. The new arrays only define ordered actions per transition.


## Stable group-filter tab identity (5 December 2026)

- Group filter tabs use the group name as their React reconciliation key instead of the current array position. The controlled Tabs value and its existing index-to-group selection mapping remain unchanged, so filtering behavior and the device-command/data paths are unaffected.
- `ChevronRight` was removed from the internal HugeIcons shell exports after Knip confirmed there is no consumer. Its now-orphaned `ArrowRight01` icon component was removed as well; other shell icons and navigation exports are unchanged.
- Five Oxlint spacing violations in the analog-range editor and MQTT range-frame encoder were corrected with whitespace-only separation. The MQTT calculations, frame offsets, payload bytes and editor behavior are unchanged.


## Mobile dock render-path optimization (5 December 2026)

- `ExpandableTabs` now measures the actual active panel instead of rendering a second invisible copy of its content. The same panel dimensions still drive the existing shell width/height spring, and the existing panel enter/exit, drag, tab indicator and label animations remain intact. The measurement observer follows the active panel as it mounts and changes.
- The frequently mounted dock shell no longer carries a permanent `translateZ(0)` compositor promotion. A local stacking context is retained with `isolate`; the existing blur, surface, shadow and motion choreography are preserved.
- Shared button and pill-tab press transitions now explicitly include the CSS `scale` property used by their active-state feedback, rather than transitioning only `transform`. This keeps the existing 0.96 press animation interpolated by the browser.
- These are dashboard presentation/rendering changes only. Store actions, navigation state, automation, MQTT messages, ESP32 commands, persistence and backend contracts are unchanged. No FPS improvement is claimed without a matched device/browser Performance trace.


## Morph Select shared-surface interaction (5 December 2026)

- The shared dashboard `Select` keeps its existing Base UI primitive, option/optgroup parsing, controlled and uncontrolled values, synthetic change-event compatibility, form naming, disabled options, keyboard behavior, focus management, and portal positioning.
- The trigger and popup now share a per-instance Motion `layoutId` inside an isolated `LayoutGroup`, so the trigger surface morphs into the option panel and back instead of running an independent zoom/slide entrance. The popup's old scale/slide keyframes are removed to avoid competing transform animations.
- The morph uses the existing `SPRING_LAYOUT` token and the dashboard's authoritative `animationsEnabled` preference through `useDashboardReducedMotion`. When animations are disabled, the shared transition is immediate; no option, form, persistence, MQTT, ESP32, or backend contract changes.
- All consumers of `@/components/ui/select` inherit the interaction centrally. Custom tabs, segmented controls, toggle groups, and radio-card selectors are not Select controls and remain unchanged.


## Motion layout measurement gating (5 December 2026)

- The Morph Select trigger and popup now scope Motion layout measurements to the open/closed state. The shared `layoutId` morph and its existing spring remain unchanged, while unrelated parent renders no longer request fresh layout measurements for the shared surface.
- Toast stack items scope position-layout measurements to the ordered toast IDs. Measurements still run when a toast enters, exits, or the stack order changes, preserving the existing entrance, exit, and stack-reflow animations while skipping unrelated parent renders.
- The ColorPicker trigger label measures its animated width only when the optional alpha suffix appears or disappears, not on every color-drag update. Tab indicators measure shared-layout geometry only when the active tab changes.
- These changes are presentation-only. Toast timing, announcement behavior, Select values/events/focus, ColorPicker values, tab selection, store actions, MQTT, ESP32 commands, persistence, and backend contracts remain unchanged. No numeric FPS gain is claimed without a matched device/browser trace.


## Action icon and modal motion efficiency (5 December 2026)

- `ActionSwapIcon` keeps its existing blur/roll enter and exit choreography but uses synchronous presence because both icon states occupy the same fixed grid cell. It no longer invokes the pop-layout positioning mode for a swap that does not change surrounding layout.
- `CenterMorphModal` keeps the same center-origin clip-path reveal and shared transition tokens without a persistent `will-change: clip-path` hint. Layer promotion is left to the browser during the short animation rather than pinned for the full open-dialog lifetime.
- These are presentation/runtime-only changes. Button callbacks, icon state, modal focus/scroll behavior, forms, MQTT, ESP32 commands, persistence, and backend contracts are unchanged. Device-level FPS and GPU-memory gains remain unmeasured until a matched Android WebView trace is captured.


## Canvas touch-scroll scheduling (5 December 2026)

Touch scrolling inside overflowing Canvas group bodies now coalesces pointer Y updates and applies the accumulated scroll delta once per display frame. The pending delta is flushed before pointer completion, pinch handoff, or gesture reset. Pan/pinch thresholds, scroll direction, Canvas viewport math, MQTT state, ESP32 commands, and persistence are unchanged. This is a source-level reduction in redundant DOM writes; no FPS or battery improvement is claimed without a matched physical-device trace.


## Motion render stability and transition geometry (5 December 2026)

- `CenterMorphModal` memoizes its enter/exit targets by corner radius and the dashboard animation preference. Re-renders caused by modal form input or status updates reuse the same Motion definitions; the center-fold clip path, timing tokens, reduced-motion behavior, focus management, and modal state remain unchanged.
- The DOM/WAAPI `PageTransition` fallback reads the animated container's bounding rectangle only for the pointer-origin `iris` preset. Other presets do not use pointer-relative geometry and now build keyframes without that synchronous layout read.
- These are Dashboard presentation/runtime optimizations only. Form validation, store actions, MQTT, ESP32 commands, persistence, and backend contracts are unchanged. No numeric FPS improvement is claimed without a matched device/browser trace.


## Center Morph overlay selection (5 December 2026)

- `CenterMorphModal` is reserved for centered, blocking modal panels; `AuxNodeModal` is a suitable example because the auxiliary-board create/edit form is a standalone interruptive task and remains centered at every supported viewport.
- `DashboardIconPicker` is not a Center Morph consumer. It remains a contextual, frequently used picker with a mobile bottom sheet and its own desktop picker dialog. Its lazy icon/emoji loading, focus behavior and responsive transitions stay independent; it does not pin an idle clip-path compositing layer.
- `AutomationsDrawer` and the Add Segment flow remain directional/embedded workflows, not center-morph dialogs. Popovers, menus, inline destructive confirmations and quick controls keep their existing interaction model.
- `PermissionsOnboardingModal` has bottom-sheet geometry on mobile and centered geometry on desktop; its next motion refinement should preserve a directional mobile sheet and use Center Morph only for the centered desktop surface. This is a presentation follow-up, not a change to permission requests or consent behavior.


## Gesture-scoped workflow connection validation (5 December 2026)

- findMagneticInputPort accepts an optional target validator. The Workflow port-connect gesture now supplies a lazy validator whose node/edge indexes and traversal buffers are retained for the gesture instead of rebuilt on every animation-frame scan.
- The cache is keyed by the immutable nodes and edges array identities. If either graph snapshot changes during a gesture, the next in-radius candidate rebuilds the validator before it is checked. Distant candidates still avoid graph-index construction entirely.
- Pointer-up continues through connectNodes, which validates against the latest workflow state before committing the edge. Self-loop, duplicate-edge, trigger-node and directed-cycle rules remain unchanged.
- This reduces repeated O(V + E) index construction across pointer frames to one construction per unchanged graph snapshot per gesture. BFS candidate checks remain unchanged; browser/WebView frame-time impact is not yet measured.
- The gesture also builds a spatial grid of eligible input-port anchors once per immutable node-array snapshot. Each pointer frame checks only cells intersecting the snap radius, reuses one candidate buffer, and restores original node order before validation so equal-distance selection and nearest-valid-target behavior remain unchanged. The pre-change CodSpeed baseline for the 96-node magnetic-target frame benchmark is 162 µs; the updated benchmark now exercises this indexed finder, and the post-change result remains pending the next completed run.


## Mobile Dock layout-motion rendering (5 December 2026)

- `ExpandableTabs` expresses shell, panel, bar, tab and label size changes as Motion layout projections instead of animating their CSS `width`/`height` values directly. Motion interpolates measured layout changes with transforms; the shell's direct children and tab content wrappers receive matching layout projections to correct scale distortion. Layout measurements are keyed to effective shell/tab dimensions and the active panel, avoiding measurement work on unrelated renders.
- Existing spring curves, panel enter/exit choreography, shared active pill, drag interaction, viewport clamping, RTL layout, reduced-motion preference and mobile navigation actions remain intact. This is a Dashboard presentation-only change; ESP32, MQTT, persistence, automation and backend contracts are unchanged.


- `ExpandableTabs.useLabelWidths` now keeps label-measure refs stable and remeasures/rebinds its `ResizeObserver` only when the dock item IDs or labels change. Navigation state updates that only change the active route/panel no longer trigger repeated off-screen `offsetWidth` reads or observer teardown/recreation.


## Spatial renderer shader preparation (5 December 2026)

- The Spatial scene uses Three.js `WebGLRenderer.compileAsync(scene, camera)` to prepare the initial scene's shader programs without forcing synchronous shader compilation into the first animation frame. The first draw is requested after the preparation promise settles; a rejected preparation still falls through to the normal renderer path.
- The same preparation runs after WebGL context restoration. Software-WebGL keeps its existing immediate, paced-render path and skips the precompile step. Disposal during asynchronous preparation is guarded before scheduling another frame.
- This is a Dashboard-only rendering optimization. It does not change scene geometry, camera controls, interaction/raycast behavior, device state, MQTT messages, persistence, or ESP32 commands.


## Decorative animation layer allocation (5 December 2026)

- Canvas perimeter sparks and Workflow signal particles no longer carry permanent `will-change` or `backface-visibility` promotion hints. Their existing CSS/WAAPI transform animations remain intact; the browser decides whether and when to allocate compositor layers for active animations.
- This avoids forcing long-lived layer-promotion hints onto every active decorative spark/particle, especially when many output segments or workflow edges are active at once. The existing conic-gradient artwork, particle paths, animation timing, visibility pausing, and reduced-motion behavior are unchanged.
- This is a presentation-only rendering change. No ESP32 commands, MQTT messages, store actions, automation execution, persistence, or backend contracts are modified. GPU-memory and FPS impact still requires a matched device/browser trace.


## CodSpeed interaction benchmark coverage (5 December 2026)

- The deterministic Tinybench suite includes the production optimistic single-pin update function with a stubbed device gateway, an eight-output batch-sync path with already-matching states, and a separate eight-output Zustand state-merge scenario. Batch digital and analog optimistic state now commits through one atomic store update and preserves object identity when all supplied values already match.
- Canvas coverage includes the shared viewport fitter, a representative group cascade-drag frame, Bezier geometry for the 23-segment fixture, grid-transform updates, magnetic target lookup in a 96-node workflow with the same gesture-scoped validator cache used by the pointer interaction, and drag/motion target calculations across 128 nodes.
- These benchmarks measure JavaScript CPU work in CodSpeed Simulation. The device gateway is stubbed: they do not send MQTT, WebSocket, Cloudflare, or ESP32 commands. They also do not render React, CSS, SVG, WAAPI, or GPU frames.
- Use matched Chrome/Android WebView Performance and Layers traces to measure real interaction latency, FPS, paint, compositor layers, and GPU memory. Do not infer those metrics from CodSpeed simulation timings.


## LM35 Temperature Gauge presentation

- The LM35 display is owned by `features/iot/components/sortable-segment-card/components/TemperatureGauge.tsx`, rendered only when the existing normalized analog interpretation model is `lm35`. `AnalogInputBody` continues to own raw ADC reads, calibration conversion, resolution, refresh requests and the existing compact-display fallback.
- `components/gauge/` contains a small MIT-licensed adaptation of Gauge UI's composable SVG primitives, limited to the round dial used by LM35. The Temperature dial composes its SVG track, semantic temperature zones, ticks, labels, pointer needle and numeric Celsius readout; it uses no additional runtime package.
- Gauge animation follows both the dashboard animation preference and the reduced-motion hook. The numeric reading remains visible independently of the needle's bounded scale.
- This is a presentation-only change. LM35 calibration, ADC sampling, thresholds, pin mapping, ESP32 payloads, MQTT/WebSocket transport, persistence and Cloudflare synchronization remain on their existing paths.

## 52. Hardware Condition Action Parity with Custom Buttons (5 December 2026)

- **Shared action UI:** Digital-input rule actions (`ConditionActionItem.tsx`) and analog-input range actions (`AnalogRangeActionsEditor.tsx`) reuse `MacroAnalogActionFields.tsx`, the same editor used by custom-button macro actions.
- **Supported hardware actions:** Digital outputs support ON/OFF. Analog PWM outputs support an exact duty value (`set`), signed step changes in percent or raw PWM units (`step`), and power control (`power`: force ON, force OFF, or toggle). Hardware rule actions additionally support immediate, delayed, and duration-based execution. HTTP/HTTPS requests remain dashboard-only macro actions and are intentionally excluded from ESP32 rules.
- **Dashboard-to-firmware path:** `segmentPublishers.ts` encodes analog mode, step unit, signed delta, and toggle flags for digital-input rules (Opcodes `0x0B`/`0x12`) and ordered analog-range actions (Opcode `0x14`). The firmware parser maps these fields into `RuleAction`/`AnalogRangeAction`; `ActionExecutor` resolves the current PWM duty at execution time and applies the clamped result through the pin manager.
- **Execution boundary:** Custom buttons evaluate and dispatch actions in the browser when clicked; hardware conditions are evaluated by the ESP32 and execute without an open dashboard. The two paths intentionally share the action vocabulary, not the execution owner.
- **Backward compatibility:** An omitted `powerToggle` lets a newly selected power mode use the shared editor's Toggle default. Persisted explicit `false` remains an ON-only or OFF-only action and is not rewritten.
- **Cloudflare persistence:** `normalizeSegmentRule` retains `analogMode`, `stepDelta`, `stepUnit`, and `powerToggle` on HIGH/LOW actions, modern analog-range edge action arrays, and legacy single-action analog ranges. The Database Worker then emits these values as `am`/`sd`/`su`/`pt` in `ESP_CFG_V2` for the firmware parser.


## Native microphone permission lifecycle (6 December 2026)

- The Dashboard permission manager uses the platform's real permission authority: Android `RECORD_AUDIO` through `AndroidRuntimePermissions`, iOS microphone recording permission through `AVAudioApplication` (iOS 17+) or `AVAudioSession` (older iOS), and iOS Speech Recognition authorization through `SFSpeechRecognizer`. Browser builds continue to use browser permission APIs.
- iOS exposes separate microphone and Speech Recognition states through the `IOSSpeechRecognition` Capacitor bridge. The Stability card and onboarding summarize both states while retaining their individual labels, and native recovery opens the current app's system settings.
- Android's voice path uses the native `SpeechRecognizer` and therefore must not follow its native `RECORD_AUDIO` grant with a second WebView `getUserMedia` request. Browser-only builds continue to request and release a short `getUserMedia` stream.
- Permission consent records remain dashboard preferences, not evidence of OS authorization. Every status refresh probes the live platform state; denied native permissions are recovered through system settings. ESP32, GPIO, MQTT/WebSocket, device dispatch and persistence contracts are unchanged.


## Mobile Dock first-open scheduling and panel scale correction (6 December 2026)

- Opening the Modules, Automations, or Settings quick panel no longer starts the large `WorkspaceSection` dynamic import in the same click task. The chunk is warmed after the panel's existing entrance spring and during browser idle time; choosing a submenu still loads/navigates immediately, and direct Lighting navigation still preloads on intent.
- The deferred Custom Macros panel chunk is warmed through a single-flight retryable loader on pointer-down and keyboard focus (with click as a fallback), so repeated intent events do not duplicate preload work and a failed preload can be retried.
- The active panel's `ResizeObserver` now supplies its first size measurement from the observer's border-box metrics instead of forcing synchronous `offsetWidth`/`offsetHeight` reads in the click's layout-effect path; the DOM-size fallback is retained for older engines. Motion's existing spring and panel entrance remain unchanged.
- The panel content wrapper participates in nested Motion layout projection, counter-scaling its contents while the expanding shell and panel viewport animate. The original panel content, drag dismissal, RTL layout, reduced-motion behavior, and visual surface are preserved.
- These are Dashboard-only presentation/runtime scheduling changes. No hardware state, MQTT/WebSocket payload, persistence, automation, or ESP32 behavior changes. FPS improvement remains unverified until a matched mobile browser/WebView trace is captured.


## Permission status probe scheduling (6 December 2026)

- Android microphone and notification status are read from one `AndroidRuntimePermissions.checkPermissions()` bridge call per probe instead of two independent native calls.
- Dashboard permission status reads are single-flight: the onboarding modal and Settings stability card share an already-running probe, while later refreshes still query the live platform state. No time-based permission cache is introduced, so returning from system settings continues to refresh authoritative status.
- Existing onboarding layout, backdrop, row entrance choreography, status labels, permission prompts, consent persistence, and reduced-motion behavior are unchanged. This is a Dashboard-only runtime optimization; native permission APIs and ESP32/MQTT/backend contracts are unchanged. Device-level frame-time impact remains unmeasured without a matched browser/Android WebView trace.


## LM35 temperature gauge (6 December 2026)

- Every gauge rendered in the dashboard is composed exclusively from the upstream `gauge-ui` shadcn registry primitives in `components/gauge/` (`https://gauge-ui.dev/r/gauge.json`). Feature-specific compositions live in `features/iot/components/sortable-segment-card/components/custom-gauge.tsx`: `CustomGauge` for the configurable LM35 temperature dial and `CompactAnalogGauge` for compact semi-circular gauges on generic (`raw`) analog sensors and resistors when `displayMode === "gauge"`.
- Both gauge compositions respect `animationsEnabled` and `useDashboardReducedMotion`, use semantic dashboard CSS tokens, and avoid hand-written `<svg>` gauge paths or native `<svg><title>` tooltips. Analog-input interpretation, ADC conversion, refresh action, threshold state, MQTT payloads and ESP32 behavior remain unchanged.
- `TemperatureGauge` receives the existing segment density flags and sizes its dial to the card's available density. Compact and ultra-compact cards use smaller content-fit SVG bounds; the card body and gauge section allow flex shrinking instead of forcing the dial below the card edge. The gauge remains content-fitted to its configured sweep and keeps the existing animation preference.


## Add Component wizard navigation and validation (6 December 2026)

- The three wizard steps remain independently navigable after a step is unlocked. Moving from hardware setup to name/group details must not be blocked by incomplete or invalid GPIO, auxiliary-board pin, capacity, or output-category fields.
- Hardware validation remains mandatory at final submission. If validation fails, the wizard returns to the hardware step, preserves entered values, focuses the affected field where applicable, and displays the existing field-level error. This changes only wizard navigation timing; GPIO rules, capacity limits, MQTT/WebSocket payloads, persistence, and ESP32 behavior are unchanged.


## Main-thread & compositor frame-pacing hardening (7 December 2026)

- `WorkflowStudio` (`features/iot/components/workflows/workflowTransientGeometry.ts`, `useWorkflowInteractions.ts`, `useWorkflowStudio.ts`, `WorkflowNodeCard.tsx`, `WorkflowWiresSvg.tsx`) now mirrors the infinite `Canvas` architecture: dragging or resizing workflow nodes mutates CSS custom properties via `canvasNodeDom.ts` and publishes node rectangles to a narrow `useSyncExternalStore` external geometry channel, while draft wire connections publish pointer coordinates to an isolated `<WorkflowDraftWireLayer />`. React only commits node arrays once when the pointer gesture ends.
- `TabsList` (`components/motion/tabs.tsx`) keys its layout/clip synchronization effects on the typed `tabsKey` registered by `TabsTrigger` rather than unstable JSX `children` identity, caches RTL direction during layout/resize passes, coalesces passive scroll measurements to `requestAnimationFrame`, and relies on the scroll viewport's linear `maskImage` edge fade instead of per-frame edge `backdrop-blur` overlays.
- `useHardwareCursorListeners` (`components/custom-cursor/hooks/use-cursor-listeners.ts`) tracks cached hardware cursor visibility state so 60-240Hz `pointermove` events do not rewrite `documentElement` and `body` class lists redundantly.
- `ExpandableTabs` (`components/motion/expandable-tabs.tsx`) batches window `resize` viewport width reads via `requestAnimationFrame` with equality checks.
- `FlasherStudioPanel` (`features/lighting/components/FlasherStudioPanel.tsx`) isolates live `pinsState` / `pinsAnalogValue` / `pinsPwmResolution` subscriptions into a memoized `LiveLampMonitor` sub-component and uses compositor-only opacity transitions on beat indicator dots. ESP32 firmware, MQTT/WebSocket payloads, and Native code remain unchanged.


## Android local Vosk speech models (8 December 2026)

The Android Capacitor bridge supports user-imported Vosk speech models without changing the shared voice-command domain logic.

- The Voice Commands settings section exposes model import and selection only when the runtime is Capacitor Android. The Android Storage Access Framework opens a ZIP picker; the app copies and extracts the selected archive into its private files directory.
- ZIP extraction rejects absolute paths, parent traversal, paths escaping the staging directory, excessive entry counts, and expanded archives above 1.5 GB. A model is accepted only when the Vosk acoustic model, configuration and graph files are present. Model archives are not bundled with the APK and are not uploaded.
- The active model ID is stored in Android SharedPreferences. Model files and metadata remain in app-private storage and are removed when the user deletes the model or uninstalls the app.
- Android voice sessions use the active Vosk model through Vosk Android SpeechService and emit the existing speech partial/result/error events. When no Vosk model is active, the existing Android SpeechRecognizer path remains the fallback.
- The TypeScript voice-session adapter, transcript events, command matching, semantic/exact matching, macro execution, segment actions, ESP32 commands and MQTT/WebSocket contracts remain unchanged.
- Vosk 0.3.75 and JNA 5.18.1 are included by the Android preparation script. R8 keep rules preserve Vosk/JNA reflection and native loading.
- This implementation targets Android only. iOS continues to use its existing Apple Speech Framework plugin and is not changed by this feature.

Operational notes: users should import a model archive obtained from a trusted Vosk model source. Model language is inferred from the archive name for display only; successful installation validates the model directory layout, while actual recognition quality and device memory headroom still require physical-device testing.


## Per-segment appearance propagation across workspace renderers (8 December 2026)

- Browser-local segment appearance is resolved by `useSegmentPersonalizationStyle` in `features/iot/components/sortable-segment-card/hooks/`. It selects only the selected segment's saved background and border colors from `usePreferencesStore` and returns a memoized presentation-only `CSSProperties` object.
- The shared hook is consumed by the Grid `ActiveCard`, Canvas `CanvasSegmentNode`, Trellis `TrellisSegmentTile` and `TrellisSegmentView`, and Spatial `SpatialSegmentHtmlCard`. This keeps visual overrides consistent regardless of the selected workspace renderer and allows Zustand's selector subscription to update mounted cards when a saved preference changes.
- Canvas and Spatial segment-card surfaces use ordinary semantic background utilities rather than important background utilities, so the inline tint can participate in the CSS cascade. The user-selected border color is applied on the same outer card surface as the background tint.
- The Modules preview remains a local draft and does not write to the saved preference store until the explicit Save action. Applying saved appearance changes only updates the browser-local preferences store; it does not alter segment records, IoT store state, MQTT/WebSocket messages, Cloudflare payloads, or ESP32 behavior.


## Group-level segment personalization (8 December 2026)

- `usePreferencesStore.groupPersonalizations` stores browser-local group appearance by the existing group name key. Preference schema version 9 migrates version 8 data by preserving all prior segment preferences and defaulting the new group map to an empty object.
- The Modules personalization workspace offers separate segment and group editors. Group edits remain local drafts until the explicit Save action and support background tint, accent border and CSS-generated patterns (dots, grid, diagonal, stripes and crosshatch).
- `buildSegmentPersonalizationStyle` is the shared presentation resolver used by all segment-card renderers. Explicit per-segment background/border values override matching group defaults; group patterns remain inherited. Group and segment appearance stay outside the hardware segment schema, Cloudflare configuration, MQTT/WebSocket messages and ESP32 payloads.
- CSS gradients are used instead of image assets. The pattern overlay is low-contrast and uses the dashboard's semantic text color token; preserve text contrast in both themes.


## LDR calibration and physical ADC delta settings (8 December 2026)

- Extends analog sensor interpretation with an LDR model backed by reference lux-meter points. Lux remains unavailable until a valid monotonic calibration curve is applied; the active curve supports either voltage-divider direction and is interpolated between measured points.
- Extends interpreted analog conditions and range editing to calibrated Lux while keeping persisted and transmitted device thresholds in raw ADC units. Reverse-direction LDR curves retain ordered ADC boundaries and positive hysteresis.
- Makes LM35 minimum-send-change controls accept Celsius and converts the requested temperature delta to the raw ADC count expected by the existing ESP32 configuration. The same physical threshold is preserved when ADC resolution or LM35 calibration changes.
- No ESP32 firmware, MQTT/WebSocket payload or backend protocol changes.


## Modular Monolith and Selective Hexagonal Architecture (8 December 2026)

The accepted architecture decision is **Modular Monolith with selectively applied Hexagonal Architecture**. It formalizes the existing feature-oriented dashboard structure and the small set of ports already used at volatile external integrations; it does not authorize a blanket layered rewrite or a microservice split.

The canonical decision package is maintained separately:

- `.ai-architect/decisions/ADR-001-modular-monolith.md` — accepted decision, alternatives, trade-offs, and observable criteria.
- `.ai-architect/architecture-contract.yaml` — module responsibilities, dependency policies, data ownership, required practices, and prohibited practices.
- `.ai-architect/project-context.md` — current product, module, runtime, and persistence context.
- `.ai-architect/implementation-plan.md` — incremental milestones and constraints for future implementation.

Key implementation direction:

- Keep product behavior inside its owning `features/<feature>/` module; `app/` remains the composition root.
- Keep shared, feature-agnostic UI primitives in `components/` and platform-wide utilities in `lib/`.
- Use ports only for concrete external, volatile, or ownership seams. The existing `IDeviceSyncPort` is the reference example, not a template to apply to every function.
- Keep MQTT, local WebSocket, Cloudflare Worker, browser-local preferences, and Capacitor Native details in the modules that own those integrations.
- Keep live device state, durable shared configuration, personal browser preferences, and Android app-private model data under distinct owners.
- Preserve the GitHub Pages and Capacitor static-export deployment paths; do not introduce dependencies on a Next.js server runtime into those builds.

The decision is append-only. A material change to this direction requires a new ADR that supersedes ADR-001 rather than silently rewriting its accepted rationale.

## Architecture Conformance Baseline (8 December 2026)

The initial source-level conformance review is recorded in [`docs/ARCHITECTURE-CONFORMANCE.md`](docs/ARCHITECTURE-CONFORMANCE.md). It found no confirmed violation in the inspected paths. It records one low-severity possible drift around use of the broad compatibility dashboard context and identifies the inspected modules that are deliberate, cohesive orchestration points.

The review is a bounded source inspection, not proof of whole-repository or runtime conformance. Firmware, Cloudflare Worker implementation, Native runtime behavior, and a complete dependency graph require their own reviews.
