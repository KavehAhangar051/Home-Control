---
schema_version: 1.0.0
revision: 1
decision:
  id: ADR-001
  title: Adopt a Modular Monolith with Selective Hexagonal Boundaries
  status: accepted
  context: >-
    Home-Control-Dashboard is one Next.js and React dashboard application with
    feature-owned code and external device, browser, native, and Cloudflare
    integrations. The application already contains an IDeviceSyncPort contract,
    a LiveDeviceSyncAdapter, and a store bridge. The architecture must preserve
    these useful boundaries without turning every feature into a framework of
    interfaces or splitting the dashboard into independently deployed services.
  drivers:
    - Preserve clear ownership and cohesion across dashboard feature areas.
    - Isolate volatile or failure-prone external integrations from application policy.
    - Keep browser, GitHub Pages, and Capacitor delivery practical.
    - Make persistence and live device state ownership explicit.
    - Support incremental evolution without a broad rewrite.
  considered_option_ids:
    - OPT-001
    - OPT-002
    - OPT-003
    - OPT-004
  selected_option_id: OPT-001
  decision: >-
    Use a Modular Monolith with selectively applied Hexagonal Architecture.
    Keep product capabilities in cohesive feature modules. Introduce ports at
    meaningful external or volatile boundaries, and keep concrete MQTT,
    WebSocket, Cloudflare, browser, and Capacitor integrations in adapters.
    Preserve the static frontend deployment model and the existing state
    ownership boundaries. Do not introduce internal service processes or
    interfaces without a concrete boundary and consumer need.
  positive_consequences:
    - Feature ownership remains understandable and changes can stay local.
    - External transport and persistence details can be replaced without spreading through UI code.
    - Existing dependency injection seams support focused verification of integration behavior.
    - The dashboard remains one deployable frontend instead of gaining operational service overhead.
  negative_consequences:
    - Module boundaries require ongoing review because a monolith does not enforce them at process level.
    - Some feature modules will continue to contain both application logic and adapters until extraction is justified.
    - Shared contracts and state ownership must be documented to prevent accidental cross-feature coupling.
  assumptions:
    - The dashboard remains a single frontend product and is not being decomposed into independently deployed frontend services.
    - ESP32 firmware and the Cloudflare Worker remain external systems with their own lifecycle.
    - GitHub Pages and Capacitor builds must continue to support the configured static-export path.
    - New abstractions are justified by real volatility, ownership, or testability needs rather than architectural symmetry.
  validation_criteria:
    - New feature behavior is placed in its owning feature module rather than the application shell or an unrelated feature.
    - Cross-feature access uses deliberate public entry points and does not reach into another feature's private implementation.
    - Device synchronization callers depend on the IDeviceSyncPort contract where that boundary is needed.
    - Transport services do not import React components or Zustand hooks directly; the store bridge remains the integration seam.
    - Worker persistence acknowledgement, transport dispatch, and confirmed physical device state are represented as distinct outcomes.
    - GitHub Pages and Capacitor builds continue to use the existing static-export configuration.
  supersedes: []
---

# ADR-001: Adopt a Modular Monolith with Selective Hexagonal Boundaries

## Context

The dashboard is a single Next.js App Router application using React, TypeScript, and Zustand. Product capabilities are grouped under `features/`, shared UI primitives live under `components/`, and shared platform utilities live under `lib/`. The frontend communicates with ESP32 devices over MQTT/WebSocket and persists shared configuration through a separately deployed Cloudflare Worker.

The repository already demonstrates selective ports and adapters: `features/iot/services/ports.ts` defines `IDeviceSyncPort`; `deviceGatewayAdapter.ts` implements it and coordinates local WebSocket, MQTT, and Worker persistence; `storeBridge.ts` keeps service code away from direct React-store imports.

The objective is to formalize and extend these existing seams, not to replace the application with a new architecture.

## Options considered

- **OPT-001 — Modular Monolith + selectively applied Hexagonal Architecture (selected):** cohesive in-process feature modules, with ports and adapters around external or volatile boundaries.
- **OPT-002 — Conventional layered monolith:** simple shared presentation/application/data layers, but weaker feature ownership and a greater risk of cross-feature coupling.
- **OPT-003 — Full Hexagonal Architecture for every feature:** strong theoretical isolation, but adds interfaces and indirection where no meaningful external boundary exists.
- **OPT-004 — Microservices:** independently deployed services, which would add deployment, network, observability, and consistency costs without a current requirement for independent feature deployment.

## Decision and boundaries

1. Keep `app/` focused on routing, providers, and composition. Keep feature behavior inside its owning `features/<feature>/` module.
2. Keep shared, feature-agnostic UI primitives in `components/`; keep reusable platform utilities in `lib/`.
3. Apply ports selectively where a capability crosses an external or volatile boundary. The current `IDeviceSyncPort` is the reference example, not a requirement to add an interface to every service.
4. Keep MQTT, local WebSocket, Cloudflare Worker, browser API, and Capacitor calls behind the adapter or platform-service that owns that integration.
5. Keep transport services independent of React components and Zustand hooks. Use the existing store bridge for the required state snapshot and notifications.
6. Keep live IoT state, shared durable configuration, browser-local preferences, and Android app-private model data under distinct owners.
7. Treat dispatching a device command, receiving a successful Worker persistence acknowledgement, and confirming the physical device state as separate facts.
8. Preserve the current frontend deployment model. Do not assume the Next.js server runtime is available in GitHub Pages or Capacitor static-export builds.

## Consequences

The approach preserves the existing codebase's incremental development model and isolates high-risk integrations. It deliberately accepts that not every file will be forced into domain/application/adapter layers. The cost is that module boundaries remain a code-review and architecture-contract responsibility.

## References

- `ARCHITECTURE.md` and `docs/architecture/INDEX.md`
- `features/iot/services/ports.ts`
- `features/iot/services/deviceGatewayAdapter.ts`
- `features/iot/services/storeBridge.ts`
- [Next.js static exports](https://nextjs.org/docs/app/guides/static-exports)
- [AWS guidance on architectural decision records](https://docs.aws.amazon.com/prescriptive-guidance/latest/architectural-decision-records/)
