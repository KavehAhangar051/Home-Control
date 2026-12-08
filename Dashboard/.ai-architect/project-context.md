# Project Context

**Repository:** KavehAhangar051/Home-Control-Dashboard  
**Branch:** main  
**Recorded:** 2026-12-08  
**Architecture decision:** ADR-001  
**Contract revision:** 4

## Product and runtime

Home-Control-Dashboard is a browser-based IoT control and configuration dashboard for ESP32-based home automation. It uses Next.js 16 App Router, React 19, TypeScript, and Zustand. The dashboard communicates with devices from the client through MQTT over WebSocket and a local WebSocket connection. Shared durable configuration is synchronized with a separately deployed Cloudflare Worker.

The repository also produces a Capacitor Android application. GitHub Pages and Capacitor builds use the configured Next.js static-export path. Those builds must not depend on Next.js server-only features, server-side sessions, or server-side persistence.

## Current module map

- `app/`: route entry points, global providers, and application composition.
- `features/dashboard/`: dashboard workspace and navigation behavior.
- `features/iot/`: device-facing UI, state hooks, protocol utilities, and IoT services.
- `features/settings/`: user-facing settings and preference workflows.
- `components/`: shared, feature-agnostic UI and interaction primitives.
- `lib/`: shared browser/platform utilities, including Capacitor integration.
- `docs/` and `ARCHITECTURE.md`: protocol, architecture, operational, and product constraints.

This is a modular frontend application, not a collection of independently deployed internal services. ESP32 devices and the Cloudflare Worker are genuine external boundaries.

## Existing architectural seams

- `features/iot/services/ports.ts` defines `IDeviceSyncPort`, which separates synchronization callers from concrete transport selection.
- `features/iot/services/deviceGatewayAdapter.ts` implements `LiveDeviceSyncAdapter` and coordinates local WebSocket dispatch, MQTT publishing, and independent Cloudflare persistence. Normal boolean results describe local transport acceptance; persistence acknowledgements and observed hardware state are separate outcomes. Its dependency object allows concrete integrations to be supplied at the adapter boundary.
- `features/iot/services/storeBridge.ts` exposes `registerIoTStoreBridge` and `getIoTStoreSnapshot`, avoiding direct service imports of React/Zustand hooks.
- MQTT responsibilities are split among client, initialization, parser, protocol, and publisher modules.
- `lib/capacitor/runtime.ts` owns zero-dependency Browser/Android/iOS detection; platform plugin adapters and feature-facing platform integrations delegate runtime identification to that shared seam.
- Cloudflare integration is separated into its own service area for API/configuration mapping.

These are current codebase seams to preserve and refine, not a mandate to add a parallel abstraction layer.

## State and persistence ownership

| Data category | Owner | Architectural rule |
|---|---|---|
| Live device readings, online state, and transient UI state | IoT runtime/store and incoming device events | Keep transient state separate from durable configuration. |
| Shared device/dashboard configuration | Cloudflare Worker persistence boundary | Treat a positive Worker acknowledgement as evidence of persistence only. |
| Personal layout, colors, and browser preferences | Browser-local user preference storage | Do not merge per-browser personalization into shared configuration by default. |
| Android Vosk models and model metadata | Android app-private storage through Capacitor Native code | Keep model files out of the web bundle and APK unless an explicit packaging decision changes this. |
| Actual physical device state | ESP32 firmware and hardware | A browser-side optimistic update or transport send is not confirmation of physical actuation. |

A successful MQTT/WebSocket dispatch, a successful Cloudflare persistence acknowledgement, and an observed hardware state are different outcomes. MQTT.js publish acceptance is not PUBACK; Local WebSocket send acceptance is not an ESP32 acknowledgement. Worker batch persistence fans out across per-pin Durable Objects and is not globally atomic. UI feedback and recovery behavior must preserve those distinctions.

## Architecture direction

Use a **Modular Monolith with selectively applied Hexagonal Architecture**:

1. Keep feature behavior in its owning feature module.
2. Keep application composition in `app/`.
3. Keep shared UI primitives feature-agnostic.
4. Use ports around meaningful external or volatile boundaries, not around every function.
5. Keep concrete network and platform integrations in adapters.
6. Keep device, Worker, browser-local, and Native data ownership distinct.

## Repository constraints

- Work directly on `main`; do not create branches or pull requests.
- Use Conventional Commits and group related documentation changes into one commit.
- Documentation-only changes do not require Dashboard or Native version increments or release tags.
- Do not use `git pull`, force-push, or rewrite history.
- Read `AGENTS.md`, `docs/architecture/INDEX.md`, and only the relevant sections of `ARCHITECTURE.md` before architecture-affecting implementation.
- Keep architecture-driven application changes surgical and tied to a concrete boundary or failure-path finding; do not perform a broad rewrite.

## Evidence and external guidance

Repository evidence:
- `AGENTS.md`
- `ARCHITECTURE.md`
- `docs/architecture/INDEX.md`
- `next.config.ts`
- `features/iot/services/ports.ts`
- `features/iot/services/deviceGatewayAdapter.ts`
- `features/iot/services/storeBridge.ts`
- `docs/ANDROID-VOSK-SPEECH-MODELS.md`
- `VERSIONING.md`

External guidance:
- [Next.js App Router static exports](https://nextjs.org/docs/app/guides/static-exports)
- [AWS Prescriptive Guidance: Architectural Decision Records](https://docs.aws.amazon.com/prescriptive-guidance/latest/architectural-decision-records/)
