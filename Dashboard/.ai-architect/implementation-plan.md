# Architecture-Driven Implementation Plan

## Accepted decisions

- **ADR-001:** Modular Monolith with selectively applied Hexagonal Architecture.
- **Architecture contract:** `.ai-architect/architecture-contract.yaml`, revision 1.
- This plan guides future implementation. Recording the architecture does not authorize an application-code rewrite.

## Milestones

### M1 — Preserve and clarify feature ownership

**Outcome:** New behavior remains inside the feature that owns it, with clear application composition and shared UI boundaries.

**Scope:** `app/`, `features/*/`, `components/`, and feature entry points.

**Constraints:** Do not move unrelated UI or perform a broad folder migration. Cross-feature access must use an intentional public entry point.

**Verification:** Review changed imports and ownership against the architecture contract. Local CI verification is informative, not a prerequisite for committing.

**Implementation update (8 December 2026):** Added `features/iot/index.ts` and `features/dashboard/index.ts` as deliberate cross-feature entry points. Updated the analog-range editor, backup/restore settings, and macro settings to consume those entry points instead of importing feature-private hooks, services, types, utilities, or widget files. A repository-wide AST-based Oxlint boundary rule checks static imports, re-exports, and dynamic imports. The initial CI inventory identified 185 legacy private imports across 66 files. Those exact file/line locations are grandfathered in `tools/oxlint/anti-slop/legacy-feature-import-baseline.ts`; new or relocated violations are rejected. This creates an enforceable migration baseline without claiming that existing imports have all been migrated. `useDashboardState` is now exported through the IoT API and DashboardContext consumes that public API. Existing broad dashboard hooks remain compatible; new consumers should use narrow subscriptions. Added `useOptionalDashboardActions()` and migrated three optional-provider IoT widgets from the combined context to the action-only subscription.

### M2 — Keep IoT integrations behind explicit boundaries

**Outcome:** Device operations remain independent of transport selection, and transport-specific behavior stays in adapters.

**Scope:** `features/iot/services/ports.ts`, `deviceGatewayAdapter.ts`, MQTT and local WebSocket services, Cloudflare services, and `storeBridge.ts`.

**Constraints:** Preserve the existing ESP32 protocol and Worker contract. Keep React/Zustand hooks out of transport services. Do not add a generic transport framework.

**Verification:** Confirm that callers use the synchronization contract where appropriate; review MQTT, local WebSocket, and Worker failure paths independently. Distinguish transport dispatch, Worker acknowledgement, and observed hardware state.

### M3 — Preserve state and persistence ownership

**Outcome:** Each category of data has one explicit owner and persistence path.

**Scope:** IoT runtime state, Cloudflare-backed shared configuration, browser-local preferences, and Capacitor Android model metadata.

**Constraints:** Do not collapse personal preferences into shared settings. Do not treat cached or optimistic UI state as the hardware source of truth.

**Verification:** Trace read/write paths for each data category and confirm that UI success messages describe only the acknowledged operation.

### M4 — Keep platform-specific code at platform boundaries

**Outcome:** Browser and Capacitor capabilities remain usable without leaking Android-only implementation details into shared feature logic.

**Scope:** `lib/capacitor/`, Android plugin integration, browser API wrappers, and feature-facing platform interfaces.

**Constraints:** Keep Native dependencies out of web-only code paths and preserve the existing static-export behavior.

**Verification:** Inspect web and Native dependency boundaries; for shipped runtime changes, use the relevant repository checks and release policy.

**Implementation update (8 December 2026):** The runtime detector is centralized in `lib/capacitor/runtime.ts`, including a normalized platform type and the legacy `isNative` fallback. Shared IoT connection logic, Android/iOS plugin adapters, and the OTA feature adapter delegate platform detection to this module. The OTA bootstrap's guarded dynamic import and the Android local-network adapter remain in place. GitHub Actions and physical-device verification are tracked separately from this source change.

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


**Verification result (8 December 2026):** GitHub Actions on `c51fbc17415d6c4353983c55f30c0f7d8181441a` passed the complete Oxlint compatibility job, including RuleTester, lint, typecheck, formatting, and domain/protocol regression tests. Knip audit and Version policy also passed. The remaining 30 dashboard dynamic-import exceptions are explicitly tracked and do not permit new private imports.
