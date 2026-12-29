<div align="center">

<a id="readme-top"></a>

<p>
  <img src="public/icons/pwa-192x192.png" alt="Home Control Dashboard icon" width="88" height="88" />
</p>

# Home Control Dashboard

**Persian (RTL-first) smart-home client for web, Android, and iOS — fast, accessible, and offline-capable.**

<p>
  <a href="https://kavehahangar051.github.io/Home-Control-Dashboard/">
    <img src="https://img.shields.io/badge/Live_Demo-GitHub_Pages-0F172A?style=for-the-badge&logo=githubpages&logoColor=white" alt="Live Demo" />
  </a>
  <a href="https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/latest">
    <img src="https://img.shields.io/github/v/release/KavehAhangar051/Home-Control-Dashboard?style=for-the-badge&label=Release&color=1E293B" alt="Latest GitHub Release" />
  </a>
  <img src="https://img.shields.io/badge/RTL-Persian_First-059669?style=for-the-badge" alt="Persian RTL-First" />
  <img src="https://img.shields.io/badge/Mode-Offline_First-7C3AED?style=for-the-badge" alt="Offline-First" />
</p>

<p>
  <img src="https://img.shields.io/badge/Next.js-15.3-000000?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 15.3" />
  <img src="https://img.shields.io/badge/React-19.1-20232A?style=flat-square&logo=react&logoColor=61DAFB" alt="React 19.1" />
  <img src="https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 5.8" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-4.1-0F172A?style=flat-square&logo=tailwindcss&logoColor=38BDF8" alt="Tailwind CSS 4.1" />
  <img src="https://img.shields.io/badge/Capacitor-9-119EFF?style=flat-square&logo=capacitor&logoColor=white" alt="Capacitor 9" />
  <img src="https://img.shields.io/badge/WASM-Rust_%2F_AssemblyScript-654FF0?style=flat-square&logo=webassembly&logoColor=white" alt="WebAssembly" />
  <img src="https://img.shields.io/badge/Bun-Lockfile-FBF0DF?style=flat-square&logo=bun&logoColor=000000" alt="Bun" />
  <img src="https://img.shields.io/badge/Node.js-24-339933?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node.js 24" />
</p>

<p>
  <a href="#get-started-in-60-seconds">Get Started</a> &bull;
  <a href="#highlights">Highlights</a> &bull;
  <a href="#architecture">Architecture</a> &bull;
  <a href="#ai-first-engineering">Engineering</a> &bull;
  <a href="#releases">Releases</a> &bull;
  <a href="#quick-start">Quick Start</a>
</p>

</div>

---

<details>
<summary>خلاصه به فارسی</summary>

<div dir="rtl">

**Home Control Dashboard** یک کلاینت هوشمندسازی منزل فارسی (راست‌به‌چپ) برای وب (PWA)، اندروید و iOS است که به‌صورت **آفلاین‌محور** کار می‌کند.  
این برنامه امکان پایش و کنترل تجهیزات خانه را از طریق **MQTT**، **WebSocket محلی ESP32**، **Bluetooth LE** و در صورت نیاز پل همگام‌سازی ابری فراهم می‌کند.  
در اندروید از فرمان صوتی فارسی روی دستگاه (Vosk) پشتیبانی می‌شود و به‌روزرسانی نسخه‌های موبایل نیز مستقیماً از **انتشارهای رسمی GitHub Releases** انجام می‌گیرد.  
این مخزن فقط شامل **اپلیکیشن کلاینت** است؛ فریمور دستگاه‌ها، بروکرها و سرویس‌های بک‌اند به‌صورت جداگانه نگهداری می‌شوند.

</div>

</details>

> [!NOTE]
> This repository contains **only the client application** (current `dashboard` and `native` versions are tracked in [`version.json`](version.json) and [GitHub Releases](https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/latest)). Device firmware, MQTT brokers, and external backend services are maintained separately.

## Get Started in 60 Seconds

1. **Open the live Web/PWA:** Launch [Home Control Dashboard on GitHub Pages](https://kavehahangar051.github.io/Home-Control-Dashboard/) in any modern browser.
2. **Install on Android:** Download the latest signed APK from **published GitHub Releases** at [releases/latest](https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/latest).
3. **Run locally:** Clone the repo and start the dev server:

```sh
bun install && bun dev
```

<p align="right"><a href="#readme-top">Back to top &uarr;</a></p>

---

## Highlights

| Capability | What It Does | Targets |
| :--- | :--- | :---: |
| **Multi-Transport Control** | MQTT, local ESP32 WebSocket, Bluetooth LE, and optional remote sync bridges | Web &bull; Android &bull; iOS |
| **Persian RTL-First UI** | Accessible layout, custom themes & typography, reduced motion, and 2D/3D spatial views | Web &bull; Android &bull; iOS |
| **Offline-First Client** | Device-local owner login, IndexedDB persistence, LAN WebSocket & BLE without internet | Web &bull; Android &bull; iOS |
| **On-Device Voice** | Offline Vosk Persian speech recognition with foreground service & conversation guards | Android |
| **Native OTA Delivery** | Capacitor 9 bundles updated directly from **published GitHub Releases** | Android &bull; iOS |

<p align="right"><a href="#readme-top">Back to top &uarr;</a></p>

---

## Architecture

```mermaid
flowchart LR
  subgraph UI["Dashboard UI (app/ & features/*)"]
    Pages["Next.js 15 App Router<br/>React 19 · Tailwind CSS 4"]
    Modules["features/<br/>auth · dashboard · easy-setup<br/>iot · lighting · settings · design-specs"]
    Pages --> Modules
  end

  subgraph Core["State & Compute"]
    State["Zustand + IndexedDB<br/>Offline-First Persistence"]
    WASM["Optional WASM<br/>rust/canvas-engine · assemblyscript/sensor-stats"]
    Voice["On-Device Vosk Voice<br/>(Android)"]
  end

  subgraph Transports["IoT & Remote Transports"]
    MQTT["MQTT Broker"]
    WS["Local ESP32 WebSocket"]
    BLE["Bluetooth LE<br/>(@capacitor-community/bluetooth-le)"]
    CF["Cloudflare Worker<br/>(Optional Sync / Auth)"]
  end

  subgraph Targets["Delivery Targets"]
    PWA["Web PWA<br/>(GitHub Pages)"]
    Native["Capacitor 9 App<br/>(Android & iOS Releases)"]
  end

  Modules <--> State
  Modules --> WASM
  Voice --> Modules

  State <--> MQTT
  State <--> WS
  State <--> BLE
  State -. optional .-> CF

  MQTT <--> Devices["Smart Home Devices"]
  WS <--> Devices
  BLE <--> Devices

  UI --> PWA
  UI --> Native
```

<details>
<summary><strong>Full repository layout</strong></summary>

```text
Home-Control-Dashboard/
├── app/                   # Next.js App Router pages, layout, metadata, PWA
├── features/              # Domain modules: auth, dashboard, design-specs, easy-setup, iot, lighting, settings
├── components/            # Shared UI primitives, charts, and motion components
├── lib/                   # Persistence, hooks, audio handling, and platform bridges
├── styles/                # Global CSS helpers and view-transition styles
├── public/                # Static assets, fonts, icons, service worker, and WASM artifacts
├── rust/canvas-engine/    # Optional Rust WebAssembly compute engine
├── assemblyscript/        # Optional AssemblyScript WebAssembly module (sensor-stats.ts)
├── fire/                  # Safety and render-bounds definitions (iot_safety.fire, render_bounds.fire)
├── benchmarks/            # Performance benchmark scripts (*.bench.mjs)
├── scripts/               # Build, WASM, native preparation, and release helper scripts
├── tools/oxlint/          # Custom oxlint rules (including anti-slop/)
├── AGENTS.md              # Engineering conventions and AI assistant guide (Persian)
├── VERSIONING.md          # Dual-track versioning (dashboard / native) and tag automation
├── package.json           # App manifest, dependencies, and npm/bun scripts
├── version.json           # Dual-track versions (dashboard & native)
└── .env.example           # Public environment variable template
```

</details>

<p align="right"><a href="#readme-top">Back to top &uarr;</a></p>

---

## AI-First Engineering

The repository is structured for predictable human and agent collaboration:

- **Explicit domain boundaries:** Feature code is isolated under `features/` (`auth`, `dashboard`, `design-specs`, `easy-setup`, `iot`, `lighting`, `settings`), with shared UI in `components/` and platform/persistence bridges in `lib/`.
- **Deterministic checks:** Core workflows run through the five verified scripts in [`package.json`](package.json) (`dev`, `build`, `start`, `lint`, `typecheck`), complemented by custom lint rules in `tools/oxlint/` and standalone checks in `scripts/`.
- **Root guides on `main`:**
  - [`AGENTS.md`](AGENTS.md) — Engineering conventions and AI assistant workflow guide (Persian).
  - [`VERSIONING.md`](VERSIONING.md) — Dual-track versioning (`dashboard-vX.Y.Z` / `native-vX.Y.Z`) and release automation.

> [!IMPORTANT]
> **AI coding agents:** Read [`AGENTS.md`](AGENTS.md) before modifying repository code. Keep live devices, brokers, and production credentials out of tests and previews, and report exact check output.

<details>
<summary><strong>Standalone helper scripts (<code>scripts/</code> &amp; <code>tools/</code>)</strong></summary>

| Group | Verified Files | Purpose |
| :--- | :--- | :--- |
| **WASM Builds** | `scripts/build-canvas-wasm.mjs`, `scripts/build-assemblyscript-wasm.mjs`, `scripts/build-fire-wasm.mjs` | Compile optional WebAssembly engines |
| **Native Prep** | `scripts/prepare-android.mjs`, `scripts/prepare-ios.mjs`, `scripts/install-capacitor-platform.mjs`, `scripts/configure-android-signing.mjs`, `scripts/stamp-android-version.mjs`, `scripts/verify-native-web-assets.mjs` | Capacitor platform setup, signing, and versioning |
| **OTA & Releases** | `scripts/package-ota-delta.mjs`, `scripts/verify-ota-bundle.py`, `scripts/analyze-apk-size.mjs`, `scripts/cleanup-github-releases.mjs`, `scripts/validate-release-history.mjs` | Bundle verification, delta packaging, and release tooling |
| **Checks & Quality** | `scripts/check-format.mjs`, `scripts/check-module-resolution-collisions.mjs`, `scripts/check-track-version-bump.mjs`, `scripts/validate-version.mjs`, `scripts/validate-icon-packs.mjs`, `scripts/validate-doc-links.mjs` | Formatting, version, icon, and doc checks |
| **Export & Serve** | `scripts/compress-export.mjs`, `scripts/serve-compressed.mjs` | Static export compression and local preview |
| **Lint Tooling** | `tools/oxlint/` (`anti-slop/`) | Custom oxlint rules |

</details>

<p align="right"><a href="#readme-top">Back to top &uarr;</a></p>

---

## Releases

> [!TIP]
> **Android APK & Mobile Updates:** Download the latest signed build from [GitHub Releases](https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/latest).
> The mobile updater **only** consumes **published GitHub Releases** — tags, drafts, and workflow artifacts alone will not trigger client updates.

- Official Android releases share a persistent signing certificate; verify source and checksum rather than bypassing a signature mismatch.
- Product tags (`dashboard-vX.Y.Z` / `native-vX.Y.Z`) are managed by release workflows; see [`VERSIONING.md`](VERSIONING.md).

<p align="right"><a href="#readme-top">Back to top &uarr;</a></p>

---

## Quick Start

<details>
<summary><strong>Local setup, environment variables &amp; verification commands</strong></summary>

Install dependencies from the committed lockfile using **Bun** (CI uses **Node.js 24**):

```sh
# 1. Install dependencies strictly from bun.lock
bun ci

# 2. (Optional) Override default public settings
cp .env.example .env.local

# 3. Start local dev server at http://localhost:3000
bun run dev
```

| Command | Action |
| :--- | :--- |
| `bun run dev` | Start Next.js dev server on port 3000 (`0.0.0.0`) |
| `bun run typecheck` | Run TypeScript type checking (`tsc --noEmit`) |
| `bun run lint` | Run ESLint checks (`next lint`) |
| `bun run build` | Create production build (`next build`) |
| `bun run start` | Start production server on port 3000 (`0.0.0.0`) |

**Environment variables** (from [`.env.example`](.env.example)):

| Variable | Default / Production | Description |
| :--- | :---: | :--- |
| `NEXT_PUBLIC_SITE_URL` | GitHub Pages URL | Canonical public base URL for non-default hosting (including subpath and trailing slash). |
| `NEXT_PUBLIC_ENABLE_DEV_RESET` | `false` | Enables the destructive developer reset utility; keep `false` for production. |

> [!CAUTION]
> Never store secrets, API tokens, or signing material in `NEXT_PUBLIC_*` variables — they are embedded directly into client-side bundles.

</details>

---

<div align="center">
  Built for Persian RTL smart homes.
</div>
