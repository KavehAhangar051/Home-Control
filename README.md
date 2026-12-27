<div align="center">

# Home Control Dashboard

**A Persian (RTL-first) smart-home client for web and mobile.**  
Control supported devices over MQTT, local ESP32 WebSocket, Bluetooth LE, or optional remote sync bridges — built to stay fast, accessible, and offline-capable.

<p>
  <a href="https://kavehahangar051.github.io/Home-Control-Dashboard/">
    <img src="https://img.shields.io/badge/Live_Demo-GitHub_Pages-0F172A?style=for-the-badge&logo=githubpages&logoColor=white" alt="Live Demo" />
  </a>
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/License-MIT-2563EB?style=for-the-badge" alt="MIT License" />
  </a>
  <img src="https://img.shields.io/badge/RTL-Persian_First-059669?style=for-the-badge" alt="Persian RTL-first" />
</p>

<p>
  <img src="https://img.shields.io/badge/Next.js-App_Router-000000?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js" />
  <img src="https://img.shields.io/badge/React-19-20232A?style=flat-square&logo=react&logoColor=61DAFB" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-Strict-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-4-0F172A?style=flat-square&logo=tailwindcss&logoColor=38BDF8" alt="Tailwind CSS 4" />
  <img src="https://img.shields.io/badge/Capacitor-8-119EFF?style=flat-square&logo=capacitor&logoColor=white" alt="Capacitor 8" />
  <img src="https://img.shields.io/badge/Bun-1.5.0-FBF0DF?style=flat-square&logo=bun&logoColor=000000" alt="Bun 1.5.0" />
</p>

<p>
  <a href="#features">Features</a> &bull;
  <a href="#quick-start">Quick Start</a> &bull;
  <a href="#tech-stack--layout">Architecture</a> &bull;
  <a href="#checks--builds">Checks &amp; Builds</a> &bull;
  <a href="#documentation">Docs</a> &bull;
  <a href="#for-aisi-coding-agents">Agents</a>
</p>

</div>

---

> **Scope note:** This repository contains only the client application. Device firmware, MQTT brokers, and external backend services live in separate systems.  
> **AI/SI coding agents:** Start with [`AGENTS.md`](AGENTS.md) before making changes.

---

## Features

| Capability | Details |
| :--- | :--- |
| **Multi-transport control** | Connects to supported devices via **MQTT**, direct local **ESP32 WebSocket**, **Bluetooth LE**, and optional remote sync/auth bridges. |
| **Persian RTL from day one** | Built RTL-first with accessible layouts, customizable themes and typography, reduced-motion support, and interactive 2D/3D spatial views. |
| **Offline-first client** | Device-local owner login, browser/IndexedDB persistence, and LAN WebSocket or BLE control continue working without internet access. Optional Cloudflare Worker sync. See [`docs/OFFLINE-FIRST-AUTH.md`](docs/OFFLINE-FIRST-AUTH.md). |
| **On-device Persian voice** | Offline Vosk speech recognition on Android with user-supplied models, an optional always-on foreground service, and conversation guards. See [`docs/VOICE-AI-GUIDE.md`](docs/VOICE-AI-GUIDE.md). |
| **Web & native delivery** | Static web export (PWA) plus **Capacitor 8** Android and iOS apps with OTA bundle updates backed by **published GitHub Releases**. |

---

## Quick Start

**Prerequisites:** **Node.js 24** (matching CI), **Bun 1.5.0**, and a modern browser (Chrome/Edge 111+, Safari 16.4+, or Firefox 113+).

```sh
bun ci
cp .env.example .env.local   # optional: override default settings
bun run dev
```

Open `http://localhost:3000` in your browser.

| Action | Command |
| :--- | :--- |
| Preview production static export | `bun run build && bun run serve:static` |
| Remove generated build caches (`.next`, `out`, TS cache) | `bun run clean` |

<details>
<summary><strong>Environment variables</strong></summary>

<br />

Copy [`.env.example`](.env.example) to `.env.local` if you need non-default values:

| Variable | Description |
| :--- | :--- |
| `NEXT_PUBLIC_SITE_URL` | Canonical public base URL for non-default production hosting, including any deployment subpath and trailing slash (defaults to GitHub Pages in production). |
| `NEXT_PUBLIC_ENABLE_DEV_RESET` | Enables the destructive developer reset helper. Keep this `false` in production builds. |

> **Security:** Never store secrets, API tokens, or signing material in `NEXT_PUBLIC_*` variables — anything with that prefix is exposed to the browser.

</details>

---

## Tech Stack & Layout

Built with **Next.js (App Router)**, **React 19**, **TypeScript**, **Tailwind CSS 4**, **Zustand**, **Capacitor 8**, and optional **Rust / AssemblyScript** WebAssembly modules.

| Directory | Purpose |
| :--- | :--- |
| `app/` | Next.js App Router pages, layout, metadata, and PWA setup |
| `features/` | Domain modules: auth, dashboard, IoT, lighting, and settings |
| `components/` | Shared UI components, charts, and motion primitives |
| `lib/` | Persistence, hooks, audio handling, and platform bridges |
| `rust/`, `assemblyscript/` | Optional WebAssembly compute modules |
| `tests/`, `scripts/`, `tools/` | Regression tests, build scripts, and lint tooling |
| `docs/` | Architecture notes, protocol guides, safety rules, and operations |

---

## Checks & Builds

Run the narrowest checks relevant to your change, or run the full CI suite with `bun run verify:ci`:

| Command | Scope |
| :--- | :--- |
| `bun run typecheck` | TypeScript checking (`tsc --noEmit`) |
| `bun run lint` | Biome lint across `app`, `components`, `features`, and `lib` |
| `bun run lint:ox` | Oxlint checks, including architecture and anti-slop rules |
| `bun run format:check` | Formatting contract check |
| `bun run test` | Node regression tests in `tests/*.test.mjs` |
| `bun run docs:check` | Canonical documentation links and release contracts |
| `bun run build` | Production build (including configured WASM and static export steps) |

For Android and iOS native preparation and sync (`bun run android:prepare`, `bun run android:sync`, `bun run ios:prepare`, `bun run ios:sync`), see [`docs/ANDROID-INSTALLATION.md`](docs/ANDROID-INSTALLATION.md) and [`docs/native/RELEASE-OPERATIONS.md`](docs/native/RELEASE-OPERATIONS.md).

---

## Documentation

| Guide | What it covers |
| :--- | :--- |
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | Module boundaries, runtime data flow, and task entry points |
| [`docs/architecture/OVERVIEW.md`](docs/architecture/OVERVIEW.md) | Concise overview of current architecture and ownership |
| [`AGENTS.md`](AGENTS.md) | Engineering conventions, safety priority, and agent workflow |
| [`docs/AGENT-INSTRUCTIONS.md`](docs/AGENT-INSTRUCTIONS.md) | Canonical agent-facing guide and how adapters relate |
| [`DESIGN.md`](DESIGN.md) | Persian RTL guidelines, visual system, and Android signing policy |
| [`docs/AI-HARDWARE-ACTION-BOUNDARY.md`](docs/AI-HARDWARE-ACTION-BOUNDARY.md) | Physical-device safety and confirmation boundaries |
| [`docs/TESTING.md`](docs/TESTING.md) | Verification commands, check scope, and test safety rules |
| [`docs/BLE-TRANSPORT.md`](docs/BLE-TRANSPORT.md) | Bluetooth LE transport, protocol UUIDs, and permissions |
| [`docs/OFFLINE-FIRST-AUTH.md`](docs/OFFLINE-FIRST-AUTH.md) | Device-local login, offline fallback, and migration rules |
| [`docs/VOICE-AI-GUIDE.md`](docs/VOICE-AI-GUIDE.md) | Offline Persian voice setup and troubleshooting (Persian) |
| [`docs/ANDROID-INSTALLATION.md`](docs/ANDROID-INSTALLATION.md) | Android build and installation guide |
| [`docs/native/RELEASE-OPERATIONS.md`](docs/native/RELEASE-OPERATIONS.md) | Native and OTA release operations |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | Branching, PR workflow, and code boundaries |
| [`VERSIONING.md`](VERSIONING.md) | Dual-track versioning (`dashboard` / `native`) and tag automation |
| [`SECURITY.md`](SECURITY.md) | Vulnerability reporting and credential handling |

---

## Troubleshooting

<details>
<summary><strong>Devices show up offline</strong></summary>
<br />
Starting the dashboard alone does not configure MQTT, WebSocket, BLE, Cloudflare Worker, or ESP32 firmware. Check the selected transport, broker settings, and firmware separately.
</details>

<details>
<summary><strong>Android rejects an APK update</strong></summary>
<br />
Official releases share one persistent signing certificate. Verify the file source and checksum instead of bypassing a signature conflict. See [`docs/ANDROID-INSTALLATION.md`](docs/ANDROID-INSTALLATION.md) and [`docs/ANDROID-RELEASE-SIGNING.md`](docs/ANDROID-RELEASE-SIGNING.md).
</details>

<details>
<summary><strong>Dependencies behave differently from CI</strong></summary>
<br />
Always install from the committed lockfile with <code>bun ci</code>. Do not mix package managers or hand-edit <code>bun.lock</code>.
</details>

<details>
<summary><strong>Checks fail after changing docs or UI</strong></summary>
<br />
Run the narrow checks in [`docs/TESTING.md`](docs/TESTING.md) and report exact output. For UI changes, verify RTL layout, keyboard navigation, responsive sizing, and reduced motion.
</details>

---

## Releases & Mobile Updater

- The mobile updater only consumes **published GitHub Releases** — tags, drafts, and workflow artifacts alone will not trigger updates.
- Android updates must retain the persistent signing identity documented in [`DESIGN.md`](DESIGN.md) and [`docs/ANDROID-RELEASE-SIGNING.md`](docs/ANDROID-RELEASE-SIGNING.md).
- Product tags (`dashboard-vX.Y.Z` / `native-vX.Y.Z`) are managed by release automation; see [`VERSIONING.md`](VERSIONING.md).

---

## For AI/SI Coding Agents

1. Read [`docs/AI-HARDWARE-ACTION-BOUNDARY.md`](docs/AI-HARDWARE-ACTION-BOUNDARY.md) before modifying any device, protocol, relay, lock, HVAC, or live-action code.
2. Follow [`AGENTS.md`](AGENTS.md) and [`.ai-architect/architecture-contract.yaml`](.ai-architect/architecture-contract.yaml).
3. Treat [`AGENTS.md`](AGENTS.md) as the source of truth for workflow, boundaries, and reporting format.
4. Never use live devices, brokers, or production credentials in tests or previews. Report exact check results and note any skipped checks.

---

<div align="center">
  Licensed under the <a href="LICENSE"><strong>MIT License</strong></a>.
</div>
