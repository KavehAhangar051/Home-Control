# Home-Control-Dashboard

A Persian RTL smart-home dashboard for web (PWA / static export) and Capacitor mobile apps (Android & iOS). It connects to supported home devices via MQTT, local WebSocket, Bluetooth LE, and configured service/platform bridges.

> The dashboard is a client application; device firmware, brokers, and external services are separate systems. Live deployment: [kavehahangar051.github.io/Home-Control-Dashboard](https://kavehahangar051.github.io/Home-Control-Dashboard/).

## Core capabilities

- **Multi-transport device control:** MQTT, local ESP32 WebSocket, Bluetooth LE, and optional remote sync/auth bridges.
- **Persian RTL-first interface:** Accessible layout, customizable themes/typography, reduced-motion support, and interactive 2D/3D spatial views.
- **Offline-capable client & voice:** Local browser/IndexedDB persistence, voice control and audio processing, and mobile Capacitor bridges.
- **Native mobile delivery:** Capacitor 8 Android/iOS targets with OTA bundle updates backed by GitHub Releases.

## Stack and repository layout

Built with **Next.js (App Router)**, **React 19**, **TypeScript**, **Tailwind CSS 4**, **Zustand**, **Capacitor 8**, and optional **Rust / AssemblyScript** WebAssembly modules.

| Area | Location |
| --- | --- |
| Next.js App Router, layout, metadata, PWA | `app/` |
| Domain features: auth, dashboard, IoT, lighting, settings | `features/` |
| Shared UI, charts, and motion primitives | `components/` |
| Persistence, hooks, audio, and platform bridges | `lib/` |
| Rust and AssemblyScript WebAssembly compute | `rust/`, `assemblyscript/` |
| Regression tests, build scripts, and lint tooling | `tests/`, `scripts/`, `tools/` |
| Maintained protocols, safety, and operations docs | `docs/` |

## Documentation

| Guide | Purpose |
| --- | --- |
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | Module boundaries, runtime data flow, and task entry points |
| [`AGENTS.md`](AGENTS.md) | Engineering conventions, safety priority, and agent workflow |
| [`agents/README.md`](agents/README.md) | Start-here guide for SI/AI coding agents |
| [`DESIGN.md`](DESIGN.md) | Persian RTL, visual-system rules, and Android signing policy |
| [`docs/AI-HARDWARE-ACTION-BOUNDARY.md`](docs/AI-HARDWARE-ACTION-BOUNDARY.md) | Physical-device safety and confirmation boundaries |
| [`docs/TESTING.md`](docs/TESTING.md) | Verification commands, check scope, and test safety rules |
| [`docs/ANDROID-INSTALLATION.md`](docs/ANDROID-INSTALLATION.md) | Android build and installation guide |
| [`docs/native/RELEASE-OPERATIONS.md`](docs/native/RELEASE-OPERATIONS.md) | Native and OTA release operations |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | Branching, PR workflow, and code boundary guidelines |
| [`VERSIONING.md`](VERSIONING.md) | Dual-track versioning (`dashboard` / `native`) and tag automation |
| [`SECURITY.md`](SECURITY.md) | Vulnerability reporting and credential handling |

## Local development

**Requirements:** Node.js 24 (CI toolchain), Bun 1.4.4, and a modern browser (Chrome/Edge 111+, Safari 16.4+, Firefox 113+).

```sh
bun ci
bun run dev
```

Open `http://localhost:3000`.

### Environment configuration

Copy [`.env.example`](.env.example) to `.env.local` if you need non-default settings:

| Variable | Description |
| --- | --- |
| `NEXT_PUBLIC_SITE_URL` | Canonical public base URL for non-default production hosting, including any deployment subpath and trailing slash (defaults to GitHub Pages in production). |
| `NEXT_PUBLIC_ENABLE_DEV_RESET` | Enables the destructive developer reset utility; keep `false` for production releases. |

Never place secrets, tokens, or signing material in browser-exposed `NEXT_PUBLIC_*` variables.

## Verification and builds

Run the narrowest checks relevant to your change, or run the full CI suite (`bun run verify:ci`):

| Command | Scope |
| --- | --- |
| `bun run typecheck` | TypeScript type checking (`tsc --noEmit`) |
| `bun run lint` | Biome lint across `app`, `components`, `features`, `lib` |
| `bun run lint:ox` | Oxlint checks, including architecture and anti-slop rules |
| `bun run format:check` | Repository formatting contract |
| `bun run test` | Node regression tests in `tests/*.test.mjs` |
| `bun run docs:check` | Canonical documentation links and release contracts |
| `bun run build` | Production build (including configured WASM and export steps) |

For Android/iOS native preparation and sync (`bun run android:prepare`, `bun run android:sync`, `bun run ios:prepare`, `bun run ios:sync`), see [`docs/ANDROID-INSTALLATION.md`](docs/ANDROID-INSTALLATION.md) and [`docs/native/RELEASE-OPERATIONS.md`](docs/native/RELEASE-OPERATIONS.md).

## Releases and mobile updater

- The mobile updater consumes **published GitHub Releases**; tags, drafts, and workflow artifacts alone are not update channels.
- Android updates must retain the persistent signing identity documented in [`DESIGN.md`](DESIGN.md) and [`docs/ANDROID-RELEASE-SIGNING.md`](docs/ANDROID-RELEASE-SIGNING.md).
- Product tags (`dashboard-vX.Y.Z` / `native-vX.Y.Z`) are managed by release automation; see [`VERSIONING.md`](VERSIONING.md).

## License

Licensed under the [MIT License](LICENSE).
