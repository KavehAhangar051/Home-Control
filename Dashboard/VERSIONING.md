# Home Control versioning and release policy

Home Control uses independent Semantic Versioning 2.0.0 tracks for the Dashboard/OTA bundle and the Android Native application.

## Canonical metadata

The only version source of truth is version.json:

- dashboard: version of the web dashboard and OTA bundle.
- native: version of Android-native code, Capacitor plugins, permissions, and native configuration.
- androidVersionCode: Android's monotonically increasing integer. It is not a user-facing version.
- schemaVersion: version of this metadata file's schema.

package.json.version MUST exactly equal version.json.dashboard. CI checks this on every relevant push and before every release. Android's generated Gradle file is stamped from version.json; workflow run numbers never determine product versions.

## Migration baseline

The previous pipeline used run-number identifiers rather than product versions. The highest published OTA identifier is ota-792-1; its Android package uses the legacy label 1.0.792.1 and versionCode 79201.

The one-time SemVer migration baseline is stored permanently in version.json under legacyBaseline. Do not lower or remove these floors:

| Track | Current baseline | Meaning |
|---|---:|---|
| Dashboard | 1.0.792 | Maps legacy ota-792-1 to 1.0.792 |
| Native | 1.0.792 | Maps legacy 1.0.792.1 to 1.0.792 |
| Android versionCode | 79201 | Last known published APK code; the first new Native release must use a greater code |

The OTA checker understands these legacy labels during migration. New releases MUST use SemVer tags; legacy ota-* tags are ignored.

**One-time client migration bridge:** Dashboard 1.0.792 clients only discover legacy `ota-*` releases. The dedicated parent workflow `Publish legacy OTA compatibility bridge` publishes `ota-793-1` as a compatibility alias containing byte-identical `home-control-ota.zip` from `dashboard-v1.0.793`, with the same verified SHA-256 digest. This alias is not a separate product release or build. The updated checker normalizes `ota-793-1` to `1.0.793`; all subsequent product releases remain SemVer-only. The workflow uses `CHILD_REPOS_TOKEN`; that token must include the classic `workflow` scope or fine-grained `Workflows: Read and write` permission because the source commit includes workflow-file changes.

## SemVer increment rules

Use the same rules independently for Dashboard and Native:

- PATCH: backward-compatible fixes, e.g. 1.4.2 to 1.4.3.
- MINOR: backward-compatible functionality, e.g. 1.4.2 to 1.5.0.
- MAJOR: breaking changes, e.g. 1.4.2 to 2.0.0.
- Prereleases: 1.5.0-alpha.1, 1.5.0-beta.1, 1.5.0-rc.1. They sort below the corresponding stable release.

Conventional Commits are required for readable history and release decisions:

- fix: normally indicates a PATCH.
- feat: normally indicates a MINOR.
- type(scope)!: or a BREAKING CHANGE footer indicates a MAJOR.

Commit types guide the release decision; they do not silently modify versions.

## Dashboard release notes

From 1.8.16 onward, dashboard version entries are maintained in [CHANGELOG.md](CHANGELOG.md). The summaries below are preserved for earlier dashboard versions that were not written in Keep a Changelog format at the time.

<a id="dashboard-release-history-before-1816"></a>

### Dashboard 1.8.15

- Replaces per-node workflow incoming-signal summary allocations with a compact bitmask in the precompiled evaluator. Preserves incoming-edge traversal order, cycle handling, timer/segment/group evaluation and action dispatch. Dashboard-only PATCH optimization.

### Dashboard 1.8.14

- Merges optimistic digital and analog state for batch pin actions in one Zustand update, skipping unchanged values while preserving the existing gateway dispatch, rollback, timer and device protocol behavior. Corrects the magnetic-target benchmark to reuse the gesture-scoped validator used by the live pointer path. Dashboard-only PATCH optimization.

### Dashboard 1.8.13

- Extends the opt-in browser performance report with Long Animation Frame timing breakdowns and bounded attribution for the three longest contributing main-thread scripts. Script query strings and fragments are excluded; collection remains local and production-opt-in. No ESP32, MQTT, persistence, Native or backend behavior changes. Dashboard-only PATCH.

### Dashboard 1.8.12

- Removes redundant recursive JSON-tree validation from MQTT `state_sync` record parsing after `JSON.parse`, while retaining the existing field-level type and range checks. Two CodSpeed CPU Simulation runs measured the full snapshot parser at 0.9438–0.9439 ms versus the 1.0275 ms baseline (about 8.1% lower modeled CPU time). MQTT payloads, ESP32 protocol semantics, state ordering, acknowledgements, and timer behavior are unchanged. Dashboard-only PATCH.

### Dashboard 1.8.11

- Removes permanent `will-change` and `backface-visibility` promotion hints from Canvas perimeter sparks and Workflow signal particles. Existing CSS/WAAPI transforms, artwork, timing, reduced-motion behavior, and page-visibility pausing remain unchanged. Dashboard-only PATCH optimization; no Native, ESP32, MQTT, persistence, or backend contract changes.

### Dashboard 1.8.10

- Prepares Spatial scene shaders through Three.js `WebGLRenderer.compileAsync()` before the first draw and repeats preparation after WebGL context restoration. Software-renderer pacing, scene contents, interactions, and all ESP32/MQTT/backend contracts remain unchanged. Dashboard-only PATCH release.

### Dashboard 1.8.9

- Moves Mobile Dock shell, tab and label size transitions to Motion layout projections, with scale-corrected nested content and geometry-keyed measurements. Existing panel/pill choreography, drag, RTL, reduced-motion preference and hardware/backend contracts are preserved. Dashboard-only PATCH optimization.
- Keeps off-screen Dock label measurement refs and observers stable across active-route/panel updates, remeasuring only when the rendered item IDs or labels change. Existing RTL sizing and responsive behavior are preserved.

### Dashboard 1.8.8

- Reuses the workflow connection validator for magnetic target checks while workflow node/edge references remain stable, avoiding repeated graph-validator construction during pointer gestures.
- Removes duplicate pointer-distance checks from the per-frame magnetic-target calculation while retaining the gesture threshold check in the pointer event handlers.

### Dashboard 1.8.7

- Restores the icon picker's independent responsive sheet/dialog choreography and removes the Center Morph wrapper from this frequent contextual selection flow. Clarifies that Center Morph is reserved for centered blocking dialogs and avoids persistent clip-path layer promotion in the picker; no Native, ESP32, MQTT, persistence or backend contract changes.

### Dashboard 1.8.6

- Memoizes Center Morph modal animation targets across form/status re-renders and skips unnecessary container geometry reads in non-Iris WAAPI page transitions. Existing modal/page choreography, reduced-motion behavior, and all hardware/backend contracts are preserved. Dashboard-only PATCH optimization.

### Dashboard 1.8.5

- Coalesces Canvas group-body touch-scroll writes to the display frame and flushes the final pending delta on pointer completion and pinch handoff. Existing gesture thresholds, scroll behavior, Canvas motion, and hardware/backend contracts are preserved. Dashboard-only PATCH optimization.

### Dashboard 1.8.4

- Removes unnecessary pop-layout positioning from fixed-slot action icon swaps while retaining the existing icon animations.
- Removes persistent clip-path layer promotion from Center Morph modal surfaces without changing the reveal/exit choreography. Dashboard-only PATCH optimization; no Native or ESP32/backend protocol changes.

### Dashboard 1.8.3

- Standardizes true modal panels on the shared Center Morph surface while preserving each modal's existing responsive placement, focus behavior, form state, and close semantics. Dashboard-only PATCH release.
- Scopes Morph Select shared-surface, toast-stack, ColorPicker label, and tab-indicator layout measurements to geometry-changing state updates. Existing morph, color-label, tab-indicator, entrance, exit, and stack-reflow animations remain intact.

### Dashboard 1.8.2

- Uses Motion's lazy `m.*` primitives for Morph Select so the shared-layout animation remains compatible with the dashboard's `LazyMotion` feature loading and avoids eagerly opting into the full motion component bundle. Dashboard-only PATCH optimization.

### Dashboard 1.8.1

- Preserves the closing phase of the Morph Select shared-surface transition while keeping Base UI responsible for selection, focus, and keyboard behavior. Dashboard-only PATCH correction.

### Dashboard 1.8.0

- Applies the beUI Morph Select shared-surface interaction to the centralized dashboard Select component.
- Retains Base UI selection semantics, option values, form events, keyboard/focus behavior, and all ESP32/MQTT/backend contracts. Dashboard-only PATCH release.

### Dashboard 1.6.3

- Keeps registered-segment rows geometrically stable when delete confirmation opens on mobile. Presentation-only; segment records, GPIO validation, MQTT commands, persistence, Cloudflare synchronization and Native behavior are unchanged.

### Dashboard 1.6.1

- Reuses the spatial renderer's raycast target and intersection buffers instead of allocating them on each hover probe.
- Reuses Three.js world matrices already prepared by the WebGL render pass for CSS3D overlay projection.
- Skips unchanged node transforms and updates selection, drag, hover and active-state materials only for affected nodes; avoids redundant drawing-buffer resizes when effective DPR is unchanged.
- Dashboard-only PATCH release. No Native version, Android versionCode, ESP32 behavior, MQTT protocol, persistence schema or device command semantics changed.

## Release tracks

### Dashboard-only release

1. Update version.json.dashboard and package.json.version to the same higher SemVer.
2. Run bun run version:check, lint, typecheck, and tests.
3. Commit the metadata and code to main.
4. After successful bidirectional synchronization, the parent Home-Control workflow validates the Dashboard and automatically creates the matching tag dashboard-vX.Y.Z on the synchronized child main commit. Verify the tag and OTA workflow; do not create the tag manually.

Only this tag builds and publishes home-control-ota.zip. A normal push to main deploys the website but MUST NOT create an OTA release.

### Native release

1. Update version.json.native to a higher SemVer.
2. Increase androidVersionCode above every previously published Native release code. Never reuse a code.
3. Commit the metadata and native code to main.
4. After successful bidirectional synchronization, the parent Home-Control workflow validates the Dashboard and automatically creates the matching tag native-vX.Y.Z on the synchronized child main commit. Verify the tag and Android build workflow; do not create the tag manually.

Only this tag builds the APK and AAB. Android versionName and versionCode are stamped from canonical metadata. CI run numbers never determine product versions.

If Android compilation, signing, APK/AAB verification, or provenance succeeds but the final GitHub Release publication step fails, use the `Recover unpublished Native release` workflow. It reuses the verified artifact from the original successful tag run, validates its checksums and attestations, and publishes against the existing immutable tag without rebuilding or changing product versions.

If both tracks change in one commit, update both tracks and create both matching tags on that same commit.

## Release safety gates

On every relevant push, CI also verifies that current metadata is not lower than any published SemVer tag. Before publishing, CI verifies strict SemVer syntax and prerelease ordering, package/dashboard equality, tag-to-metadata equality, tag ancestry from main, strictly increasing versions per track beyond the immutable legacyBaseline floors, and strictly increasing Android versionCode for Native releases beyond the legacy code floor.

OTA and Android artifacts are created as draft releases and become public only after asset verification. Published versions are immutable. If a release has a defect, publish a higher PATCH version; do not replace or reuse its version/tag.

OTA delta assets are uploaded serially with a minimum one-second interval to respect GitHub content-creation and secondary-rate limits. Transient upload failures use bounded backoff; do not parallelize release-asset uploads. If optional per-file delta uploads still fail after retries, `.github/workflows/ota-release.yml` omits the incomplete delta manifest and proceeds to verify and publish the already-uploaded, attested full `home-control-ota.zip` so the release is never left stuck as a draft.

If a Dashboard OTA workflow still fails after uploading the full ZIP, recovery (`.github/workflows/publish-ota-draft.yml`) resolves the draft release by database ID via `gh release view` (never `/releases/tags/<tag>`, which returns HTTP 404 for drafts), downloads the existing draft ZIP, verifies GitHub's SHA-256 digest and the original workflow attestation, validates the bundle, removes any incomplete optional delta manifest, and publishes the full-ZIP fallback. Recovery never replaces an existing release asset.

The OTA and Native update clients discover only published, non-prerelease `dashboard-v*` and `native-v*` releases using lightweight `git/matching-refs` and bounded descending `releases/tags/<tag>` probes (never `/releases?per_page=100`). A tag whose release is still building or in draft never blocks updates: the client resolves the newest published verified release and optionally displays a non-blocking status notice (`pendingReleaseVersion`) for the newer in-progress tag. The client bypasses the HTTP cache for release discovery and strictly verifies official download URLs and SHA-256 digests before download.

Native Android APK/AAB publication is finalized by `.github/workflows/recover-native-release.yml` after a successful `Publish OTA Bundle` run for a `native-v*` tag. The recovery workflow verifies the original artifact checksums and GitHub attestation before publishing; creating a Native tag alone does not make an APK downloadable.

### GitHub Release API and workflow permission constraint

- The immutable SemVer tag is created first by the parent synchronization workflow. A release workflow must create the Release against that existing tag using `gh release create <tag> --verify-tag`.
- Do not pass `--target <tag-commit-sha>` when creating a Release with the built-in `GITHUB_TOKEN`. If that commit adds or modifies files under `.github/workflows/` relative to the default branch, GitHub requires the token's Workflows: write permission; that permission cannot be granted to `GITHUB_TOKEN`, and the API returns `403 Resource not accessible by integration`.
- Omitting `--target` avoids that permission boundary. The existing immutable tag remains the release identity; `target_commitish` is not proof of the tag's commit. Validate the Release `tag_name`, resolve the tag independently, and verify the attached asset digest and provenance.
- Apply this rule to Dashboard, Native, and recovery/finalization workflows. Do not work around it by replacing tags or weakening tag protection.

## GitHub repository protection

Configure GitHub Rulesets as follows:

1. In both repositories, protect main from force pushes and deletion. Keep direct pushes available because this project works directly on main.
2. In Home-Control-Dashboard, create tag rulesets targeting dashboard-v* and native-v*.
3. Restrict updates and deletion of those tags; allow creation only to the maintainer/release automation.
4. Keep release tags permanent. A new release always gets a new SemVer tag.

GitHub Rulesets are repository settings, not source files. They must be enabled in Settings, Rules, Rulesets by an account with repository administration access.

## Routine commands

- Validate metadata: bun run version:check
- Validate release history before a tag build: bun run version:history -- dashboard-vX.Y.Z or native-vX.Y.Z
- Full local checks: bun run check

The parent Home-Control repository and this child repository are synchronized bidirectionally using Git subtree history. Dashboard code changes may be committed to main in either repository; the synchronization workflow reconciles both histories and stops on conflicts. Do not independently edit both copies of the same file. Create dashboard-v* and native-v* release tags in this child repository because the release workflows run here.

## AI agent release execution policy

Every coding agent must read the repository-root AGENTS.md before inspecting or changing code and must read this document before any version or release decision. When working from the parent repository, it must also read the parent root AGENTS.md and the relevant module instructions.

### When implementation requests authorize publication

A user request to implement/fix a change and complete the work under this project's normal commit/push workflow authorizes the agent to perform the required version bump and publish the matching release tag(s) for affected shipped artifact(s). The agent must not ask for a second confirmation solely to perform these routine release steps.

This authorization does not apply to analysis, explanation, review, or planning-only requests; requests explicitly limited to code changes without publication; or requests that explicitly say not to release. If the affected release track or publication impact is materially ambiguous, the agent must stop before publishing and ask one focused question.

### Release decision matrix

| Change scope | Version track | Release tag | Expected artifact |
|---|---|---|---|
| Dashboard UI, frontend logic, web assets, OTA runtime behavior | Dashboard | dashboard-vX.Y.Z | OTA ZIP |
| Android source, Capacitor/native plugins, permissions, Gradle/native build config, native-only dependencies | Native | native-vX.Y.Z | APK and AAB |
| Changes affecting both shipped tracks | Both | Both matching tags on the same verified commit | OTA ZIP, APK, AAB |
| Documentation, tests, CI, or internal tooling only, without shipped runtime changes | None | No product tag | No product release |

A Dashboard-only release must not increment the Native version or Android versionCode. A Native-only release must not increment the Dashboard version. For a combined release, update both independent tracks. Never invent a Hardware or Database release tag; those repositories currently have no independent product release track defined here.

### Mandatory release sequence

1. Classify actual code impact before editing and inspect current version.json, package.json, published tags, and release history.
2. Choose PATCH/MINOR/MAJOR based on compatibility and behavior impact. Never lower, reuse, or overwrite a version.
3. Update only affected version fields. For Dashboard, keep package.json.version equal to version.json.dashboard. For Native, increase androidVersionCode above every previously published value.
4. Run relevant, practical checks such as bun run version:check and focused tests. Full verification and Build commands are optional and are not commit prerequisites; record their actual status.
5. Commit the complete change and version metadata to main with a meaningful Conventional Commit, then push directly to main.
6. Do not wait for parent synchronization, GitHub Pages, tag-triggered workflows, builds, or artifact publication before reporting the successful push. The parent synchronization workflow creates matching release tags for newer product versions; do not create duplicate tags manually.
7. Report the exact commit, version bumps, expected tags, and artifacts. Mark synchronization, tag creation, workflow results, and artifacts as unverified unless they are already visible; a successful push is not proof of publication.
8. If a push is rejected or a protection rule blocks it, report the exact failure. Never bypass rulesets, force-push, delete/reuse tags, or rewrite history.

All Git changes remain on main. Never run git pull, force-push, or rewrite history.


## Native 1.4.0

- Adds user-managed, app-private Vosk speech model ZIP import, validation, activation and removal on Android.
- Uses the active local Vosk model for Android microphone recognition while retaining the existing Android SpeechRecognizer fallback and event contract.
- Adds Vosk Android 0.3.75 and JNA 5.18.1 dependencies. Android versionCode: 79217.
- Dashboard companion version: 1.16.0, required for the Android-only model management interface.

## Dashboard 1.24.2

- Makes the highest stable Dashboard tag authoritative during OTA discovery. A missing or draft GitHub Release is surfaced as an incomplete publication instead of silently presenting an older release.
- Keeps release discovery on the lightweight matching-refs and exact-tag APIs; it no longer falls back to the expensive all-releases endpoint.
- Uses the universal Native APK for installed bridges older than 1.4.7 so the first Native upgrade remains compatible with their universal-only URL allowlist.

## Native 1.4.7

- Allows the native URL bridge to open only the official universal APK or one of the four exact ABI-specific APK assets.
- Keeps the universal APK as the upgrade path for older installed bridges; newer bridges can use smaller ABI-specific APKs.
- Makes Android resource shrinking task-aware: ABI-split APK builds retain R8 code minification without resource shrinking, while AAB builds disable APK splits and retain resource shrinking. This avoids AGP duplicate shrunk-resource outputs.
- Android versionCode: 79224. Dashboard companion version: 1.24.2.

## Native 1.5.0

- Fixes Vosk model validation in `AndroidRuntimePermissionsPlugin` to match `vosk-api` V2 and V1 layouts, accepting both static (`HCLG.fst`) and dynamic (`HCLr.fst` + `Gr.fst` + `disambig_tid.int`) graphs without requiring `graph/words.txt` (fixing `vosk-model-small-fa-0.42.zip` import).
- Relaxes SAF ZIP selection MIME filtering, adds `pickSpeechModelFolder` for importing extracted Vosk model folders via `DocumentsContract`, supports nested archives up to depth 3, and preserves main-thread safety on stop/activation.
- Android versionCode: 79225. Dashboard companion version: 1.26.0.

## Native 1.5.1

- Adds background pre-warming (`warmupSpeechModel` + lifecycle warmup), warm `Recognizer` reuse with `reset()`, lightweight decoding flags (`setWords(false)`, `setPartialWords(false)`, `setMaxAlternatives(0)`), `LibVosk.setLogLevel(LogLevel.WARNINGS)`, `THREAD_PRIORITY_AUDIO` / `THREAD_PRIORITY_BACKGROUND` thread tuning, and off-UI-thread `SpeechService.shutdown()`.
- Adds automatic native memory release after 45 seconds in background (`handleOnStop`) and under Android memory pressure (`ComponentCallbacks2`), partial transcript deduplication, active model directory caching, `speechModelStateChanged` events, and 64 KB buffered ZIP/folder model import I/O.
- Android versionCode: 79226. Dashboard companion version: 1.26.2.

## Native 1.5.2

- Adds Android locale resource trimming (`resourceConfigurations += ['fa', 'en']`), APK/AAB `META-INF` packaging metadata exclusions, and release R8 `android.util.Log` (`v`/`d`/`i`) stripping in `scripts/prepare-android.mjs`.
- Elevates Capacitor WebView renderer priority via `WebView.setRendererPriorityPolicy(RENDERER_PRIORITY_IMPORTANT, false)` on API 26+ in `MainActivity.onCreate`/`onStart` and disables WebView remote debugging on non-debuggable release builds for consistent 60 FPS WebView execution.
- Android versionCode: 79227. Dashboard companion version: 1.26.3.

## Native 1.6.0

- Adds `AlwaysOnVoiceService` (`foregroundServiceType="microphone"`, `PARTIAL_WAKE_LOCK`, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MICROPHONE`, `WAKE_LOCK`, `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`) for offline background and screen-off Vosk listening with hardware DSP (`NoiseSuppressor`, `AutomaticGainControl`, `AcousticEchoCanceler`), adaptive energy VAD, 320 ms pre-roll ring buffer, phone-call/push-to-talk auto-pause, and a one-tap Stop notification action.
- Upgrades `AndroidRuntimePermissionsPlugin` with dynamic Vosk grammar biasing, top-3 N-best alternatives (`setMaxAlternatives(3)`), live always-on config sync (`startAlwaysOnVoice`, `stopAlwaysOnVoice`, `getAlwaysOnVoiceState`, `updateAlwaysOnVoiceConfig`, `drainPendingAlwaysOnTranscripts`), and battery optimization exemption helpers (`isIgnoringBatteryOptimizations`, `requestBatteryOptimizationExemption`).
- Android versionCode: 79228. Dashboard companion version: 1.27.0.

## Native 1.7.0

- Upgrades `AlwaysOnVoiceService` with single-pass RMS+ZCR speech-band VAD + 64 ms onset debounce, grammar-signature caching, Java-side `[unk]` noise filtering, low-battery (`<=15%` unplugged) / Android Power-Saver auto-pause (`battery_paused`) with WakeLock release when paused, and `START_STICKY` persisted model-path recovery.
- Adds `openOemBackgroundSettings` and manufacturer detection (`manufacturer`, `oemOptimizationRecommended`) to `AndroidRuntimePermissionsPlugin` for Xiaomi/Redmi/POCO, Samsung, Huawei/Honor, Oppo/Realme, OnePlus, and Vivo.
- Android versionCode: 79229. Dashboard companion version: 1.28.0.

## Dashboard 1.29.0

- Adds paired light/dark appearance presets and four focused overrides for the primary/secondary accent and both background modes.
- Keeps appearance preferences browser-local. No Native version or Android versionCode change is included.

## Retention policy and track-bump validation

- **5-version retention window:** `.github/workflows/release-retention.yml` runs `scripts/cleanup-github-releases.mjs` automatically whenever a GitHub Release is published (`release: [published]`) or a release/recovery workflow completes. It retains strictly the **latest 5 published SemVer releases and matching tags** for `dashboard-v*` and **latest 5 published SemVer releases and matching tags** for `native-v*`, while pruning version #6 and older, abandoned drafts, and legacy `ota-*` / `android-build-*` entries. Fresh in-flight drafts (<45 minutes old) newer than the latest published version are protected until publication finishes.
- **Tag protection ruleset requirement:** Automatic pruning of `dashboard-v*` and `native-v*` tags older than the latest 5 requires `ADMIN_GITHUB_TOKEN` (Repository Admin) to be allowed in the bypass list of `rulesetNumberOne` (or removing only the `deletion` rule while keeping `update` and `non_fast_forward` immutability active). Release cleanup runs unconditionally even if tag deletion is restricted.
- **Track-bump CI guard (`bun run version:tracks`):** `scripts/check-track-version-bump.mjs` runs inside `.github/workflows/version-policy.yml` and fails whenever shipped Dashboard runtime files (`app/`, `components/`, `features/`, `lib/`, `public/`, `styles/`, `next.config.*`) or shipped Native files (`android/`, `capacitor.config.*`) change since the latest track tag without advancing the corresponding `version.json` track (and `androidVersionCode` for Native).
