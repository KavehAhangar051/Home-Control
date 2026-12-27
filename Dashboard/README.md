# Home-Control-Dashboard

A Persian (RTL-first) smart-home dashboard built for the web (PWA / static export) and mobile (Capacitor 8 for Android and iOS). It gives you one clean client to monitor and control supported home devices over MQTT, local ESP32 WebSocket, Bluetooth LE, or optional remote sync bridges.

> **Live demo:** [kavehahangar051.github.io/Home-Control-Dashboard](https://kavehahangar051.github.io/Home-Control-Dashboard/)
>
> This repository only holds the client app. Device firmware, MQTT brokers, and external backend services live in separate projects.
>
> Working with an AI/SI coding agent? Start with [`AGENTS.md`](AGENTS.md).

## What it does

- **Connects how your home runs:** Talk to devices over MQTT, direct LAN WebSocket (ESP32), or Bluetooth LE, with optional Cloudflare Worker sync and auth bridges when you want remote access.
- **Built for Persian RTL from day one:** Accessible layout, customizable themes and typography, reduced-motion support, and interactive 2D/3D spatial views rather than a bolted-on translation.
- **Works offline first:** Device-local owner login, browser/IndexedDB persistence, and local LAN WebSocket or BLE control keep working when the internet drops. See [`docs/OFFLINE-FIRST-AUTH.md`](docs/OFFLINE-FIRST-AUTH.md).
- **On-device Persian voice control:** Runs offline Vosk speech recognition on Android with your own models, plus an optional always-on foreground service and conversation guards. See [`docs/VOICE-AI-GUIDE.md`](docs/VOICE-AI-GUIDE.md).
- **Web and native from one codebase:** Ships as a static web export and Capacitor 8 Android/iOS builds, with mobile OTA bundle updates pulled from **published GitHub Releases**.

## Tech stack and layout

The app runs on **Next.js (App Router)**, **React 19**, **TypeScript**, **Tailwind CSS 4**, **Zustand**, and **Capacitor 8**, with optional **Rust** and **AssemblyScript** WebAssembly modules for heavier compute.

| Directory | What lives here |
| --- | --- |
| `app/` | Next.js App Router pages, layout, metadata, and PWA setup |
| `features/` | Feature modules: auth, dashboard, IoT, lighting, and settings |
| `components/` | Shared UI components, charts, and motion primitives |
| `lib/` | Persistence, hooks, audio handling, and platform bridges |
| `rust/`, `assemblyscript/` | Optional WebAssembly compute modules |
| `tests/`, `scripts/`, `tools/` | Regression tests, build scripts, and lint tooling |
| `docs/` | Architecture notes, protocol guides, safety rules, and ops docs |

## Getting started

You will need **Node.js 24** (matching CI), **Bun 1.5.0**, and a modern browser (Chrome/Edge 111+, Safari 16.4+, or Firefox 113+).

```sh
bun ci
cp .env.example .env.local   # optional: override defaults
bun run dev
```

Once it starts, open `http://localhost:3000`.

To test the production static export locally, run `bun run build` followed by `bun run serve:static`. When you want a clean slate for generated files (`.next`, `out`, and TypeScript caches), run `bun run clean`.

### Environment variables

Copy [`.env.example`](.env.example) to `.env.local` if you need custom settings:

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SITE_URL` | Base URL for non-default production hosting, including any subpath and trailing slash (defaults to GitHub Pages in production). |
| `NEXT_PUBLIC_ENABLE_DEV_RESET` | Turns on the destructive dev reset helper. Keep this `false` in production builds. |

Never put secrets, API tokens, or signing keys in `NEXT_PUBLIC_*` variables—anything with that prefix is exposed to the browser.

## Checks and builds

Run just the checks tied to your change, or execute the full CI pipeline with `bun run verify:ci`:

| Command | What it runs |
| --- | --- |
| `bun run typecheck` | TypeScript checking (`tsc --noEmit`) |
| `bun run lint` | Biome lint across `app`, `components`, `features`, and `lib` |
| `bun run lint:ox` | Oxlint checks, including architecture and anti-slop rules |
| `bun run format:check` | Formatting check |
| `bun run test` | Node regression tests in `tests/*.test.mjs` |
| `bun run docs:check` | Documentation link and release-contract verification |
| `bun run build` | Production build (including WASM and static export steps) |

For native mobile prep and sync (`bun run android:prepare`, `bun run android:sync`, `bun run ios:prepare`, `bun run ios:sync`), head to [`docs/ANDROID-INSTALLATION.md`](docs/ANDROID-INSTALLATION.md) and [`docs/native/RELEASE-OPERATIONS.md`](docs/native/RELEASE-OPERATIONS.md).

## Documentation

| Guide | Covers |
| --- | --- |
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | Module boundaries, runtime data flow, and entry points |
| [`docs/architecture/OVERVIEW.md`](docs/architecture/OVERVIEW.md) | Concise overview of current architecture and ownership |
| [`AGENTS.md`](AGENTS.md) | Engineering conventions, safety priorities, and agent workflow |
| [`docs/AGENT-INSTRUCTIONS.md`](docs/AGENT-INSTRUCTIONS.md) | Canonical agent-facing doc and how adapters relate |
| [`DESIGN.md`](DESIGN.md) | Persian RTL guidelines, visual system, and Android signing policy |
| [`docs/AI-HARDWARE-ACTION-BOUNDARY.md`](docs/AI-HARDWARE-ACTION-BOUNDARY.md) | Physical-device safety and confirmation boundaries |
| [`docs/TESTING.md`](docs/TESTING.md) | Test commands, check scope, and test safety rules |
| [`docs/BLE-TRANSPORT.md`](docs/BLE-TRANSPORT.md) | Bluetooth LE transport, UUIDs, and permissions |
| [`docs/OFFLINE-FIRST-AUTH.md`](docs/OFFLINE-FIRST-AUTH.md) | Device-local login, offline fallback, and migrations |
| [`docs/VOICE-AI-GUIDE.md`](docs/VOICE-AI-GUIDE.md) | Offline Persian voice setup and troubleshooting (in Persian) |
| [`docs/ANDROID-INSTALLATION.md`](docs/ANDROID-INSTALLATION.md) | Android build and install guide |
| [`docs/native/RELEASE-OPERATIONS.md`](docs/native/RELEASE-OPERATIONS.md) | Native and OTA release operations |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | Branching, PR workflow, and code boundaries |
| [`VERSIONING.md`](VERSIONING.md) | Dual-track versioning (`dashboard` / `native`) and tag automation |
| [`SECURITY.md`](SECURITY.md) | Vulnerability reporting and credential handling |

## Common hiccups

- **Devices show up offline:** Starting the dashboard alone does not set up MQTT, WebSocket, BLE, Cloudflare Worker, or ESP32 firmware. Double-check your transport settings, broker, and firmware separately.
- **Android refuses an APK update:** Official builds share one persistent signing certificate. Verify the source and checksum instead of working around a signature mismatch. Details are in [`docs/ANDROID-INSTALLATION.md`](docs/ANDROID-INSTALLATION.md) and [`docs/ANDROID-RELEASE-SIGNING.md`](docs/ANDROID-RELEASE-SIGNING.md).
- **Local dependencies act differently from CI:** Always install from the lockfile using `bun ci`. Avoid mixing package managers or hand-editing `bun.lock`.
- **Checks fail after doc or UI edits:** Run the targeted checks from [`docs/TESTING.md`](docs/TESTING.md) and share exact output. For UI work, check RTL layout, keyboard navigation, responsive sizing, and reduced motion.

## Releases and mobile updater

- The mobile updater only reads **published GitHub Releases**—tags, drafts, and workflow artifacts alone won't trigger updates.
- Android releases must keep the persistent signing identity documented in [`DESIGN.md`](DESIGN.md) and [`docs/ANDROID-RELEASE-SIGNING.md`](docs/ANDROID-RELEASE-SIGNING.md).
- Release tags (`dashboard-vX.Y.Z` / `native-vX.Y.Z`) are automated; see [`VERSIONING.md`](VERSIONING.md).

## For AI/SI coding agents

1. Read [`docs/AI-HARDWARE-ACTION-BOUNDARY.md`](docs/AI-HARDWARE-ACTION-BOUNDARY.md) before touching any device, protocol, relay, lock, HVAC, or live-action code.
2. Follow [`AGENTS.md`](AGENTS.md) and [`.ai-architect/architecture-contract.yaml`](.ai-architect/architecture-contract.yaml).
3. Use [`AGENTS.md`](AGENTS.md) as the source of truth for workflow, boundaries, and reporting.
4. Keep live devices, brokers, and production credentials out of tests and previews, and always report exact check results (including anything skipped).

## License

Released under the [MIT License](LICENSE).
