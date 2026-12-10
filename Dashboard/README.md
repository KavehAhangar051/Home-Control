# Home Control Dashboard

[![Deploy to GitHub Pages](https://github.com/KavehAhangar051/Home-Control-Dashboard/actions/workflows/deploy-pages.yml/badge.svg?branch=main)](https://github.com/KavehAhangar051/Home-Control-Dashboard/actions/workflows/deploy-pages.yml)
[![CodeQL](https://github.com/KavehAhangar051/Home-Control-Dashboard/actions/workflows/codeql.yml/badge.svg?branch=main)](https://github.com/KavehAhangar051/Home-Control-Dashboard/actions/workflows/codeql.yml)
[![CodSpeed](https://github.com/KavehAhangar051/Home-Control-Dashboard/actions/workflows/codspeed.yml/badge.svg?branch=main)](https://github.com/KavehAhangar051/Home-Control-Dashboard/actions/workflows/codspeed.yml)
[![Version policy](https://github.com/KavehAhangar051/Home-Control-Dashboard/actions/workflows/version-policy.yml/badge.svg?branch=main)](https://github.com/KavehAhangar051/Home-Control-Dashboard/actions/workflows/version-policy.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-4183c4.svg)](LICENSE)

A browser-based dashboard for monitoring, configuring, and controlling ESP32 home-automation devices. It combines modular React workspaces with MQTT/WebSocket communication, Cloudflare-backed configuration sync, installable PWA support, and a Capacitor Android application.

> Device availability depends on ESP32 firmware, network connectivity, broker/socket configuration, and browser security policies.

![Source-derived preview of the Home Control Dashboard](docs/assets/readme/dashboard-overview.svg)

## Quick links

- **Live dashboard:** [KavehAhangar051.github.io/Home-Control-Dashboard](https://KavehAhangar051.github.io/Home-Control-Dashboard/)
- **Android download:** [Download the official APK](https://KavehAhangar051.github.io/Home-Control-Dashboard/download/)
- **Releases:** [GitHub Releases](https://github.com/KavehAhangar051/Home-Control-Dashboard/releases)
- **Architecture:** [ARCHITECTURE.md](ARCHITECTURE.md)
- **Sensor analytics design:** [docs/architecture/sensor-analytics.md](docs/architecture/sensor-analytics.md)
- **Contributing:** [CONTRIBUTING.md](CONTRIBUTING.md)
- **Security:** [SECURITY.md](SECURITY.md)
- **Changelog:** [CHANGELOG.md](CHANGELOG.md)

## Features

### Dashboard workspaces

- **Grid:** structured device-control dashboard.
- **Trellis:** flexible card and panel composition.
- **Canvas:** infinite workspace with draggable device nodes and groups.
- **Spatial:** WebGL-powered 3D workspace built with Three.js.
- **Workflows:** node-based automation editor and evaluator.

### Connectivity and experience

- MQTT communication over WebSocket and direct local WebSocket transport.
- Cloudflare Worker/KV configuration synchronisation.
- Immediate optimistic digital and analogue pin updates with live ESP32 telemetry synchronization.
- Rule-based automation with analog range conditions, multi-condition custom buttons, and hardware-condition action parity.
- LM35 temperature presentation for supported analog-input segments.
- Sensor analytics workspace with locally retained 24-hour trends, selectable time windows, and live sensor statistics.
- Voice-command recognition and semantic matching for dashboard actions.
- Responsive RTL interface with configurable appearance and motion.
- Static GitHub Pages export, mobile PWA, and Capacitor Android app.
- User-triggered web-asset OTA updates from verified GitHub Releases.

## Technology stack

| Area | Technology |
| --- | --- |
| Framework | Next.js 16 App Router, React 19, TypeScript |
| Styling and state | Tailwind CSS 4, Zustand 5 |
| Device transport | MQTT.js and native WebSocket |
| Interaction | Motion, dnd-kit, Animate UI, Base UI |
| Advanced workspaces | Trellis and Three.js |
| Android | Capacitor 8 and Capacitor Updater 8 |
| Tooling | Bun, Biome, Oxlint, Knip |
| Testing/performance | `node:test`, Tinybench, CodSpeed |
| Hosting | GitHub Pages static export |

Exact versions are defined in [`package.json`](package.json) and [`bun.lock`](bun.lock).

## Getting started

Requirements: Node.js 20.9.0 or newer, Bun compatible with the lockfile, and a supported modern browser.

```bash
git clone https://github.com/KavehAhangar051/Home-Control-Dashboard.git
cd Home-Control-Dashboard
bun install --frozen-lockfile
bun run dev
```

Open [http://localhost:3000](http://localhost:3000).

Useful, non-blocking diagnostics (choose what fits the change):

```bash
bun run lint
bun run lint:ox
bun run typecheck
bun run test
bun run version:check
bun run docs:check
```

`bun run verify:ci`, `bun run check`, and `bun run build` are optional diagnostics, not commit/push prerequisites. See [CONTRIBUTING.md](CONTRIBUTING.md).

Preview the same static form used by GitHub Pages:

```bash
GITHUB_PAGES=true bun run build
bun run serve:static
```

The exported site is written to `out/` and uses `/Home-Control-Dashboard` as its Pages base path.

## Main commands

| Command | Purpose |
| --- | --- |
| `bun run dev` | Start the Turbopack development server |
| `bun run build` | Create the production build |
| `bun run serve:static` | Serve exported static output |
| `bun run lint` | Run Biome lint checks |
| `bun run lint:ox` | Run the blocking Oxlint gate |
| `bun run typecheck` | Run TypeScript checks |
| `bun run test` | Run domain, protocol, and sync tests |
| `bun run bench` | Run synchronous and asynchronous benchmarks |
| `bun run check` | Validate versions, lint, types, and tests |
| `bun run android:prepare` | Generate and prepare the Android platform |
| `bun run android:debug-apk` | Build a local debug APK |

## Configuration and security

The dashboard does not require `.env.local` for normal use. Configure Worker and device transports in Settings. The optional `NEXT_PUBLIC_ENABLE_DEV_RESET` flag controls a destructive development facility and should remain disabled in ordinary deployments.

- Never commit API keys, broker credentials, keystores, passwords, private endpoints, or `.env.local`.
- Static client configuration and `NEXT_PUBLIC_*` values are visible to users.
- Enforce authentication and authorisation at broker, socket, Worker, network, and firmware boundaries.
- Report vulnerabilities privately according to [SECURITY.md](SECURITY.md).

## GitHub Pages

[`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml) validates versions, lint, types, and tests; builds with `GITHUB_PAGES=true`; and deploys `out/`. In **Settings → Pages**, select **GitHub Actions** as the source.

If deployment fails, inspect the linked Pages workflow badge, repository Actions permissions, Pages environment, quality-gate logs, and generated URLs under `/Home-Control-Dashboard/`.

## Android application

![Source-derived preview of the Android download page](docs/assets/readme/android-download.svg)

The [Android download page](https://KavehAhangar051.github.io/Home-Control-Dashboard/download/) automatically selects the smaller CPU-specific installer (`Home-Control-Dashboard-arm64-v8a.apk`, `armeabi-v7a`, `x86_64`, or `x86`) from the latest `native-v*` release, while retaining `Home-Control-Dashboard.apk` as a universal compatibility fallback. `Home-Control-Dashboard.aab` is for Play Console and cannot be installed directly. The current baseline supports Android 7 / API 24 and newer.

```bash
bun install --frozen-lockfile
bun run android:prepare
bun run android:debug-apk
```

Native releases use a persistent certificate pinned in [`docs/android-release-certificate.sha256`](docs/android-release-certificate.sha256). CI publishes `SHA256SUMS` and build provenance with release packages. Read [Android installation and verification](docs/ANDROID-INSTALLATION.md) before sideloading and [Android release signing](docs/ANDROID-RELEASE-SIGNING.md) before release work.

## OTA updates

The Android app discovers Dashboard releases from public GitHub Releases and applies updates only after user confirmation.

**OTA can update:** HTML, CSS, JavaScript, and static web assets.

**A new APK/AAB is required for:** native code, permissions, Capacitor plugins, Gradle configuration, and native dependencies.

Verify a downloaded OTA bundle with an authenticated GitHub CLI:

```bash
gh attestation verify ./home-control-ota.zip \
  --repo KavehAhangar051/Home-Control-Dashboard \
  --signer-workflow KavehAhangar051/Home-Control-Dashboard/.github/workflows/ota-release.yml
```

## Quality and release model

Dependabot, CodeQL, Knip, Oxlint, regression tests, and CodSpeed provide diagnostics. Run relevant optional checks described in [CONTRIBUTING.md](CONTRIBUTING.md); no local Build or `verify:ci` command is a commit/push gate.

The project has independent Semantic Versioning tracks. A Git tag is only a build trigger: the tag workflow creates a draft GitHub Release, attaches verified packages, checks SHA-256/provenance, and publishes the Release. **The in-app updater can see only a published Release with its required assets**, not a bare tag, draft, or workflow artifact. If publication fails after an artifact is saved, dedicated recovery workflows can resume publication without rebuilding. See [Native release operations](docs/native/RELEASE-OPERATIONS.md).

The project has independent Semantic Versioning tracks:

| Track | Tag | Artefact |
| --- | --- | --- |
| Dashboard | `dashboard-vX.Y.Z` | `home-control-ota.zip` |
| Native Android | `native-vX.Y.Z` | APK, AAB, and checksums |

Documentation-only changes do not require a product version bump. Published tags and artefacts are immutable. Read [VERSIONING.md](VERSIONING.md) before changing release metadata or workflows.

## Documentation

- [Architecture overview](docs/architecture/OVERVIEW.md): current system boundaries and data ownership.
- [ARCHITECTURE.md](ARCHITECTURE.md): detailed implementation notes and engineering history.
- [Native release operations](docs/native/RELEASE-OPERATIONS.md): tag → build → GitHub Release → in-app update and recovery.
- [DESIGN.md](DESIGN.md): UI and interaction conventions.
- [CONTRIBUTING.md](CONTRIBUTING.md): main-only workflow, optional checks, issues, and automatic releases.
- [SECURITY.md](SECURITY.md): supported versions and private reporting.
- [Threat model](docs/security/THREAT-MODEL.md): assets, trust boundaries, threats, controls, and residual risks.
- [CHANGELOG.md](CHANGELOG.md): notable changes and release-history policy.
- [docs/TESTING.md](docs/TESTING.md): test scope and practices.
- [docs/RELIABILITY.md](docs/RELIABILITY.md): failure boundaries and recovery.
- [docs/ANDROID-INSTALLATION.md](docs/ANDROID-INSTALLATION.md): APK selection, verification, and troubleshooting.
- [docs/AGENT-INSTRUCTIONS.md](docs/AGENT-INSTRUCTIONS.md): canonical agent-policy map.
- [docs/websocket-protocol-esp32.md](docs/websocket-protocol-esp32.md): ESP32 WebSocket protocol.

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md), [AGENTS.md](AGENTS.md), and [ARCHITECTURE.md](ARCHITECTURE.md). Use the supplied issue forms and pull request template, keep changes focused, redact private device/network information, and document real verification results.

## License

Home Control Dashboard is available under the [MIT License](LICENSE). Third-party notices tracked by the project remain under [`LICENSES/`](LICENSES/).
