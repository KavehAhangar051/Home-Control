# Home-Control-Dashboard

A Persian RTL smart-home dashboard for the web (PWA) and native mobile apps (Capacitor Android & iOS). It connects to supported home devices through MQTT, local WebSocket, BLE, and configured service/platform bridges.

> **Client boundary:** This repository is the client application. Device firmware and external backend services live in separate repositories, and live hardware actions are governed by [`docs/AI-HARDWARE-ACTION-BOUNDARY.md`](docs/AI-HARDWARE-ACTION-BOUNDARY.md).

**Live Web App:** [kavehahangar051.github.io/Home-Control-Dashboard](https://kavehahangar051.github.io/Home-Control-Dashboard/) · **License:** [MIT](LICENSE)

## Key Capabilities

- **Multi-transport device control:** MQTT, local ESP32 WebSocket, BLE transport, and configured service bridges.
- **Persian RTL & adaptive UI:** Full right-to-left layout, accessible motion with reduced-motion support, ECharts analytics, and Three.js spatial views.
- **Offline voice intelligence:** On-device Persian voice commands, wake-word flow, and mobile speech integration.
- **Web + Native delivery:** Static-exported Next.js PWA and Capacitor 8 Android/iOS builds with Capgo OTA updates.
- **High-performance compute:** Optional Rust and AssemblyScript WebAssembly modules for heavy client workloads.

## Tech Stack & Repository Layout

Built with **Next.js 16 (App Router)**, **React 19**, **TypeScript**, **Tailwind CSS v4**, **Zustand**, **Motion**, **ECharts**, **Three.js**, and **Capacitor 8**.

| Area | Location |
| --- | --- |
| Next.js App Router, metadata, global styles, PWA | `app/` |
| Domain features: auth, dashboard, IoT, lighting, settings | `features/` |
| Shared UI, charts, and motion primitives | `components/` |
| Shared hooks, persistence, and platform bridges | `lib/` |
| Rust and AssemblyScript WebAssembly compute | `rust/`, `assemblyscript/` |
| Regression tests, scripts, and validation tooling | `tests/`, `scripts/`, `tools/` |
| Architecture, protocol, safety, and operations guides | `docs/` |

## Local Development

**Requirements:** Node.js 24 (CI toolchain), Bun 1.4.4, and a supported modern browser.

```sh
bun ci
bun run dev
```

Open `http://localhost:3000`.

### Environment Variables

Copy [`.env.example`](.env.example) to `.env.local` if needed. Never place secrets in browser-exposed `NEXT_PUBLIC_*` variables.

| Variable | Default | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | `localhost` (dev) / GitHub Pages (prod) | Canonical public base URL for non-default hosting (include subpath and trailing slash). |
| `NEXT_PUBLIC_ENABLE_DEV_RESET` | `false` | Enables destructive developer reset controls; keep `false` for production builds. |

## Scripts & Verification

| Command | Purpose |
| --- | --- |
| `bun run dev` | Start Next.js Turbopack dev server on port `3000` |
| `bun run build` | Compile WASM modules, build production export, and compress assets |
| `bun run serve:static` | Preview the compressed static production export locally |
| `bun run typecheck` | Run TypeScript type checking (`tsc --noEmit`) |
| `bun run lint` / `bun run lint:ox` | Run Biome and Oxlint checks |
| `bun run format:check` | Verify Biome formatting |
| `bun run test` | Run Node-based regression and contract tests (`tests/*.test.mjs`) |
| `bun run knip:check` | Audit unused files, exports, dependencies, and import cycles |
| `bun run docs:check` | Validate documentation contracts and relative links |
| `bun run check` | Run version validation plus full CI verification suite (`verify:ci`) |

See [`docs/TESTING.md`](docs/TESTING.md) for check scope and test conventions.

## Mobile Builds & Releases

Prepare and sync Capacitor native platforms with `bun run android:prepare`, `bun run android:sync`, `bun run android:debug-apk`, `bun run ios:prepare`, and `bun run ios:sync`. See [`docs/ANDROID-INSTALLATION.md`](docs/ANDROID-INSTALLATION.md) and [`docs/native/RELEASE-OPERATIONS.md`](docs/native/RELEASE-OPERATIONS.md) for full native build and release workflows.

- **Update channel:** The mobile updater consumes **published GitHub Releases**; tags, drafts, and workflow artifacts alone are not update channels.
- **Signing policy:** Android updates must retain the persistent signing identity documented in [`DESIGN.md`](DESIGN.md) and [`docs/ANDROID-RELEASE-SIGNING.md`](docs/ANDROID-RELEASE-SIGNING.md).
- **Release automation:** Dashboard (`dashboard-v*`) and native (`native-v*`) tags are coordinated via the parent repository workflow; see [`VERSIONING.md`](VERSIONING.md).

## Documentation

| Topic | Reference |
| --- | --- |
| Architecture & module boundaries | [`ARCHITECTURE.md`](ARCHITECTURE.md), [`docs/architecture/INDEX.md`](docs/architecture/INDEX.md) |
| Contributor & AI agent rules | [`AGENTS.md`](AGENTS.md), [`CONTRIBUTING.md`](CONTRIBUTING.md) |
| Visual system & Persian RTL | [`DESIGN.md`](DESIGN.md) |
| Safety & security | [`docs/AI-HARDWARE-ACTION-BOUNDARY.md`](docs/AI-HARDWARE-ACTION-BOUNDARY.md), [`SECURITY.md`](SECURITY.md), [`docs/security/THREAT-MODEL.md`](docs/security/THREAT-MODEL.md) |
| Protocols & capabilities | [`docs/websocket-protocol-esp32.md`](docs/websocket-protocol-esp32.md), [`docs/BLE-TRANSPORT.md`](docs/BLE-TRANSPORT.md), [`docs/VOICE-AI-GUIDE.md`](docs/VOICE-AI-GUIDE.md) |
| Releases & history | [`VERSIONING.md`](VERSIONING.md), [`CHANGELOG.md`](CHANGELOG.md), [`docs/native/RELEASE-OPERATIONS.md`](docs/native/RELEASE-OPERATIONS.md) |

## Ecosystem

- [`Home-Control`](https://github.com/KavehAhangar051/Home-Control) — Parent workspace and release orchestration
- [`Home-Control-Hardwar-Codes`](https://github.com/KavehAhangar051/Home-Control-Hardwar-Codes) — Device firmware and hardware code
- [`Home-Control-DB`](https://github.com/KavehAhangar051/Home-Control-DB) — Database and backend schema

## License

Released under the [MIT License](LICENSE).
