<div align="center">

<a id="readme-top"></a>

<p>
  <img src="public/icons/pwa-192x192.png" alt="Home Control Dashboard icon" width="88" height="88" />
</p>

# Home Control Dashboard

**A Persian (RTL-first) smart-home client for web and mobile.**  
Monitor and control supported home devices over MQTT, local ESP32 WebSocket, Bluetooth LE, or optional remote sync bridges — fast, accessible, and offline-capable.

<p>
  <a href="https://kavehahangar051.github.io/Home-Control-Dashboard/">
    <img src="https://img.shields.io/badge/Live_Demo-GitHub_Pages-0F172A?style=for-the-badge&logo=githubpages&logoColor=white" alt="Live Demo" />
  </a>
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/License-MIT-2563EB?style=for-the-badge" alt="MIT License" />
  </a>
  <img src="https://img.shields.io/badge/RTL-Persian_First-059669?style=for-the-badge" alt="Persian RTL-first" />
  <img src="https://img.shields.io/badge/Mode-Offline_First-7C3AED?style=for-the-badge" alt="Offline First" />
</p>

<p>
  <img src="https://img.shields.io/badge/Next.js-App_Router-000000?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js" />
  <img src="https://img.shields.io/badge/React-19-20232A?style=flat-square&logo=react&logoColor=61DAFB" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-Strict-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-4-0F172A?style=flat-square&logo=tailwindcss&logoColor=38BDF8" alt="Tailwind CSS 4" />
  <img src="https://img.shields.io/badge/Zustand-State-443E38?style=flat-square" alt="Zustand" />
  <img src="https://img.shields.io/badge/Capacitor-9-119EFF?style=flat-square&logo=capacitor&logoColor=white" alt="Capacitor 9" />
  <img src="https://img.shields.io/badge/WASM-Rust_%2F_AssemblyScript-654FF0?style=flat-square&logo=webassembly&logoColor=white" alt="WebAssembly" />
  <img src="https://img.shields.io/badge/Bun-1.5.0-FBF0DF?style=flat-square&logo=bun&logoColor=000000" alt="Bun 1.5.0" />
  <img src="https://img.shields.io/badge/Node.js-24-339933?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node.js 24" />
</p>

<p>
  <a href="#features">Features</a> &bull;
  <a href="#architecture-overview">Architecture</a> &bull;
  <a href="#quick-start">Quick Start</a> &bull;
  <a href="#checks--builds">Checks &amp; Builds</a> &bull;
  <a href="#documentation">Docs</a> &bull;
  <a href="#troubleshooting">Troubleshooting</a> &bull;
  <a href="#for-aisi-coding-agents">Agents</a>
</p>

</div>

---

> [!NOTE]
> This repository contains **only the client application**. Device firmware, MQTT brokers, and external backend services are maintained in separate systems.

> [!IMPORTANT]
> **AI/SI coding agents:** Read [`AGENTS.md`](AGENTS.md) and [`docs/AI-HARDWARE-ACTION-BOUNDARY.md`](docs/AI-HARDWARE-ACTION-BOUNDARY.md) before modifying any device, protocol, relay, lock, HVAC, or live-action code.

---

## Features

<p align="center"><img src="docs/assets/readme/dashboard-overview.svg" alt="Home Control Dashboard overview" width="100%" /></p>

| Capability | Highlights | Supported Targets |
| :--- | :--- | :---: |
| **Multi-transport control** | MQTT, local ESP32 WebSocket, Bluetooth LE, and optional remote sync/auth bridges | Web &bull; Android &bull; iOS |
| **Persian RTL-first UI** | Accessible layout, custom themes & typography, reduced motion, and interactive 2D/3D spatial views | Web &bull; Android &bull; iOS |
| **Offline-first client** | Device-local owner login, browser/IndexedDB persistence, LAN WebSocket & BLE without internet | Web &bull; Android &bull; iOS |
| **On-device Persian voice** | Offline Vosk speech recognition with user-supplied models, foreground service & conversation guards | Android |
| **Native OTA delivery** | Capacitor 9 bundles updated directly from **published GitHub Releases** | Android &bull; iOS |

- **Offline-first auth:** See [`docs/OFFLINE-FIRST-AUTH.md`](docs/OFFLINE-FIRST-AUTH.md) for device-local login, offline fallback, and migration rules.
- **Persian voice setup:** See [`docs/VOICE-AI-GUIDE.md`](docs/VOICE-AI-GUIDE.md) for model setup, foreground service behavior, and troubleshooting (in Persian).

<details>
<summary><strong>Explore capability matrix</strong></summary>

- [x] Static web export (PWA) hosted on GitHub Pages
- [x] Device-local owner login & IndexedDB offline persistence
- [x] MQTT, LAN ESP32 WebSocket, and Bluetooth LE transports
- [x] Optional Cloudflare Worker sync and auth bridges
- [x] Interactive 2D/3D spatial dashboard views with reduced-motion support
- [x] On-device Persian voice control (Vosk on Android)
- [x] Dual-track release automation (`dashboard` / `native`)

</details>

---

## Architecture Overview

```mermaid
flowchart LR
  subgraph Client["Home Control Dashboard (Client)"]
    UI["Next.js App Router<br/>React 19 · Tailwind CSS 4"]
    State["Zustand + IndexedDB<br/>Offline-First Persistence"]
    WASM["Optional WASM<br/>Rust · AssemblyScript"]
    Voice["Vosk Voice Engine<br/>(Android On-Device)"]
    UI <--> State
    UI --> WASM
    Voice --> UI
  end

  subgraph Transports["Supported Transports"]
    MQTT["MQTT Broker"]
    WS["Local ESP32 WebSocket"]
    BLE["Bluetooth LE"]
    CF["Cloudflare Worker<br/>(Optional Sync/Auth)"]
  end

  State <--> MQTT
  State <--> WS
  State <--> BLE
  State -. optional .-> CF

  MQTT <--> Devices["Smart Home Devices"]
  WS <--> Devices
  BLE <--> Devices
```

### Repository layout

```text
Home-Control-Dashboard/
├── app/              # Next.js App Router pages, layout, metadata, PWA
├── features/         # Domain modules: auth, dashboard, IoT, lighting, settings
├── components/       # Shared UI primitives, charts, and motion components
├── lib/              # Persistence, hooks, audio handling, and platform bridges
├── rust/             # Optional Rust WebAssembly compute modules
├── assemblyscript/   # Optional AssemblyScript WebAssembly compute modules
├── tests/            # Node regression tests (tests/*.test.mjs)
├── scripts/          # Build, verification, and release helper scripts
├── tools/            # Custom lint and engineering tooling
└── docs/             # Protocols, architecture, safety boundaries, and ops guides
```

<p align="right"><a href="#readme-top">Back to top &uarr;</a></p>

---

## Quick Start

> [!TIP]
> Ensure you are running **Node.js 24** (CI toolchain), **Bun 1.5.0**, and a modern browser (Chrome/Edge 111+, Safari 16.4+, or Firefox 113+).

```sh
# 1. Install strictly from the committed lockfile
bun ci

# 2. (Optional) Override default settings
cp .env.example .env.local

# 3. Start the local development server
bun run dev
```

Open [`http://localhost:3000`](http://localhost:3000) in your browser.

| Task | Command |
| :--- | :--- |
| Preview production static export | `bun run build && bun run serve:static` |
| Clean generated output (`.next`, `out`, TS cache) | `bun run clean` |

<details>
<summary><strong>Environment variables</strong></summary>

Copy [`.env.example`](.env.example) to `.env.local` if you need non-default values:

| Variable | Default / Production | Description |
| :--- | :---: | :--- |
| `NEXT_PUBLIC_SITE_URL` | GitHub Pages URL | Canonical public base URL for non-default production hosting, including any deployment subpath and trailing slash. |
| `NEXT_PUBLIC_ENABLE_DEV_RESET` | `false` | Enables the destructive developer reset utility; keep `false` for production releases. |

> [!CAUTION]
> Never place secrets, API tokens, or signing material in `NEXT_PUBLIC_*` variables. Any variable with that prefix is embedded into client-side browser bundles.

</details>

<p align="right"><a href="#readme-top">Back to top &uarr;</a></p>

---

## Checks & Builds

Run the narrowest checks relevant to your change, or execute the full CI pipeline with `bun run verify:ci`:

| Command | Scope | Area |
| :--- | :--- | :---: |
| `bun run typecheck` | TypeScript checking (`tsc --noEmit`) | Types |
| `bun run lint` | Biome lint across `app`, `components`, `features`, and `lib` | Quality |
| `bun run lint:ox` | Oxlint checks, including architecture and anti-slop rules | Architecture |
| `bun run format:check` | Repository formatting contract | Style |
| `bun run test` | Node regression tests in `tests/*.test.mjs` | Tests |
| `bun run docs:check` | Canonical documentation links and release contracts | Docs |
| `bun run build` | Production build (including configured WASM & static export steps) | Build |

<details>
<summary><strong>Native mobile commands (Android &amp; iOS)</strong></summary>

```sh
# Android
bun run android:prepare
bun run android:sync

# iOS
bun run ios:prepare
bun run ios:sync
```

See [`docs/ANDROID-INSTALLATION.md`](docs/ANDROID-INSTALLATION.md) and [`docs/native/RELEASE-OPERATIONS.md`](docs/native/RELEASE-OPERATIONS.md) for signing, build prerequisites, and release steps.

</details>

<p align="right"><a href="#readme-top">Back to top &uarr;</a></p>

---

## Documentation

| Category | Guide | Purpose |
| :--- | :--- | :--- |
| **Architecture** | [`ARCHITECTURE.md`](ARCHITECTURE.md) | Module boundaries, runtime data flow, and task entry points |
| **Architecture** | [`docs/architecture/OVERVIEW.md`](docs/architecture/OVERVIEW.md) | Concise overview of current architecture and ownership |
| **Agents** | [`AGENTS.md`](AGENTS.md) | Engineering conventions, safety priority, and agent workflow |
| **Agents** | [`docs/AGENT-INSTRUCTIONS.md`](docs/AGENT-INSTRUCTIONS.md) | Canonical agent-facing doc and how adapters relate |
| **Design & Safety** | [`DESIGN.md`](DESIGN.md) | Persian RTL guidelines, visual system, and Android signing policy |
| **Design & Safety** | [`docs/AI-HARDWARE-ACTION-BOUNDARY.md`](docs/AI-HARDWARE-ACTION-BOUNDARY.md) | Physical-device safety and confirmation boundaries |
| **Testing** | [`docs/TESTING.md`](docs/TESTING.md) | Verification commands, check scope, and test safety rules |
| **Transports** | [`docs/BLE-TRANSPORT.md`](docs/BLE-TRANSPORT.md) | Bluetooth LE transport, protocol UUIDs, and permissions |
| **Transports** | [`docs/OFFLINE-FIRST-AUTH.md`](docs/OFFLINE-FIRST-AUTH.md) | Device-local login, offline fallback, and migration rules |
| **Voice** | [`docs/VOICE-AI-GUIDE.md`](docs/VOICE-AI-GUIDE.md) | Persian offline voice setup and troubleshooting (Persian) |
| **Mobile** | [`docs/ANDROID-INSTALLATION.md`](docs/ANDROID-INSTALLATION.md) | Android build and installation guide |
| **Mobile** | [`docs/native/RELEASE-OPERATIONS.md`](docs/native/RELEASE-OPERATIONS.md) | Native and OTA release operations |
| **Workflow** | [`CONTRIBUTING.md`](CONTRIBUTING.md) | Branching, PR workflow, and code boundaries |
| **Workflow** | [`VERSIONING.md`](VERSIONING.md) | Dual-track versioning (`dashboard` / `native`) and tag automation |
| **Workflow** | [`CHANGELOG.md`](CHANGELOG.md) | Release notes and change history for dashboard and native tracks |
| **Security** | [`SECURITY.md`](SECURITY.md) | Vulnerability repor`ing and credential handling |

<p align="right"><a href="#readme-top">Back to top &uarr;</a></p>

---

## Troubleshooting

<details>
<summary><strong>Devices show up offline</strong></summary>

Starting the dashboard alone does not configure MQTT, WebSocket, BLE, Cloudflare Worker, or ESP32 firmware. Check the selected transport, broker settings, and device firmware separately.

</details>

<details>
<summary><strong>Android rejects an APK update</strong></summary>

Official releases share one persistent signing certificate. Verify the file source and checksum instead of bypassing a signature conflict. See [`docs/ANDROID-INSTALLATION.md`](docs/ANDROID-INSTALLATION.md) and [`docs/ANDROID-RELEASE-SIGNING.md`](docs/ANDROID-RELEASE-SIGNING.md).

</details>

<details>
<summary><strong>Dependencies behave differently from CI</strong></summary>

Always install from the committed lockfile with `bun ci`. Do not mix package managers or hand-edit `bun.lock`.

</details>

<details>
<summary><strong>Checks fail after editing docs or UI</strong></summary>

Run the targeted checks in [`docs/TESTING.md`](docs/TESTING.md) and report exact output. For UI changes, verify RTL layout, keyboard navigation (e.g., <kbd>Tab</kbd>, <kbd>Enter</kbd>, <kbd>Esc</kbd>), responsive sizing, and reduced motion.

</details>

---

## Releases & Mobile Updates

<p align="center">
  <a href="https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/latest">
    <img src="docs/assets/readme/android-download.svg" alt="Download latest Android APK from GitHub Releases" width="100%" />
  </a>
</p>

> [!WARNING]
> The mobile updater **only** consumes **published GitHub Releases**. Tags, drafts, and workflow artifacts alone will not trigger client updates.

- Android updates must retain the persistent signing identity documented in [`DESIGN.md`](DESIGN.md) and [`docs/ANDROID-RELEASE-SIGNING.md`](docs/ANDROID-RELEASE-SIGNING.md).
- Product tags (`dashboard-vX.Y.Z` / `native-vX.Y.Z`) are managed automatically by release workflows; see [`VERSIONING.md`](VERSIONING.md).

---

## For AI/SI Coding Agents

- [ ] Read [`docs/AI-HARDWARE-ACTION-BOUNDARY.md`](docs/AI-HARDWARE-ACTION-BOUNDARY.md) before any device, protocol, relay, lock, HVAC, or live-action change.
- [ ] Follow [`AGENTS.md`](AGENTS.md) and [`.ai-architect/architecture-contract.yaml`](.ai-architect/architecture-contract.yaml).
- [ ] Treat [`AGENTS.md`](AGENTS.md) as the source of truth for workflow, boundaries, and reporting format.
- [ ] Keep live devices, brokers, and production credentials out of tests and previews, and report exact check results (including any skipped checks).

---

<div align="center">
  Released under the <a href="LICENSE"><strong>MIT License</strong></a> &bull; Built for Persian RTL smart homes.
</div>
