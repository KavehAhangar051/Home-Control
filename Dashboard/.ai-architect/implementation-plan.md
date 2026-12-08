# Architecture-Driven Implementation Plan

## Accepted decisions

- **ADR-001:** Modular Monolith with selectively applied Hexagonal Architecture.
- **Architecture contract:** `.ai-architect/architecture-contract.yaml`, revision 6.
- This plan guides future implementation. Recording the architecture does not authorize an application-code rewrite.

## Milestones

### M1 — Preserve and clarify feature ownership

**Outcome:** New behavior remains inside the feature that owns it, with clear application composition and shared UI boundaries.

**Scope:** `app/`, `features/*/`, `components/`, and feature entry points.

**Constraints:** Do not move unrelated UI or perform a broad folder migration. Cross-feature access must use an intentional public entry point.

**Verification:** Review changed imports and ownership against the architecture contract. Local CI verification is informative, not a prerequisite for committing.

**Implementation update (8 December 2026):** Added `features/iot/index.ts` and `features/dashboard/index.ts` as deliberate cross-feature entry points. Updated the analog-range editor, backup/restore settings, macro settings, and Dashboard composition consumers to use feature-owned public APIs. The repository-owned AST-based Oxlint rule `anti-slop/no-cross-feature-private-imports` checks static imports, re-exports, and dynamic imports; new cross-feature private imports are rejected. The original exact-location baseline of 185 imports across 66 files was fully retired: the 30 remaining lazy imports were migrated to explicit public facades in `features/iot/public/`, `features/settings/public/`, and `features/lighting/public/`, and the baseline file was removed. Dynamic imports remain dynamic so independent lazy chunks and on-demand loading are preserved. `useDashboardState` is exported through the IoT API, and DashboardContext consumes that public API. Existing broad dashboard hooks remain compatible; new consumers should use narrow subscriptions. Added `useOptionalDashboardActions()` and migrated three optional-provider IoT widgets from the combined context to the action-only subscription.

### M2 — Keep IoT integrations behind explicit boundaries

**Outcome:** Device operations remain independent of transport selection, and transport-specific behavior stays in adapters.

**Scope:** `features/iot/services/ports.ts`, `deviceGatewayAdapter.ts`, MQTT and local WebSocket services, Cloudflare services, and `storeBridge.ts`.

**Constraints:** Preserve the existing ESP32 protocol and Worker contract. Keep React/Zustand hooks out of transport services. Do not add a generic transport framework.

**Verification:** Confirm that callers use the synchronization contract where appropriate; review MQTT, local WebSocket, and Worker failure paths independently. Distinguish transport dispatch, Worker acknowledgement, and observed hardware state.

**Implementation update (8 December 2026):** The existing `IDeviceSyncPort` and `LiveDeviceSyncAdapter` remain the only device-command boundary; no parallel transport abstraction was added. A normal sync result means the Local WebSocket send or MQTT.js publish call was accepted locally, not that MQTT PUBACK or physical actuation was confirmed. `preventMqtt` is persistence-only and now returns false when no Worker persistence target exists, preventing a false “saved” result when Cloudflare is disabled or the segment is push-mode. Worker persistence remains independent of command dispatch; opted-in UI callers now receive a separate error toast when single-pin, analog, or batch persistence fails. Batch Worker writes fan out to per-pin Durable Objects and are not a single cross-object transaction, so the failure message explicitly allows for partial persistence. Firmware `command_ack` is distinct from `pin_update`; Dashboard continues to ignore command acknowledgements for state mutation and uses live telemetry/state sync for observed state. No ESP32 payload, MQTT topic, or Worker request/response contract changed.

### M3 — Preserve state and persistence ownership

**Outcome:** Each category of data has one explicit owner and persistence path.

**Scope:** IoT runtime state, Cloudflare-backed shared configuration, browser-local preferences, and Capacitor Android model metadata.

**Constraints:** Do not collapse personal preferences into shared settings. Do not treat cached or optimistic UI state as the hardware source of truth.

**Verification:** Trace read/write paths for each data category and confirm that UI success messages describe only the acknowledged operation.

**Implementation update (8 December 2026):** Traced each read/write path against current source. `useIoTStore` is an in-memory runtime store, not a persisted Zustand store. `createConfigSlice.applyEspConfig` hydrates shared segments/configuration from the Worker and seeds pin state only when the live ESP32 state has not yet populated that pin; existing live state is preserved. `usePreferencesStore` owns browser-local appearance, layout, haptics, profile, and workspace preferences through its own versioned localStorage key. Workflow graph state has a separate browser-local `workflowStorage` key. The Worker URL is a browser-local connection setting, while shared configuration remains Worker-owned. Android Vosk archives and model metadata are written under app-private `getFilesDir()/speech-models`; the active model ID is held in app-private SharedPreferences. Physical device state remains owned by ESP32 firmware. No second source of truth or data migration was introduced.

### M4 — Keep platform-specific code at platform boundaries

**Outcome:** Browser and Capacitor capabilities remain usable without leaking Android-only implementation details into shared feature logic.

**Scope:** `lib/capacitor/`, Android plugin integration, browser API wrappers, and feature-facing platform interfaces.

**Constraints:** Keep Native dependencies out of web-only code paths and preserve the existing static-export behavior.

**Verification:** Inspect web and Native dependency boundaries; for shipped runtime changes, use the relevant repository checks and release policy.

**Implementation update (8 December 2026):** The runtime detector is centralized in `lib/capacitor/runtime.ts`, including a normalized platform type and the legacy `isNative` fallback. Shared IoT connection logic, Android/iOS plugin adapters, and the OTA feature adapter delegate platform detection to this module. The OTA bootstrap's guarded dynamic import and the Android local-network adapter remain in place. GitHub Actions and physical-device verification are tracked separately from this source change.

**Boundary review (8 December 2026):** Confirmed that `lib/capacitor/runtime.ts` reads the Capacitor bridge without importing `@capacitor/core` and normalizes Browser/Android/iOS detection. Native plugin registration and permission/model operations remain behind `lib/capacitor/android-permissions.ts`, which guards Android-only calls; `SpeechModelManager` returns no UI outside Android. The Android plugin implementation is generated by `scripts/prepare-android.mjs` during Capacitor preparation rather than imported into shared browser feature logic. `next.config.ts` selects static export for GitHub Pages and Capacitor, preserving the no-Next-server runtime constraint. Source boundaries are confirmed; Android/iOS device behavior and final packaged artifacts were not exercised in this session.


### M5 — Apply architecture incrementally

**Outcome:** Future changes improve boundaries only when a concrete use case demonstrates value.

**Scope:** New modules, cross-feature interactions, and integrations identified during normal product work.

**Constraints:** No microservice split, event bus, universal repository layer, or blanket ports-and-adapters conversion without a new decision.

**Verification:** For each proposed abstraction, identify its owner, consumer, failure/volatility boundary, and observable benefit before introducing it.

## Cross-cutting constraints

- Preserve ESP32, MQTT, Cloudflare Worker, Capacitor, and release contracts unless a separate decision authorizes a change.
- Treat MQTT QoS 1 deliveries as potentially duplicated.
- Keep secrets out of client bundles and committed documentation.
- Preserve offline and local-device operation paths supported by the current product.
- Maintain RTL, accessibility, and existing UI behavior when future implementation tasks touch presentation.
- Documentation-only changes do not change product versions; Dashboard and Native versions remain independently managed.
- `bun run verify:ci` and Build commands are optional local verification, never mandatory commit prerequisites.

## Explicit non-goals

- Decomposing the dashboard into microservices.
- Rewriting all features into strict domain/application/infrastructure layers.
- Introducing ports or interfaces for every internal function.
- Moving shared durable configuration into browser storage or personal preferences into the Worker database.
- Changing ESP32 firmware protocols or Cloudflare API contracts as part of architecture documentation.
- Migrating the dashboard to a server-dependent Next.js deployment.

## Unresolved questions

- **Q-001:** Define a separately versioned cross-feature contract only when a concrete feature-to-feature integration requires it. This does not block current implementation.


**Verification result (8 December 2026):** The former 30 dynamic-import exceptions have been migrated to explicit public facades and the exact-location baseline has been removed. The latest recorded workflow run for the architecture follow-up was not polled to completion. The M2 change was reviewed against current Dashboard, Firmware, and Worker source; local lint, typecheck, regression, and Build commands were unavailable in this remote-only session.


**App Router boundary follow-up (8 December 2026):** A current-main audit found that `app/page.tsx` and `app/layout.tsx` imported Dashboard and Settings implementation files directly. Both now consume explicit feature-owned public facades. The existing Oxlint rule also checks App Router imports, so new route/layout imports cannot bypass a feature's public entry point. This is a bounded composition-root correction; it does not change runtime behavior or external contracts. Feature-aware imports still present in `components/MasterHeader/` are a separate app-chrome ownership task and are not represented as resolved here.
