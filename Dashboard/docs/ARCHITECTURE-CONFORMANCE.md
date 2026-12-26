# Architecture Conformance Review

**Date:** 8 December 2026  
**Repository:** `KavehAhangar051/Home-Control-Dashboard`  
**Reviewed branch:** `main`  
**Reviewed baseline commit:** `76280916aafdcadb967070dfe002e321602da246`  
**Decision:** [ADR-001](../.ai-architect/decisions/ADR-001-modular-monolith.md)  
**Contract:** [architecture-contract.yaml](../.ai-architect/architecture-contract.yaml), revision 6

## Executive result

**The targeted follow-up review found and corrected cross-feature private imports in three Settings consumers.** The codebase continues to use feature ownership, a device-synchronization port, transport adapters, and a narrow bridge between IoT services and React/Zustand state. This remains a bounded review, not a repository-wide conformance certification.

One low-severity possible drift remains: the broad `useDashboard()` compatibility hook exposes combined dashboard state and actions even though narrower `useDashboardActions()` and `useDashboardStatus()` hooks exist. The narrower hooks and their subscription intent are already implemented and documented. New call sites should prefer the narrow hooks; this review does not justify deleting the compatibility hook.

The follow-up implementation added explicit IoT and Dashboard feature entry points and migrated the three identified Settings consumers. A broad rewrite would not be justified by the evidence collected.

## Review scope and method

The review compared ADR-001 and contract revision 1 against representative current-main source and architecture documentation.

Inspected:

- `AGENTS.md`, `VERSIONING.md`, `docs/architecture/INDEX.md`, and the relevant sections of `ARCHITECTURE.md`.
- `next.config.ts` — static export selection for GitHub Pages and Capacitor.
- `features/iot/services/ports.ts` — `IDeviceSyncPort` and its operation contracts.
- `features/iot/services/deviceGatewayAdapter.ts` — `LiveDeviceSyncAdapter`, injected transport dependencies, Local WebSocket/MQTT dispatch, and Cloudflare persistence coordination.
- `features/iot/services/storeBridge.ts` — `registerIoTStoreBridge` and `getIoTStoreSnapshot`.
- `features/dashboard/context/DashboardContext.tsx` and `features/iot/hooks/useDashboardState.ts` — composition and dashboard state/action/status access.
- `features/iot/services/configBackupService.ts` and `features/settings/components/stability-section/BackupRestoreSection.tsx` — backup/restore orchestration and its UI caller.
- `features/iot/components/workflows/workflowStorage.ts` — browser-local workflow persistence.
- `docs/ANDROID-VOSK-SPEECH-MODELS.md` — Android model ownership and Native integration constraints.
- `docs/APK-SIZE-BUDGET.md` — APK payload accounting (`node scripts/analyze-apk-size.mjs`) and the native web-asset pre-flight (`node scripts/verify-native-web-assets.mjs`).

Graphify was used to discover candidate dependencies and linked tests. Its index represented commit `159d11f768e8f6817da6aa5489dfeb1fc22ddb5f`, which predates the reviewed commit. It was therefore used only as a discovery aid; relevant findings were checked against current-main source files.

## Claim ledger

| Classification | Observation | Evidence and consequence |
|---|---|---|
| Confirmed fact | The repository is a feature-oriented static frontend, not an internally distributed service fleet. | `features/`, `app/`, and `next.config.ts` show feature ownership and static export selection. Keep the modular monolith. |
| Confirmed fact | Device synchronization has an explicit caller-facing port. | `ports.ts` defines `IDeviceSyncPort`; `deviceGatewayAdapter.ts` provides the live implementation and injected dependencies. |
| Confirmed fact | IoT transport services have a store bridge rather than requiring direct React hook imports. | `storeBridge.ts` exposes a registered snapshot provider with a no-op fallback for isolated contexts. |
| Confirmed fact | The dashboard has narrower state and action subscriptions. | `DashboardContext.tsx` exposes `useDashboardActions()` and `useDashboardStatus()`; the existing architecture notes record their subscription purpose. |
| Confirmed fact | Backup/restore spans several dashboard-owned data stores and storage formats. | `configBackupService.ts` owns bundle creation, parsing, and restoration; `BackupRestoreSection.tsx` is the UI entry point. |
| Static indication | The combined dashboard context remains a broad compatibility interface. | `useDashboard()` returns the combined context value while narrow hooks are also available. Prefer the narrow hooks for new call sites. |
| Assumption | The existing feature structure and static deployment model remain the intended product shape. | Consistent with ADR-001 and current repository configuration; revisit only if separate deployment or ownership becomes a real requirement. |
| Unverified possibility | Every cross-feature import in the complete repository conforms to the contract. | No current local checkout or deterministic full dependency-policy scan was available for this review. Do not treat this as verified. |

## Findings

### F-001 — No confirmed violation in the inspected device-sync seam

**Classification:** Acceptable conformance  
**Severity:** Info  
**Confidence:** High for the inspected files

`IDeviceSyncPort` is the small interface presented to synchronization callers. `LiveDeviceSyncAdapter` contains the concrete transport and persistence orchestration. Its injected dependencies make the integration paths substitutable without leaking MQTT or Local WebSocket choices into callers. `storeBridge.ts` keeps service code away from direct React/Zustand hook imports.

This is the selective use of Hexagonal Architecture described by ADR-001. No additional generic transport framework or parallel device-sync abstraction is justified.

### F-002 — Dashboard backup/restore is broad but remains a cohesive deep module

**Classification:** Acceptable deviation  
**Severity:** Info  
**Confidence:** Moderate to high for the inspected files

`configBackupService.ts` coordinates a single user-visible use case: exporting and restoring a complete dashboard backup. It owns versioned payload parsing, validation, snapshot construction, and restoration across ESP configuration, personal preferences, workflow state, and workspace layouts. Its public operations are substantially narrower than its internal implementation, and the settings UI delegates the work to it.

The module's wide set of internal dependencies is therefore not, by itself, evidence of a shallow module or a contract violation. Do not split it merely to reduce file size. Revisit only if a workspace format changes independently often enough that its validation and restore rules become difficult to change locally.

### F-003 — Prefer narrow dashboard context subscriptions for new call sites

**Classification:** Possible drift  
**Severity:** Low  
**Confidence:** Moderate

`DashboardContext.tsx` preserves a combined `useDashboard()` compatibility interface while also exposing `useDashboardActions()` and `useDashboardStatus()`. The latter hooks let consumers subscribe only to the action or readiness surface they need; the existing architecture documentation records that purpose.

The broad hook is not a confirmed violation: it may be needed by existing consumers, and the review did not establish that its removal is safe. For new code, choose the narrowest hook. Only consider removing or splitting the compatibility surface after a current-main caller inventory proves it unused or identifies a concrete subscription problem.

### F-004 — Static-export deployment remains an architectural constraint

**Classification:** Confirmed fact / required practice  
**Severity:** Medium if violated  
**Confidence:** High for the inspected configuration

`next.config.ts` selects `output: "export"` for GitHub Pages and Capacitor builds. Those delivery modes must not rely on request-time Next.js server features or server-only persistence. The official Next.js static export guide documents the supported deployment model and features that require a server: [Next.js Static Exports](https://nextjs.org/docs/app/guides/static-exports).

## Data ownership observations

The inspected code and project documentation retain distinct owners:

- **Live IoT state:** client-side IoT store, updated by device events and local optimistic actions.
- **Shared durable configuration:** Cloudflare Worker persistence boundary; a positive Worker acknowledgement proves persistence, not physical actuation.
- **Personal browser preferences:** `usePreferencesStore` and browser-local storage; these are not shared Worker state by default.
- **Workflow/workspace presentation data:** dedicated local-storage modules such as `workflowStorage.ts`, Canvas, Trellis, and Spatial storage.
- **Android Vosk models:** app-private Native storage through Capacitor; archives are user-imported and are not part of the static web bundle.

A successful command dispatch, a persistence acknowledgement, and an observed physical device state must continue to be treated as separate outcomes.

## Prioritized next actions

1. **Keep the accepted architecture and contract as the source of truth.** No confirmed issue requires a new ADR or architectural rewrite.
2. **Use narrow context hooks in new code.** Preserve `useDashboard()` for compatibility until current usage is known.
3. **Keep the backup/restore module cohesive.** Split only when a concrete change demonstrates that workspace-specific rules cannot remain local inside its existing implementation.
4. **Consider an automated cross-feature import rule only after a deterministic dependency map is available.** Do not add a new dependency or a generic enforcement framework solely to create a green architecture badge.
5. **Review external systems separately.** Firmware, Cloudflare Worker behavior, and Native runtime code were outside this Dashboard-only review.

## Limitations

- This was a bounded source and architecture-document review through GitHub, not a local working-tree session.
- The full repository-wide dependency graph was not deterministically checked. Dynamic imports, generated sources, reflection, and omitted files may change effective dependencies.
- The Graphify index was stale relative to the reviewed commit and was used only to discover candidate files. The cited source paths were read directly from current `main`.
- No lint, typecheck, regression suite, production build, Android build, live MQTT/Worker session, browser session, or physical-device test was run.
- Firmware and Cloudflare Worker source were reviewed read-only for the M2 command and persistence contracts. Android plugin generation and platform wrappers were inspected for M4; physical-device behavior remains unverified.

Accordingly, this report is **not a certification** of the whole system. It records the current evidence and the limits of the review.

## References

- [ADR-001](../.ai-architect/decisions/ADR-001-modular-monolith.md)
- [Architecture contract](../.ai-architect/architecture-contract.yaml)
- [Project context](../.ai-architect/project-context.md)
- [Implementation plan](../.ai-architect/implementation-plan.md)
- [Next.js Static Exports](https://nextjs.org/docs/app/guides/static-exports)
- [AWS Prescriptive Guidance: ADR process](https://docs.aws.amazon.com/prescriptive-guidance/latest/architectural-decision-records/adr-process.html)


## Follow-up implementation (8 December 2026)

### F-005 — Settings consumers now use explicit feature entry points

**Classification:** Corrected  
**Severity:** Medium before correction  
**Confidence:** High for the three migrated call sites

The following cross-feature imports were moved behind intentional public APIs:

- `features/settings/components/conditions-section/AnalogRangeRuleEditor.tsx` now imports its IoT types, store hook, device gateway, and analog-domain helpers from `features/iot/index.ts`.
- `features/settings/components/stability-section/BackupRestoreSection.tsx` now imports the IoT store and backup/restore use cases from `features/iot/index.ts`.
- `features/settings/components/macros-section/MacrosSection.tsx` now imports macro domain capabilities from `features/iot/index.ts` and the macro glyph from `features/dashboard/index.ts`.

The new entry points expose selected capabilities while keeping implementation paths out of consumer imports. The architecture contract was advanced to revision 2 to name these public APIs and distinguish allowed public dependencies from prohibited private implementation imports.

### Remaining boundary work

- The initial exact-location baseline of 185 private imports across 66 files has been retired. Its 30 remaining dynamic imports were migrated to explicit feature-owned public facades; the baseline source file is removed.
- The AST-based `anti-slop/no-cross-feature-private-imports` rule remains enabled and rejects new static imports, re-exports, and dynamic imports that cross into private feature paths.
- `useDashboard()` remains a compatibility API. New consumers should prefer `useDashboardActions()`, `useDashboardReadiness()`, or `useDashboardStatus()` as appropriate; removing the broad hook is not part of this change.
- Full local lint, typecheck, regression, format, Knip, and Build commands were not run in this remote-only session. Their absence does not block the requested commits under the updated repository policy.


## Architecture boundary enforcement follow-up (8 December 2026)

### Automated cross-feature import policy

Added the repository-owned Oxlint rule `anti-slop/no-cross-feature-private-imports` and enabled it as an error in `.oxlintrc.json`. The rule checks ES module imports, re-exports, and dynamic imports originating inside a feature. Same-feature imports remain unrestricted; cross-feature references must resolve to the target feature root entry point or its `index` module.

The rule is registered in the existing Anti-Slop plugin and its focused RuleTester cases are included in `bun run test:anti-slop`. The existing `bun run lint:ox` command therefore applies the policy to the repository's `app/`, `components/`, `features/`, and `lib/` source roots.

### Dashboard-to-IoT public API correction

The dashboard provider previously imported `useDashboardState` from a private path. The hook is intentionally re-exported from `features/iot/index.ts`, and `DashboardContext.tsx` consumes `@/features/iot`. The state machine now lives in `features/iot/hooks/useDashboardState.ts` under its public name; the previous `useAchaemenidState` module name and its one-line re-export shim were removed, so there is exactly one definition and one import path.

### State and context decision

The context separates action, readiness, and cloud-status subscriptions from the combined compatibility context. The combined `useDashboard()` and `useOptionalDashboard()` APIs remain for consumers that genuinely need combined state/actions. Added `useOptionalDashboardActions()` for optional-provider action-only consumers; `AnalogInputBody`, `AnalogOutputBody`, and `SegmentSettingsMenu` now use it to avoid subscribing to unrelated dashboard state. New code should prefer the narrow hooks where applicable.

### Verification limits

The full local checkout is unavailable in this session, so verification was performed by GitHub Actions. On commit `c51fbc17415d6c4353983c55f30c0f7d8181441a`, `Oxlint compatibility verification` run `48016598038` passed all steps: Biome lint, Anti-Slop RuleTester, Oxlint lint gate, TypeScript typecheck, Biome format verification, and domain/protocol regression tests. `Knip audit` run `48016598173` and `Version policy` run `48016598026` also passed. Deployment, CodeQL, Bundle analysis, and CodSpeed were still running when this record was prepared.


## Final boundary migration update (8 December 2026)

The former 30 dynamic-import exceptions have now been migrated to public facade modules: IoT composition imports from `features/iot/public/`, Settings composition imports from `features/settings/public/`, and the Lighting workspace imports from `features/lighting/public/`. The exact-location baseline file has been deleted, leaving the AST-based rule with no grandfathered private-import exceptions. These imports remain lazy by design; converting them to static imports would change chunk loading and is not part of this migration. The formatting correction was committed as `8aabb7c6890fc004c40afa4511ce36c51f622a6a`; its workflow results were still in progress when this note was prepared.


## IoT integration boundary follow-up (8 December 2026)

### F-006 — Transport acceptance is not physical actuation

**Classification:** Confirmed contract; documentation and API feedback corrected  
**Severity:** Medium if misrepresented  
**Confidence:** High for inspected Dashboard and Firmware paths

- `sendLocalWsBinaryFrame` and `LiveDeviceSyncAdapter` return true when the browser WebSocket send call completes without throwing. This does not wait for an ESP32 response.
- `publishMqttCommand` returns true when MQTT.js `publish()` is invoked on a connected client. The Dashboard does not pass a publish callback, so it does not wait for QoS completion/PUBACK. MQTT.js documents the callback on `client.publish`; QoS 1 is at-least-once and can duplicate delivery. [MQTT.js](https://github.com/mqttjs/MQTT.js/)
- Firmware emits `command_ack` after its pin-change handler observes a changed hardware state. The Dashboard parser intentionally does not feed `command_ack` into pin-state mutation; live `pin_update` and `state_sync` remain the state-reconciliation inputs. No protocol change was made.

### F-007 — Worker persistence is an independent outcome

**Classification:** Confirmed contract; failure visibility improved  
**Severity:** Medium  
**Confidence:** High for inspected Dashboard and Worker paths

- Dashboard persistence calls the Worker separately from Local WebSocket/MQTT dispatch. A Worker `ack: true` is returned after the route awaits the Durable Object update; each pin object persists its state in a storage transaction. Cloudflare documents Durable Object storage as strongly consistent and transactional. [Cloudflare Durable Objects storage](https://developers.cloudflare.com/durable-objects/best-practices/access-durable-objects-storage/)
- Worker batch routes fan out to multiple per-pin Durable Objects with `Promise.all`. This is not a distributed transaction across those objects; a failure can occur after another pin has already persisted. The Dashboard's batch failure notification now states that partial persistence may have occurred.
- Normal command-dispatch results remain independent of Worker persistence. Callers that opt in now receive a separate error notification for failed single, analog, and batch persistence.
- The legacy `preventMqtt` path is persistence-only. It now returns false when Cloudflare persistence is disabled or not applicable, instead of treating a skipped persistence operation as a successful save.

### Verification and limitations

The reviewed code was checked against current-main Dashboard, Firmware, and Worker files. Existing repository tests cover adapter routing and Worker acknowledgement handling, but no new tests were added because the repository requires explicit owner approval for new domain/protocol tests. No local lint, format, typecheck, test, Build, live broker, Worker, or physical-device run was performed in this remote-only session. The source change preserves ESP32 payloads, MQTT topics, Worker endpoints, and response schemas.


## State ownership and platform-boundary follow-up (8 December 2026)

### F-008 — State owners and persistence paths are distinct

**Classification:** Confirmed conformance  
**Severity:** Informational  
**Confidence:** High for inspected Dashboard and Native preparation source

- `useIoTStore` is an in-memory Zustand store without persistence middleware. `createConfigSlice.applyEspConfig` hydrates shared segment/configuration data from Worker configuration and seeds a pin from the stored config only when live ESP32 state has not populated that pin. Live device state therefore remains distinct from the durable configuration snapshot.
- `usePreferencesStore` persists browser-local preferences under its own versioned localStorage key. Workflow graph state uses a separate localStorage module. The Cloudflare Worker URL is also a browser-local connection setting; it is not the Worker-owned shared configuration itself.
- The Android preparation script generates the Native plugin. Vosk model files are written under `getFilesDir()/speech-models`, and the active model identifier is stored in app-private SharedPreferences. Model archives are user-imported and are not bundled or uploaded.
- These owners are documented separately; no new storage layer or data migration was necessary.

### F-009 — Capacitor capabilities remain behind platform adapters

**Classification:** Confirmed conformance  
**Severity:** Informational  
**Confidence:** High for source boundaries

- `lib/capacitor/runtime.ts` performs zero-dependency Browser/Android/iOS detection by reading the injected Capacitor bridge; it does not import `@capacitor/core`.
- Android plugin registration and model/permission operations are contained in `lib/capacitor/android-permissions.ts`, which guards calls using the shared runtime detector. `SpeechModelManager` is rendered only on Android.
- `scripts/prepare-android.mjs` generates and registers the Android plugin during Native preparation. Generated Android source does not become a dependency of shared IoT policy.
- `next.config.ts` uses static export for GitHub Pages and Capacitor. No Next.js server-only dependency was introduced.

### Verification and limitations

The M3/M4 findings are source-level ownership and dependency checks. No data migration, native plugin change, browser runtime change, Android/iOS build, or physical-device test was performed. The existing M2 runtime change is separately versioned as Dashboard 1.21.4; this follow-up changes architecture records only.


## App Router composition boundary follow-up (8 December 2026)

### F-010 — App Router imports now use feature-owned public facades

**Classification:** Corrected  
**Severity:** Medium if the boundary is bypassed  
**Confidence:** High for the two inspected entry points and the rule implementation

- `app/page.tsx` previously imported `DashboardClientEntry` from the Dashboard feature's private `components/layout` path. It now imports the explicit `features/dashboard/public/DashboardClientEntry` facade.
- `app/layout.tsx` previously imported the OTA bootstrap from the Settings feature's private component path. It now imports `features/settings/public/CapacitorUpdaterBootstrap`.
- The repository-owned `anti-slop/no-cross-feature-private-imports` rule now also checks App Router source files, in addition to cross-feature imports. App Router modules may target only a feature root API or a focused public facade.

The facades re-export the existing client components; their implementation, initialization order, and platform guards are unchanged. No Dashboard or Native runtime behavior, ESP32 protocol, MQTT topic, Worker API, or persistence contract changed.

**Deliberately not included:** `components/MasterHeader/GroupColsSelector.tsx` and `GroupFilterSelector/index.tsx` still reference feature implementation paths. They belong to a separate app-chrome ownership migration; this bounded change does not claim that all non-feature source roots are now feature-independent.

**Verification limits:** The project rules prohibit adding tests outside explicitly approved critical domain/protocol work, so the existing RuleTester file was not expanded. The existing Anti-Slop suite remains part of the push-triggered Oxlint workflow; the new App Router-specific branch has not been directly exercised in this remote-only session. No local lint, typecheck, regression, Build, or `bun run verify:ci` was run or required.
