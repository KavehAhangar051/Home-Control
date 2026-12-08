# Testing

## Android Native generated-source gate

- The Capacitor preparation step generates `AndroidRuntimePermissionsPlugin.java` from `scripts/prepare-android.mjs`. Preserve Java escape sequences in the generator template (`String.raw`) and verify the generated source through the Android release workflow's `compileReleaseJavaWithJavac` step.
- A successful web-assets build or version-policy check is not sufficient evidence of a valid Native release; APK/AAB packaging must pass after generated Java compilation.


## IoT dispatch and persistence outcome contracts

- Existing `safety-net.test.mjs` coverage verifies Local WebSocket-before-MQTT routing, push-mode Cloudflare exclusion, and command-dispatch failure behavior. Cloudflare API tests verify Worker ACK parsing and failure results.
- Existing `sensor-analytics.test.mjs` coverage protects bounded local history, sample freshness, trend direction/rate calculations, threshold normalization/evaluation, and CSV escaping/serialization.
- Sensor analytics CustomEvent payloads are JSON-serialized before entering the existing storage parsers; handle `JSON.stringify`'s `undefined` result explicitly so unsupported event details fall back safely without representation-only `typeof` narrowing.
- A normal `IDeviceSyncPort` boolean result means local transport acceptance only; it is not MQTT PUBACK or proof of physical actuation. `preventMqtt` is persistence-only and succeeds only when an applicable Worker write is acknowledged.
- Worker persistence runs independently of normal hardware dispatch. When enabled, UI callers can request a separate Worker-failure notification. Batch failure is not proof that no pin was saved: Worker writes fan out across independent per-pin Durable Objects.
- Do not add tests for UI toast appearance. New domain/protocol tests remain subject to the explicit owner-approval rule below.

## Policy: High-Signal Domain/Protocol Tests Only (No UI or Throwaway Tests)

- **What belongs in `tests/`:** Only deterministic, high-signal tests covering hardware/wire protocols (ESP32 GPIO validation, MQTT binary/JSON frames, Local WS controller), Cloudflare sync & mappers, Zustand optimistic-state invariants, workflow graph evaluation, automation scheduling/validation, and voice command matching.
- **What is strictly prohibited:** Do **not** write or keep temporary, throwaway, or UI-detail unit tests (such as Tailwind/CSS class merging, pixel-grid geometry, animation easing/FPS tiers, icon chunk loaders, DnD layout indices, or component visual layout assertions).
- **Presentation-only analog output feedback:** the shared segment icon tile follows the live normalized PWM percentage with semantic `--accent3` colors. This CSS/UI detail remains outside automated tests under the policy above; report browser verification separately.
- **Presentation-only segment inventory:** search and type/group filters derive from the current segment array in `SegmentList`; they do not modify segment records, ESP32 commands, MQTT frames, or Cloudflare payloads. On narrow phones, browser verification must also confirm that opening/canceling delete confirmation does not reflow segment text or increase row height; the existing confirmation and Dissolve behavior remain intact. Keep these UI details outside automated tests under the policy above and report browser verification separately.
- **When to author new tests:** Do not add new tests as routine work unless the project owner explicitly requests them for critical domain or protocol logic.
- **Mandatory doc sync:** Whenever code or tests change, update `docs/TESTING.md` (along with `ARCHITECTURE.md` / `DESIGN.md`) immediately so documentation stays accurate and trustworthy.
- **Temp cleanup:** Delete temporary verification outputs (such as temporary screenshots and logs) before completing a task.

## Tooling & Verification Policy

- **Runner:** Node built-in `node:test` + `node:assert/strict` with custom TypeScript path-alias loader (`tests/ts-loader.mjs`, using `@typescript/typescript6` for legacy `transpileModule` compatibility while the app compiles with TypeScript 7).
- **Focused test command:** `bun run test` (`node --import ./tests/ts-loader.mjs --test tests/*.test.mjs`).
- **Single local/CI quality gate:** `bun run r -- bun run verify:ci`. It runs Biome lint, Anti-Slop RuleTester, Oxlint, TypeScript typecheck, changed-source Biome formatting, domain/protocol regression tests, and the same three Knip audits used by GitHub Actions. `bun run r -- bun run check` additionally validates version metadata.
- **Formatting:** `bun run format` mutates files and is only for applying formatting. Never use it as verification. `bun run format:check` is read-only, checks staged/unstaged/untracked source changes locally, and uses the exact same `scripts/check-format.mjs` entrypoint in CI against the commit diff.
- **Bridge contract:** `tools/agent-bridge.py` must pass composite package scripts (`check`, `verify:ci`, `format:check`, `knip:check`) through unchanged; it must not replace them with a partial hard-coded list.
- **Verification reporting:** Report the composite gate result and separately identify build, browser/device, and platform-specific verification. Tests remain a diagnostic/regression suite rather than a mandatory production-build gate. A skipped/unavailable command is unverified, never passing.

## iOS native validation workflow

- The iOS preparation script generates and synchronizes the standard Capacitor project and maintains the app's microphone/speech usage descriptions. It must not inject the removed custom `IOSSpeechRecognitionPlugin` or replace Capacitor's generated `SceneDelegate`; that Swift bridge was intentionally removed on 6 December 2026.
- The simulator validation workflow is a native build-tooling check. Dashboard-only source changes are still validated and published through the GitHub Pages workflow independently.

## Security remediation verification (6 December 2026)

- Existing Local WebSocket protocol suites remain the regression surface. Incoming pin keys are normalized before use, state maps are built from safe entry tuples, and log records no longer contain raw remote state payloads. No UI-detail or temporary tests were added.
- Service Worker control messages require the same origin and an in-scope page client. Impeccable detector messages require the current window and exact page origin; its HTTP helper scripts are limited to fixed loopback `localhost` sources for the opt-in local development tool and carry a narrow CodeQL suppression rationale.
- The Brainstorming helper stores cookies in a `Map`, uses `execFile` rather than a shell for its configured browser executable, and creates its stop marker exclusively with no-follow semantics.
- Third-party GitHub Actions are pinned to immutable commit SHAs. Source-level validation does not prove that CodeQL has re-analyzed this commit; check its next run before claiming the alert set is clear.

## OTA release integrity invariants

- Delta asset filenames are derived from normalized output paths, so the same name can exist with stale bytes from an earlier attempt. Before reusing a draft-release asset, compare its GitHub byte size and SHA-256 with the freshly packaged file. Replace a mismatched asset only while the release is a draft; never delete or overwrite assets in a published release.
- Upload Delta assets one at a time with a two-second cadence rather than a large concurrent/bulk burst. Retry only recognized transient GitHub secondary-rate-limit or gateway/timeout failures, with bounded 60/120/180-second backoff. After an ambiguous upload failure, inspect Release asset metadata first and accept the upload only when both byte size and SHA-256 match. Fail closed on permission, validation, or non-transient errors.
- The final release gate must validate the embedded manifest digest, manifest version/schema, safe target paths, asset URLs, every referenced asset's size and SHA-256, and the required Next.js entry files before publishing. The full OTA ZIP remains the verified fallback when delta packaging is unavailable.

## Voice command matching invariants

- Semantic voice matching canonicalizes Persian spelling variants, command particles and equivalent state words while preserving ON/OFF polarity. A command for «روشن» must never match an utterance meaning «خاموش». Exact mode accepts only the normalized saved phrase; it does not apply synonyms or fuzzy matching, and a near-match to an exact command must not fall through to the generic segment parser.
- Fuzzy matching for short equipment names must reject near-tied candidates rather than dispatching to an arbitrary output. Native recognition receives configured command and segment names only as vocabulary hints; hints must not bypass semantic/exact matching or GPIO validation. Existing GPIO validation and action-dispatch guards remain the final execution boundary.

## Device command dispatch invariant

Digital, PWM, and batch controls update local optimistic state immediately and dispatch through the existing Local WebSocket/MQTT routes. Cloudflare persistence starts independently and does not block the hardware dispatch path. A database-saved success notification is permitted only after a positive Worker ACK for a user-initiated persisted output change; it must never be interpreted as ESP32 execution or acknowledgement. No per-card pending indicators, rollback, or retry controls are introduced. MQTT connection readiness remains separate from the UI state update.

## Cloudflare configuration push invariant (8 December 2026)

- Runtime segment output fields (`state`, `analogValue`, and `lastNonZeroValue`) do not invalidate the durable configuration signature or trigger a full `/config` write. Dashboard pin actions retain the existing `/pins/{pin}` and `/pins/batch` persistence paths.
- Durable configuration changes are coalesced in the current microtask; the fixed 1200ms debounce and additional 800ms idle wait are removed. Initial signature baselining and browser-local cache persistence may still use idle scheduling.
- Existing Cloudflare sync coverage remains in `tests/legacy-seams.test.mjs` and `tests/safety-net.test.mjs`. The Worker uses transactional read-merge-write for pin state, no-store JSON responses, and cached CORS preflight. No new tests were added under the repository's explicit test-authoring policy.

## Local transport fallback invariant

When an established Local WebSocket closes while the page is visible, MQTT fallback must request a fresh ESP32 state snapshot even if a recent lifecycle resume already requested one. That earlier MQTT snapshot may have been intentionally ignored while Local WebSocket was authoritative; ordinary resume cooldown must not suppress the fallback repair.

## Local WebSocket generation invariant

After a socket is replaced or the controller is disposed, messages from that former socket must be ignored even if its queued `message` event is delivered late. The active socket reference is the connection-generation guard; stale messages must not mutate device state or restore local-transport presence.

## MQTT presence freshness invariant

When the browser MQTT client closes, goes offline, or starts reconnecting, cached MQTT device presence must become unknown until the broker delivers the retained ESP32 Status message again. Clear the cached MQTT-online flag and received-status marker without clearing an active Local WebSocket connection; the retained Status payload remains authoritative after reconnect.

## MQTT state queue invariants

The bounded MQTT state queue coalesces updates per pin. A newer digital OFF update must discard any older queued analog value for that pin, while a later analog update in the same frame supersedes the clear. Preserve this ordering when changing queue merge behavior; no new test suite is added by routine maintenance.

When an MQTT `state_sync` arrives, apply its full snapshot before flushing already-received, frame-queued `pin_update` telemetry. This preserves the stream order for updates delivered while the snapshot response was in flight; do not flush the queue before writing the snapshot.

## Canvas Sheet drag/resize rendering path

Canvas node drag and resize use a frame-coalesced, gesture-scoped geometry draft. Per-frame writes update only the existing node's CSS custom properties; a narrow external store keeps wire paths and active particles synchronized without rerendering the complete Canvas workspace. React receives the immutable node map once at gesture completion, with additional resize commits only when the existing compact-layout breakpoints are crossed. Group cascade positions are committed together, and the final pointer-up event is flushed before persistence. This is a presentation/render scheduling optimization only; no new UI-detail tests are added under this repository's test policy. The CodSpeed Canvas interaction suite benchmarks the per-frame draft update separately from the final immutable snapshot commit.

## Architecture seam coverage

Dashboard context subscriptions are scoped by the signal each consumer reads: `GroupFilterSelector` consumes the scalar readiness value, while `DashboardMain` and `DashboardWorkspace` consume cloud-configuration loading status. This is a render-scope optimization only; domain state, hardware commands, device protocols and persistence are unchanged, so no UI-specific test is added under the repository's test-authoring policy.

Workflow magnetic-port validation reuses a lazily created connection validator for the lifetime of one pointer gesture. Its graph indexes are invalidated when the immutable node or edge array identity changes, and the final pointer-up operation still revalidates against the latest workflow before an edge is committed. Existing domain coverage for workflow graph evaluation and connection validity remains authoritative; this rendering-path optimization adds no UI or gesture-timing tests.

`ports.ts` owns application-level device command contracts; MQTT frame encoders consume those types without making the port depend on MQTT implementation types. Existing MQTT frame and adapter-routing suites remain the regression surface for this type-only dependency-direction refactor. MQTT settings storage remains optional and must retain the documented defaults when browser storage is unavailable or throws.

## Current Test Inventory (`tests/*.test.mjs`)

| Test file | Covered core logic |
|---|---|
| `tests/domain-contracts.test.mjs` | ESP32 GPIO pin validation (`pinValidation.ts`), Persian voice command matching & macro unfolding (`VoiceCommandButton/utils.ts`), Cloudflare/ESP32 config serialization (`buildEspConfig.ts`, `mappers.ts`), `InMemoryDeviceSyncAdapter`, workflow graph & schedule evaluation (`workflowEngine.ts`), automation draft validation (`useAutomationForm.ts`). |
| `tests/safety-net.test.mjs` | MQTT binary encoders & incoming state/status parsers (`pinPublishers.ts`, `segmentPublishers.ts`, `messageParser.ts`), Cloudflare Worker URL/API client (`config.ts`, `api.ts`), `LiveDeviceSyncAdapter` routing, `useIoTStore` + `applyEspConfig` SSOT hydration, optimistic pin state retained after dispatch failure (`usePinOperations.ts`), `CircuitBreaker` / `retryWithBackoff` / timeout signals (`lib/resilience.ts`), local WS client, Archive playlist resolver. |
| `tests/legacy-seams.test.mjs` | MQTT client settings/publish/connect/state queue, including rAF cancellation on manual flush and clear (`mqtt/client.ts`, `mqtt/init.ts`), Local WS reconnect controller (`useConnectionStrategy.ts`), segment/group operations & Cloudflare init/push coordinator (`segmentOperations.ts`, `cloudflareSyncCoordinator.ts`), automation form/actions, workflow runtime timer latch & action dedup (`workflowRuntimeHelpers.ts`), `SpeechRecognition` session lifecycle (`voiceRecognitionHelpers.ts`). |
| `tests/mqtt-resilience.test.mjs` | Tab-wake & network-online MQTT resume/reconnect controller with cooldown (`createMqttResumeController`). |
| `tests/mqtt-rule-frame.test.mjs` | Input GPIO binary rule frame encoding & range validation (`buildUpdateRuleFrame`). |
| `tests/mqtt-state-sync.test.mjs` | `state_sync` snapshot and output remaining-timer normalization (`parseMqttStateMessage`). |
| `tests/swr-sync.test.mjs` | Cloudflare Stale-While-Revalidate (SWR) local cache boot, signature dedup, and offline cache recovery (`executeCloudflareInitSync`). |

## Removed UI / Temporary Tests (19 November 2026)

The following UI-focused and temporary tests were removed to keep the suite lean and meaningful:

- Deleted files: `tests/mobile-dock.test.mjs`, `tests/lazy-icons.test.mjs`, `tests/performance-tier.test.mjs`, `tests/dynamic-retry.test.mjs`, and temporary capture artifacts.
- Removed UI-only test blocks from `tests/domain-contracts.test.mjs` and `tests/legacy-seams.test.mjs` (Motion easing, Canvas 16px pixel geometry/storage, drag-tilt/magnetic snapping, ANSI icon mapping, Tailwind `cn()`, CSS `clamp()` typography, tile density, DnD drag-over indices, Trellis layout/menus, Persian date/font strings, and Audio UI mocks).

## Voice command capture and config-source notifications

- The existing `tests/legacy-seams.test.mjs` suite remains the deterministic regression surface for transcript extraction, error mapping, recognition-session generation guards, and completion callbacks. No UI-detail or temporary tests are added.
- On a real Android app, verify the native `SpeechRecognizer` path: microphone permission allow/deny/revoke, Persian `fa-IR` recognition, partial/final results, a very short press released during permission/startup, pointer cancellation, silence/no-match, and a second command immediately after the first session ends.
- On supported desktop/mobile browsers, verify the Web Speech path with the same hold, release, cancellation, permission and error scenarios. Confirm that pointer cancellation never executes a partial transcript, normal release dispatches at most one command, and errors restore the idle UI state.
- Verify the config notice in three conditions: successful Worker response, offline/failed Worker request with a valid local cache, and no valid cache. Only the first may report server retrieval; the second must identify local-cache recovery and the third must identify the empty fallback.
- Android recognition availability and Persian language support depend on the installed system speech provider; the Android API may stream audio to that provider. The Web Speech API is not supported by Android WebView or iOS Safari in the current browser support matrix, so the native Android adapter is required and unsupported web browsers must show the fallback error. Source-level checks do not replace a real-device microphone test.

## Android native diagnostics

The Android device-info bridge is generated by scripts/prepare-android.mjs. The mobile-web APK card must state the Android API 24 minimum, clarify that Android 9/10 do not need separate packages, and expose that compatibility note through the download link's accessible description. Its optional processAbi field is additive and may be absent on already-installed native binaries until the next Native release. Verify the reported process bitness and ABI on representative ARM64, ARMv7 and emulator devices; this diagnostic-only addition does not change ESP32, MQTT or persisted-state contracts. No new test was added because the repository policy reserves tests for critical domain/protocol logic.

## Current Diagnostic Status (4 December 2026)

- GitHub Actions verification on `f606002`: Biome lint, Anti-Slop RuleTester, Oxlint (0 warnings / 0 errors), TypeScript typecheck, changed-source Biome format verification, and all three Knip audits (full, production, circular dependencies) pass. Oxlint now uses `--deny-warnings` as a blocking CI gate. Biome reports 17 non-blocking warnings and 13 informational notes; see `docs/TECH-DEBT.md` for the remaining rule families.
- `bun run test` reports **139 tests across 34 suites: 129 passing, 10 diagnostic failures**. The failing assertions are:
  1. `tests/domain-contracts.test.mjs`: config round-trip expects animation value `chase`, while the current mapper returns `fade`.
  2. `tests/legacy-seams.test.mjs`: MQTT settings assertion omits the current `username` and `password` fields.
  3. `tests/legacy-seams.test.mjs`: MQTT lifecycle mock omits `setHasReceivedMqttStatus` from its store snapshot.
  4. `tests/legacy-seams.test.mjs`: discovery assertion expects mDNS before the SoftAP IP; current candidate ordering puts the SoftAP IP first.
  5. `tests/legacy-seams.test.mjs`: handshake assertion expects mDNS to win, while the current controller connects to the SoftAP IP first.
  6. `tests/safety-net.test.mjs`: binary rule-frame test passes legacy input GPIO `in_1`, while the current encoder validates a numeric GPIO.
  7. `tests/safety-net.test.mjs`: legacy binary `0x06` parser assertion expects a state update; the current parser intentionally ignores that delayed-ack format.
  8. `tests/safety-net.test.mjs`: store hydration assertion expects a previous value to be cleared, while the current hydration path preserves it.
  9. `tests/safety-net.test.mjs`: overlapping Cloudflare persistence assertion expects a second title to be written; the observed result retains the default title.
  10. `tests/swr-sync.test.mjs`: SWR assertion expects one apply/epoch bump; the current coordinator performs two.
- These failures are in untouched config, store, MQTT protocol, discovery and SWR expectations; they were not changed to force green tests. Reconcile them against current firmware/Worker contracts in a separate domain-reviewed task.

Never claim the entire `bun run test` suite is green while these diagnostic failures remain unresolved.


### Spatial / Trellis selector verification (4 December 2026)

- Spatial grouping and selected-group filtering now share one derived group index per immutable `segments` reference; the workspace consumes that index directly.
- Trellis segment detail views now use the shared cached ID selector. No tests were added because this is presentation-only selection logic and the repository policy reserves new tests for critical domain/protocol behavior.
- Validate with the existing lint, Oxlint, typecheck, Knip, production build, and OTA workflow gates. Browser interaction profiling remains unmeasured until a DevTools trace is captured on representative hardware.


### Canvas rendering verification (4 December 2026)

- Group-filtered Canvas segments and group-card contents now share the controller's group index. The index is rebuilt only when the canonical segment array reference changes.
- Wire geometry continues to use the endpoint-reference WeakMap cache; lookup now occurs in the existing connection pass without a second per-render Map.
- Validate with existing lint, format, typecheck, Knip, static build and OTA release gates. Manual drag, resize, wire-activity and mobile-device checks remain owner-led; no browser trace or frame-rate measurement was available for this change.

### Canvas text sharpness verification (6 December 2026)

- Check the Home Canvas in Chrome and Edge with animations enabled at 50%, 75%, 90%, 100%, 125%, and 150% zoom. Segment titles, labels, borders and controls should remain equally crisp before hover, while hovered/selected nodes retain their existing elevation and interaction feedback.
- Verify pan, wheel/pinch zoom, zoom buttons, fit/reset, drag, resize, group cascade drag, wire endpoints and viewport inertia. Confirm the existing motion choreography and drag tilt remain intact.
- Source changes do not establish measured FPS or GPU-memory improvements. Capture matched DevTools Performance/Layers traces on the same device before making performance claims; no UI-detail tests are added under repository policy.


### Canvas cascade-drag verification (4 December 2026)

- Cascade child collection now reads the same group index used by Canvas group cards and selected-group filtering; the drag delta, snapping, ordering and persistence paths are unchanged.
- Existing lint, format, typecheck, regression, static build and OTA release gates remain the verification path. No UI tests or temporary tests were added; hands-on graph dragging and device verification remain owner-led.


## Native release signing verification (4 December 2026)

- The Android release workflow verifies the persistent JKS fingerprint before building, then independently extracts and compares the APK signer SHA-256 and AAB signing-certificate SHA-256 against the pinned fingerprint. APK parsing accepts both the legacy `Signer #1 certificate SHA-256 digest:` and Build Tools' `V2 Signer: certificate SHA-256 digest:` output forms.
- A successful Gradle build is not a successful release: APK/AAB signature, ZIP alignment, R8 mapping, provenance attestations and published asset digests must all pass before publication.

- **Free Canvas compact view:** this is presentation-only. The preference is stored in the existing Canvas settings object and old settings default to the expanded view. Compact digital outputs reuse the existing Toggle command path; compact PWM outputs reuse the existing throttled slider dispatch and commit path. Compact input views only change rendering. Do not add UI-detail tests; report browser interaction verification separately.


## Native updater bundle deferral (5 December 2026)

`CapacitorUpdaterBootstrap` keeps the updater package behind the native-platform check. Validate this change through the existing `bun run lint`, `bun run typecheck`, regression suite, static build, and Bundle Analysis workflow. Browser Lighthouse and physical Capacitor startup/OTA readiness timing must be measured separately; no runtime score or native readiness improvement is inferred from source inspection alone. No hardware/protocol tests or UI-detail tests were added.

The mobile Service Worker now reuses the browser HTTP cache for content-hashed Next.js chunks during install; mutable public fonts and shell metadata retain forced revalidation. Verify first-install network requests, worker activation/update, offline shell fallback and OTA/browser cache separation in a real mobile browser. No hardware, MQTT, Worker or UI-detail tests were added.

## Input conditions editor UI verification

- On desktop, confirm each registered digital/analog input has a readable identity, input-type label and GPIO metadata. Digital active/inactive condition groups should use two columns only when the card has enough width; verify the one-column fallback in a narrow drawer.
- On a phone-width viewport (320 CSS px and above), verify the live analog reading, ADC/voltage diagnostics, refresh action, range fields, speed presets, add/remove actions and reorder controls remain visible, scrollable and tappable without horizontal page overflow.
- With keyboard only, tab through every input, select and action. Confirm visible focus, useful accessible names, correct DOM order, and that min/max inversion is announced through the associated inline instruction.
- Toggle a range off and confirm its fields remain legible and editable. Verify active state is conveyed by text as well as color.
- Verify LTR numeric editing for GPIO, ADC ranges, hysteresis, delays and effect timings at 100% and 200% zoom. Toggle the dashboard animation preference and verify all existing entrance, exit, toggle and feedback motion remains governed by that setting.
- Keep these presentation checks manual under the repository policy: do not add UI-detail tests or change digital/analog validation, action ordering, persistence, MQTT frames or ESP32 behavior.

## Analog input range action batches

- Run `bun run test` (the `tests/mqtt-rule-frame.test.mjs` suite) to verify V3 frame encoding, action counts, digital/PWM values and independent enter/exit lists.
- In the UI, create one range with at least two entry actions and two exit actions. Mix a digital output with a PWM output, reorder and remove actions, save, reload, and confirm the lists and PWM values persist.
- Verify each edge independently: entering the range runs only entry actions; leaving it runs only exit actions. Repeat with immediate, delayed and duration actions.
- Confirm legacy ranges with `triggerMode` and single-action fields still load and normalize without losing their original edge or target.
- Firmware verification must include MQTT and WebSocket V3 parsing, NVS v8 round-trip, legacy NVS migration, and both ESP32 build environments.


Cloudflare analog-range normalization must retain both ordered edge-specific action arrays and continue accepting legacy single-action fields. MQTT opcode 0x14 remains the active V3 frame path; legacy encoders and normalization must not narrow accepted historical values. Existing domain/protocol checks are the validation surface; no UI-detail tests are added.


### Group-filter identity and icon export cleanup (5 December 2026)

- The group filter uses the group name for React child identity while retaining its existing controlled tab values and index-based selection mapping. This is a presentation reconciliation fix; no hardware, MQTT, persistence or backend behavior changes.
- The unused `ChevronRight` shell export and its now-orphaned `ArrowRight01` component file were removed after Knip identified them as unreferenced. Five Oxlint spacing violations were corrected without changing the analog-range editor or MQTT frame logic. Keep the existing lint, typecheck, Knip and production-build gates; no UI-detail tests are added.


### Shared Select Morph verification (5 December 2026)

- The shared `components/ui/select.tsx` keeps Base UI as the selection and accessibility primitive; only the presentation surface changes to a shared-layout Morph transition.
- Verify representative `xs`, `sm`, and `md` selects, long and grouped option lists, disabled options, empty-value options, controlled and uncontrolled forms, RTL placement, touch and fine-pointer positioning, keyboard open/navigation/escape/selection, focus return, and error descriptions.
- Toggle the dashboard's `animationsEnabled` preference both ways: the morph must run only when enabled, while selection and focus behavior remain identical. Also verify operating-system reduced motion.
- No new UI-detail tests are added under the repository testing policy. Run Biome lint/format, TypeScript typecheck, the existing regression suite, Knip CI audits, and the single final production build; report any pre-existing diagnostic test failures separately.


## Presentation-only motion verification

- Mobile Dock shell, tab, and label motion changes remain outside automated UI-detail tests under this repository's testing policy. Verify open/close, tab switching, panel drag dismissal, narrow-screen clamping, RTL, and the dashboard animation toggle in a real browser/device. Report performance measurements only from matched browser/device traces; source-level changes alone do not establish an FPS improvement.

- Verify Mobile Dock label sizing after route/panel changes, optional macros appearing/disappearing, viewport resizing, and font loading. Unchanged labels should retain their measurements; label or item changes must still be measured correctly.


### Spatial shader preparation

- The Spatial renderer now prepares scene shaders asynchronously before its first draw and repeats preparation after WebGL context restoration. The software-WebGL path remains immediate and retains its existing paced draw behavior.
- In a browser/device session, verify initial Spatial entry, context loss/restoration, switching away while shader preparation is pending, and software-renderer fallback. Check that the view renders after preparation and that no frame is scheduled after disposal.
- These are presentation/runtime checks; no UI-detail tests are added under the repository policy. Browser traces and device FPS remain unmeasured until captured on representative hardware.


### Decorative animation layer allocation

- Verify Canvas perimeter sparks with multiple active output segments and Workflow signal particles with multiple active edges. Their existing rotation/travel, timing, wire geometry, and visual appearance must remain intact after removing permanent layer-promotion hints.
- Verify the dashboard animation preference still disables these effects and that Workflow particles still pause/resume with page visibility. Confirm normal pin toggles, batch group power actions, selection, and workflow editing are unchanged.
- Use the browser Layers panel and Performance trace on the same physical device before/after if measuring GPU layer count, memory, or frame pacing. Source changes alone do not establish an FPS improvement; no UI-detail tests are added under the repository policy.


## CodSpeed interaction benchmarks (5 December 2026)

Run the deterministic benchmark suite with `bun run bench`. GitHub Actions also records CodSpeed Simulation measurements on pushes to `main`.

| Benchmark file | Scenarios |
|---|---|
| `benchmarks/pin-interactions.bench.mjs` | Production optimistic single-pin update with a stub gateway; eight-output batch dispatch with idempotent state; eight-pin optimistic store merge |
| `benchmarks/canvas-interactions.bench.mjs` | 23-segment graph viewport fit; group cascade-drag frame; 23 Bezier wires; pan grid transform; magnetic target search in a 96-node graph; 128-node drag-tilt and motion-state resolution |
| Existing benchmark files | MQTT parsing/encoding, workflow graph compile/evaluation/connection validation, Cloudflare config mapping, firmware snapshot serialization, and macro execution |

The single-pin benchmark calls the production `executeSinglePinUpdate` path but injects a successful in-memory gateway, so it measures optimistic state handling without network or device I/O. The batch dispatch benchmark uses already-matching pin states to avoid loading the audio subsystem; the separate store benchmark measures a real eight-pin state merge.

**Measurement boundary:** CodSpeed Simulation measures JavaScript CPU work. It does not measure React commit/render cost, browser event dispatch, CSS/WAAPI execution, SVG paint, compositor scheduling, GPU memory, or device FPS. Canvas drag and motion cases are deterministic CPU-side workloads, not browser interaction or frame-rate tests.

For browser/device results, capture Chrome DevTools Performance and Layers traces on the same physical device, browser/WebView version, viewport, display refresh rate, and dashboard state before and after a change. Include: single relay toggle; batch group toggle with 8+ outputs; graph Canvas cascade drag; and multiple active Canvas/Workflow decorative animations. Record interaction-to-next-paint latency, dropped frames, long tasks, layer count, and GPU memory where available. Never report a source-level or CodSpeed result as a measured FPS improvement.


## CI follow-up (5 December 2026)

- The strict Oxlint failures and the Knip unused-export finding from commit `d1b20b4` were corrected in `c00ee242` and `1a2a9fad`. The subsequent Knip full, production, and cycle audits passed; Oxlint, TypeScript, and changed-source Biome format gates also passed.
- The remaining regression failure was a stale timer-count assertion in the existing Local WebSocket controller test. The controller correctly registers a handshake timeout, refreshes the keepalive timeout after incoming traffic, and schedules reconnect after close; the injected test scheduler records registrations even after their timers are cleared. The test now accounts for those registrations without changing transport behavior or ESP32/MQTT contracts.
- CI reported 167/168 tests passing before this correction. Re-run the full regression suite and OTA/static build gates after the test-only update; do not claim the suite or release is green until those runs complete.


## LM35 gauge verification

- Confirm that only LM35 inputs configured with `displayMode: "gauge"` render the gauge-ui dial; other analog-input models and LM35 text mode retain their existing displays.
- Feed values below -20 °C, at -20 °C, at 10 °C, at 26 °C, at 40 °C and above 40 °C. Confirm the dial clamps visually to its configured domain, zone color changes at the requested cutoffs, and the numeric reading remains the live LM35 value.
- Update the live reading repeatedly with dashboard animations enabled and disabled; confirm the gauge transition remains smooth and that refresh and alert controls behave as before.
- Run the repository's existing lint, format, typecheck, regression, Knip and production-build gates. Do not add UI-detail tests under the project testing policy.


## Add Component wizard navigation verification

- From the hardware step, continue to the name/group step with the GPIO pin empty, invalid, already occupied, or with an output category still unselected. Navigation must succeed without discarding the entered form values.
- From the final step, submit with each invalid hardware condition. The wizard must return to the hardware step, retain the name/group inputs and hardware settings, and expose the existing field-specific validation message/focus.
- Repeat with a valid local GPIO and with a valid auxiliary-board pin. The final step must remain reachable, and a valid submission must preserve the existing segment creation behavior.
- Verify the step transition at desktop and mobile widths, including 200% zoom. Keep existing animations and reduced-motion behavior intact. These are manual interaction checks; do not add UI-detail tests.


## Capacitor platform runtime boundary

- Browser and installed-PWA runs without an injected Capacitor bridge must resolve to `web` and must not load Android/iOS plugin code.
- Android WebView must resolve to `android`; Android permission, device-info, local-network, and Vosk plugin calls must remain gated by the Android adapter. iOS must resolve to `ios` and use only the iOS speech plugin adapter.
- A legacy bridge exposing `isNative` without `isNativePlatform()` must retain native detection; a throwing or missing bridge must fail closed to the web state.
- Confirm the IoT Local WebSocket controller still honors its injected `isNativeRuntime` override, and the OTA bootstrap still sends one readiness acknowledgement only in a native runtime.
- These checks are platform integration checks, not UI-detail tests. Existing CI typecheck/lint/build gates are the automated verification; physical Android/iOS behavior must be reported separately when no device run is available.

## CI remediation (8 December 2026)

- The 8 December CI failures were traced to strict Oxlint spacing/type-safety rules, two non-semantic `role="group"` wrappers rejected by Biome, two unused exports reported by Knip, and a private cross-feature download-card import.
- Sensor analytics now parses local-storage JSON at its I/O boundary, narrows event data without unsafe assertions, uses semantic fieldsets, and keeps the history-retention constant module-private. Dashboard consumers load analytics through the IoT feature's public entry point. The obsolete magnetic-port finder was removed after confirming it had no consumers; the gesture-scoped indexed finder remains.
- OTA draft finalization now queries the exact Dashboard release tag and retries transient GitHub API errors for lookup, tag verification, and publication instead of consuming a partial paginated response. No ESP32, GPIO, MQTT, WebSocket, or Cloudflare protocol behavior changed.

### Mobile Dock analytics view typing

- Analytics remains a full workspace view but is intentionally not a Mobile Dock tab. When resolving dock actions, normalize the non-dock `analytics` view to `home`, matching the existing profile fallback; this keeps tab-action typing exhaustive without adding an unintended dock item.

- Sensor Analytics components are exported through the IoT feature's public `features/iot/index.ts` entry point and dynamically loaded by client dashboard components; keep cross-feature imports on that public boundary.
