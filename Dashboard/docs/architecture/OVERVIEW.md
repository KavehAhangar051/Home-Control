# Home Control — current architecture overview

This page is the concise entry point for current system boundaries. For implementation details, use [ARCHITECTURE.md](../../ARCHITECTURE.md) and the [architecture index](INDEX.md). When a document conflicts with source code, source code wins and the document must be corrected.

## System context

Home Control is a browser-first home-automation dashboard with a Capacitor Android host. The Dashboard is the user interface and orchestration surface; it is not the authority for physical device state or hardware safety.

```mermaid
flowchart LR
  User[User] --> UI[React Dashboard]
  UI --> State[Zustand UI and device view state]
  UI --> Transport[MQTT / WebSocket / BLE]
  Transport --> ESP[Central ESP32]
  ESP --> Transport
  UI --> Worker[Cloudflare Worker]
  Worker --> DB[(Cloudflare database / durable storage)]
  Native[Capacitor Android shell] --> UI
  Native --> Plugins[Native plugins]
```

## Ownership boundaries

| Area | Owns | Must not become the owner of |
|---|---|---|
| React Dashboard | Presentation, user interaction, workspace composition, optimistic UI state, client-side orchestration | Physical truth, secrets, hardware enforcement |
| Zustand stores | Current client-side view/state snapshots and UI preferences | Durable shared configuration unless explicitly persisted through its owner |
| Central ESP32 | Live hardware state, pin execution, device-side rules and autonomous safe behavior | Dashboard presentation and user-account authorization |
| MQTT / WebSocket / BLE transports | Delivery of commands, telemetry and acknowledgements | Domain policy or durable account identity |
| Cloudflare Worker | Authenticated API boundary, user/household authorization, configuration synchronization and server-side validation | Real-time physical state or device actuation without an explicit device protocol |
| Cloudflare database / Durable Objects | Durable user, household, audit and configuration records under server-enforced isolation | Browser-only preferences or transient pin telemetry |
| Capacitor Android | Native lifecycle, permissions, package identity, native plugins, APK/AAB delivery and local app-private resources | Dashboard business logic duplicated outside the shared UI |
| OTA updater | Verified web assets only | Native code, permissions, plugins, Gradle configuration or signing identity |

## Runtime data flows

### Device state and commands

1. A user action updates the Dashboard's visible state optimistically.
2. The Dashboard sends the existing device command through the selected supported transport.
3. The ESP32 executes the hardware operation and remains authoritative for the physical state.
4. ESP32 telemetry/acknowledgements reconcile the client snapshot. A transport error must not be misrepresented as proof that hardware state changed.
5. Device-side rules should execute on the ESP32 when the hardware supports them; cloud evaluation is not a substitute for autonomous safety-critical execution.

### Durable configuration and identity

1. The authenticated client calls the Cloudflare Worker API.
2. The Worker validates the session, user/household membership, role/permission, payload shape and resource ownership.
3. The Worker persists the authorized configuration transaction and returns an explicit result.
4. Client-local preferences remain separate from shared household configuration and device telemetry.
5. Never trust a user ID, household ID, device ID, or permission supplied only by the browser; bind it to the authenticated server-side principal.

### Native and OTA delivery

- The Capacitor host packages the shared static Dashboard plus Native-only plugins and Android configuration.
- The Android home-screen icon widget is an optional Native AppWidget configured from the Dashboard; its uploaded GIF frames are kept in app-private storage, not in the OTA bundle or device configuration.
- Dashboard releases distribute web assets as an OTA ZIP.
- Native releases distribute a signed universal APK, ABI-specific APKs, an AAB, and checksums.
- A published GitHub Release is the update-discovery boundary. A Git tag, draft Release, or Actions artifact alone is not an available app update.
- The Android release certificate is persistent and pinned; see [release operations](../native/RELEASE-OPERATIONS.md) and [Android signing](../ANDROID-RELEASE-SIGNING.md).

## Non-negotiable invariants

- Preserve MQTT, WebSocket, BLE, ESP32 payloads, persisted schemas, Cloudflare API contracts, and firmware compatibility unless the task explicitly changes that contract.
- Keep physical state, durable configuration, account identity, browser-local preferences, and Native app-private files under distinct owners.
- Enforce authorization at the Worker, broker/socket and firmware/device boundaries; UI hiding is not authorization.
- Do not expose secrets in static assets, client environment variables, logs, release notes, or build artifacts.
- Never accept an OTA or Native package solely because its tag or filename looks correct. Verify exact tag identity, asset digest, provenance, and package signing as appropriate.
- Keep Dashboard and Native version tracks independent; see [VERSIONING.md](../../VERSIONING.md).

## Canonical references

- [AGENTS.md](../../AGENTS.md) — mandatory contributor and AI-agent workflow.
- [VERSIONING.md](../../VERSIONING.md) — version metadata, tag policy and release rules.
- [Native release operations](../native/RELEASE-OPERATIONS.md) — automated Release lifecycle and recovery.
- [SECURITY.md](../../SECURITY.md) and [Threat model](../security/THREAT-MODEL.md) — security policy and trust boundaries.
- [DESIGN.md](../../DESIGN.md) — interaction, accessibility and visual-system rules.
- [NATIVE-APP-ROADMAP.md](../../NATIVE-APP-ROADMAP.md) — historical decision/audit log, not current status.


## Free Canvas performance boundary

The Free Canvas keeps React/TypeScript responsible for node UI, gesture ownership, device state, and persistence. The wire-particle OffscreenCanvas worker owns packed Bezier sampling, particle track preparation, and animation drawing; transferable Float64Array geometry snapshots avoid building sampled tracks or cloning track buffers on the main thread. Browsers without OffscreenCanvas retain the existing Canvas2D main-thread fallback.

The viewport animator applies camera transforms and updates a cached node-bounds culler imperatively. Offscreen node elements are hidden outside an overscanned world-space viewport, while selected and actively dragged nodes remain mounted and visible. Transient wire geometry resolves changed rectangles directly from the transient geometry map instead of copying the complete node record each pointer frame.

The Rust/WASM geometry engine is introduced as an optional worker-side compute backend in the Canvas-only performance path. Its absence or initialization failure must fall back to the JavaScript worker implementation without changing the Canvas interaction or ESP32/device contracts.


Worker geometry updates compare packed Bezier coordinates against the previous snapshot and reuse unchanged particle tracks by stable list position. Only changed curves are sampled in Rust/WASM (or the worker-side JavaScript fallback); the complete set is still used to refresh canvas bounds. This keeps pointer-frame work proportional to changed wire geometry rather than total active wires.
