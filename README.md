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
> **AI/SI coding agents:** Read [`AGENTS.md`](AGENTS.md) before modifying repository code.

---

## Features

| Capability | Highlights | Supported Targets |
| :--- | :--- | :---: |
| **Multi-transport control** | MQTT, local ESP32 WebSocket, Bluetooth LE, and optional remote sync/auth bridges | Web &bull; Android &bull; iOS |
| **Persian RTL-first UI** | Accessible layout, custom themes & typography, reduced motion, and interactive 2D/3D spatial views | Web &bull; Android &bull; iOS |
| **Offline-first client** | Device-local owner login, browser/IndexedDB persistence, LAN WebSocket & BLE without internet | Web &bull; Android &bull; iOS |
| **On-device Persian voice** | Offline Vosk speech recognition with user-supplied models, foreground service & conversation guards | Android |
| **Native OTA delivery** | Capacitor 9 bundles updated directly from **published GitHub Releases** | Android &bull; iOS |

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
├── features/         # Domain modules: auth, dashboard, design-specs, easy-setup, iot, lighting, settings
├── components/       # Shared UI primitives, charts, and motion components
├── lib/              # Persistence, hooks, audio handling, and platform bridges
├── styles/           # Global CSS helpers and view-transition styles
├── public/           # Static assets, fonts, icons, service worker, and WASM artifacts
├── rust/             # Optional Rust WebAssembly compute engine (canvas-engine)
├── assemblyscript/   # Optional AssemblyScript WebAssembly compute module (sensor-stats)
├── fire/             # Safety and render-bounds definitions
├── benchmarks/       # Performance benchmark scripts
├── scripts/          # Build, WASM, native preparation, and release helper scripts
└── tools/            # Custom oxlint tooling
```

<p align="right"><a href="#readme-top">Back to top &uarr;</a></p>

---

## Quick Start

> [!TIP]
> Ensure you are running **Node.js 24** (CI toolchain), **Bun 1.5.0**, and a modern browser (Chrome/Edge 111+, Safari 16.4+, or Firefox 113+).

```sh
# 1. Install dependencies from the committed lockfile
bun ci

# 2. (Optional) Override default settings
cp .env.example .env.local

# 3. Start the local development server
bun run dev
```

Open [`http://localhost:3000`](http://localhost:3000) in your browser.

| Task | Command |
| :--- | :--- |
| Build production bundle | `bun run build` |
| Start production server | `bun run start` |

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

Run the scripts defined in [`package.json`](package.json):

| Command | Scope | Area |
| :--- | :--- | :---: |
| `bun run dev` | Local Next.js dev server on port 3000 | Dev |
| `bun run typecheck` | TypeScript checking (`tsc --noEmit`) | Types |
| `bun run lint` | Next.js ESLint checks (`next lint`) | Quality |
| `bun run build` | Production build (`next build`) | Build |
| `bun run start` | Start production server on port 3000 | Serve |

<details>
<summary><strong>Helper scripts (native &amp; maintenance)</strong></summary>

Standalone Node.js/Python helpers under `scripts/` include:

- `scripts/prepare-android.mjs` and `scripts/prepare-ios.mjs` — native platform preparation
- `scripts/check-format.mjs` — repository formatting check
- `scripts/validate-version.mjs` — version consistency check
- `scripts/validate-doc-links.mjs` — documentation link check

</details>

<p align="right"><a href="#readme-top">Back to top &uarr;</a></p>

---

## Documentation

| Category | Guide | Purpose |
| :--- | :--- | :--- |
| **Agents** | [`AGENTS.md`](AGENTS.md) | Engineering conventions and AI assistant workflow guide (Persian) |
| **Workflow** | [`VERSIONING.md`](VERSIONING.md) | Dual-track versioning (`dashboard` / `native`) and tag automation |

<p align="right"><a href="#readme-top">Back to top &uarr;</a></p>

---

## Troubleshooting

<details>
<summary><strong>Devices show up offline</strong></summary>

Starting the dashboard alone does not configure MQTT, WebSocket, BLE, Cloudflare Worker, or ESP32 firmware. Check the selected transport, broker settings, and device firmware separately.

</details>

<details>
<summary><strong>Android rejects an APK update</strong></summary>

Official releases share one persistent signing certificate. Verify the file source and checksum instead of bypassing a signature conflict.

</details>

<details>
<summary><strong>Dependencies behave differently from CI</strong></summary>

Always install from the committed lockfile with `bun ci`. Do not mix package managers or hand-edit `bun.lock`.

</details>

<details>
<summary><strong>Checks fail after editing code or UI</strong></summary>

Run `bun run typecheck`, `bun run lint`, and `bun run build`, and report exact output. For UI changes, verify RTL layout, keyboard navigation (e.g., <kbd>Tab</kbd>, <kbd>Enter</kbd>, <kbd>Esc</kbd>), responsive sizing, and reduced motion.

</details>

---

## Releases & Mobile Updates

Download the latest Android APK from [GitHub Releases](https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/latest).

> [!WARNING]
> The mobile updater **only** consumes **published GitHub Releases**. Tags, drafts, and workflow artifacts alone will not trigger client updates.

- Product tags (`dashboard-vX.Y.Z` / `native-vX.Y.Z`) are managed automatically by release workflows; see [`VERSIONING.md`](VERSIONING.md).

---

## For AI/SI Coding Agents

- [ ] Read [`AGENTS.md`](AGENTS.md) before modifying repository code.
- [ ] Keep live devices, brokers, and production credentials out of tests and previews, and report exact check results (including any skipped checks).

---

<div align="center">
  Built for Persian RTL smart homes.
</div>
