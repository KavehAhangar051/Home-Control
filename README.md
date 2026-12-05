# Home Control Dashboard

[![CodSpeed](https://img.shields.io/endpoint?url=https://codspeed.io/badge.json)](https://app.codspeed.io/KavehAhangar051/Home-Control-Dashboard?utm_source=badge)
[![GitHub Pages](https://img.shields.io/badge/GitHub%20Pages-live-4183c4?logo=github)](https://KavehAhangar051.github.io/Home-Control-Dashboard/)
[![Android](https://img.shields.io/badge/Android-APK-3DDC84?logo=android&logoColor=white)](https://KavehAhangar051.github.io/Home-Control-Dashboard/download/)

A browser-based dashboard for monitoring, configuring, and controlling ESP32 home-automation devices. It combines modular React workspaces with MQTT/WebSocket communication, Cloudflare-backed configuration sync, installable PWA support, and a Capacitor Android application.

> Device availability depends on the ESP32 firmware, network connectivity, broker or socket configuration, and browser security policies. A successful command publish does not by itself guarantee that a physical device changed state.

## Quick links

- **Live dashboard:** [KavehAhangar051.github.io/Home-Control-Dashboard](https://KavehAhangar051.github.io/Home-Control-Dashboard/)
- **Android download:** [Download the latest APK](https://KavehAhangar051.github.io/Home-Control-Dashboard/download/)
- **Latest release:** [GitHub Releases](https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/latest)
- **Architecture:** [ARCHITECTURE.md](ARCHITECTURE.md)
- **Design system:** [DESIGN.md](DESIGN.md)
- **Version and release policy:** [VERSIONING.md](VERSIONING.md)
- **Testing guide:** [docs/TESTING.md](docs/TESTING.md)

## Table of contents

- [Features](#features)
- [Technology stack](#technology-stack)
- [Project structure](#project-structure)
- [Getting started](#getting-started)
- [Configuration and security](#configuration-and-security)
- [Commands](#commands)
- [GitHub Pages deployment](#github-pages-deployment)
- [Android application](#android-application)
- [OTA updates](#ota-updates)
- [PWA installation and updates](#pwa-installation-and-updates)
- [Quality, testing, and performance](#quality-testing-and-performance)
- [Release model](#release-model)
- [Documentation](#documentation)
- [Contributing](#contributing)
- [License](#license)

## Features

### Dashboard workspaces

- **Grid:** structured device-control dashboard.
- **Trellis:** flexible card and panel composition.
- **Canvas:** infinite workspace with draggable device nodes and groups.
- **Spatial:** WebGL-powered 3D workspace built with Three.js.
- **Workflows:** node-based automation editor and evaluator.

### Device and configuration connectivity

- MQTT communication over WebSocket for ESP32 devices.
- Direct local WebSocket transport.
- Cloudflare Worker/KV configuration synchronisation.
- Optimistic digital and analogue pin updates with rollback paths.
- Browser visibility and native app-state handling for connection recovery.

### User experience

- Responsive RTL interface.
- Desktop right-rail navigation and mobile floating dock.
- Configurable light/dark appearance, accents, contrast, typography, and animation behaviour.
- Stability and performance controls.
- Browser audio feedback and an integrated voice trigger.
- Local runtime diagnostics through opt-in query parameters.

### Distribution

- Static export for GitHub Pages.
- Installable mobile PWA with a controlled update flow.
- Capacitor Android application for API 24+.
- User-triggered web-asset OTA updates from public GitHub Releases.
- Signed universal APK and Play-distribution AAB release pipeline.

## Technology stack

| Area | Technology |
| --- | --- |
| Framework | Next.js 16 App Router, React 19, TypeScript |
| Styling | Tailwind CSS 4, PostCSS |
| State | Zustand 5 |
| Device transport | MQTT.js and native WebSocket |
| Interaction and motion | Motion, dnd-kit, Animate UI, Base UI |
| Advanced workspaces | Trellis and Three.js |
| Android | Capacitor 8 and Capacitor Updater 8 |
| Tooling | Bun, Biome, Oxlint, Knip |
| Testing and benchmarks | `node:test`, Tinybench, CodSpeed |
| Hosting | GitHub Pages static export |

Exact dependency versions are defined in [`package.json`](package.json) and locked in [`bun.lock`](bun.lock).

## Project structure

```text
app/                 Next.js routes, root layout, manifest, and download page
components/          Shared UI, navigation, feedback, and motion components
features/dashboard/  Dashboard shells and workspace-level behaviour
features/iot/        Device models, transports, state, protocols, and workspaces
features/settings/   Appearance, connectivity, permissions, and update settings
lib/                 Shared runtime, audio, diagnostics, and utility modules
public/              Static assets, PWA files, icons, and Service Worker assets
scripts/             Build, Android preparation, compression, and release checks
tests/               Domain, protocol, sync, and regression tests
benchmarks/          Deterministic CPU benchmarks
docs/                Protocol, Android, reliability, testing, and performance docs
.github/workflows/    Pages, security, audit, benchmark, OTA, and native CI workflows
```

Read [`ARCHITECTURE.md`](ARCHITECTURE.md) before making structural, transport, persistence, or release changes.

## Getting started

### Requirements

- Node.js 20.9.0 or newer.
- [Bun](https://bun.sh/) compatible with the checked-in lockfile.
- A modern browser matching the project's [`browserslist`](package.json) targets.

### Install and run

```bash
git clone https://github.com/KavehAhangar051/Home-Control-Dashboard.git
cd Home-Control-Dashboard
bun install --frozen-lockfile
bun run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Verify a change

```bash
bun run check
bun run build
```

`bun run check` validates canonical version metadata, lint rules, TypeScript, and the core test suite.

### Preview the static export

A normal production build may use standalone output. To produce the same static form used by GitHub Pages, set the Pages flag:

```bash
GITHUB_PAGES=true bun run build
bun run serve:static
```

The static files are written to `out/`. The Pages build uses `/Home-Control-Dashboard` as its base path and asset prefix.

## Configuration and security

The core dashboard does not require a local `.env.local` file. Configure the Cloudflare Worker URL and device transport settings from the application Settings workspace; browser-side preferences are stored locally.

The optional environment template currently exposes:

```dotenv
NEXT_PUBLIC_ENABLE_DEV_RESET=
```

This flag controls a destructive development reset facility and should remain disabled in ordinary deployments.

### Security boundaries

- Never commit `.env.local`, API keys, broker credentials, keystores, passwords, or private endpoints.
- Values bundled into a static web application are visible to its users. Do not treat `NEXT_PUBLIC_*` values or client-side configuration as secrets.
- Device commands travel through browser-accessible transports. Apply authentication, authorisation, and network controls at the broker, socket server, Worker, and firmware boundaries.
- Keep the Android signing keystore outside the repository and maintain a secure recoverable backup.

## Commands

| Command | Purpose |
| --- | --- |
| `bun run dev` | Start the Turbopack development server on port 3000 |
| `bun run dev:webpack` | Start the Webpack compatibility development server |
| `bun run build` | Create a production build and compress exported assets when applicable |
| `bun run serve:static` | Serve the generated static output with compressed-asset support |
| `bun run lint` | Run Biome lint checks |
| `bun run lint:ox` | Run the blocking Oxlint and Anti-Slop gate |
| `bun run typecheck` | Run TypeScript checks without emitting files |
| `bun run test` | Run domain, protocol, and synchronisation tests |
| `bun run bench` | Run synchronous and asynchronous CPU benchmarks |
| `bun run check` | Run version validation, lint, typecheck, and tests |
| `bun run format` | Format source directories with Biome |
| `bun run analyze` | Capture a Turbopack bundle-analysis snapshot |
| `bun run analyze:export` | Export the saved analyzer graph as JSON Lines |
| `bun run clean` | Remove `.next`, `out`, and TypeScript build metadata |
| `bun run version:check` | Validate canonical dashboard and package versions |
| `bun run version:history` | Validate a proposed release against published history |
| `bun run android:prepare` | Generate and prepare the Capacitor Android platform |
| `bun run android:sync` | Synchronise web assets and plugins with Android |
| `bun run android:debug-apk` | Build a local debug APK |
| `bun run tools:check` | Verify and repair repository bridge tooling |

`bun run start` starts the Next.js server and is not the preferred way to preview the exported `out/` directory.

## GitHub Pages deployment

The deployment workflow is defined in [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml). A push to `main` runs the following pipeline:

1. Install locked dependencies with Bun.
2. Validate version metadata and release history.
3. Run lint, TypeScript, and regression tests.
4. Build with `GITHUB_PAGES=true`.
5. Upload `out/` as the Pages artifact.
6. Deploy through the GitHub Pages environment.

### Repository setup

In **Settings → Pages**, choose **GitHub Actions** as the source. Committing the workflow file alone does not enable Pages.

If deployment fails, check:

- The latest **Deploy to GitHub Pages** workflow run.
- Pages source and environment settings.
- Repository Actions permissions.
- Build, lint, typecheck, and test logs.
- Whether generated asset URLs include `/Home-Control-Dashboard/`.

The workflow supports a manual `enable_developer_reset` input. Leave it off unless a controlled development deployment explicitly requires destructive reset controls.

## Android application

### Download and compatibility

The latest direct installer is published as `Home-Control-Dashboard.apk` in the [latest GitHub Release](https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/latest). A dedicated [Android download page](https://KavehAhangar051.github.io/Home-Control-Dashboard/download/) is also available.

- The universal APK is intended for direct installation.
- `Home-Control-Dashboard.aab` is intended for Google Play distribution and is not directly installable.
- The current Capacitor 8 baseline supports Android API 24+.
- Native releases use a persistent signing identity so Android can accept future updates.

Users installing the APK outside an app store may need to permit installation from the browser or file manager they use. Only download packages from this repository's official Releases page.

### Local Android build

The Android platform is generated and prepared from tracked scripts rather than treated as the primary source of truth.

```bash
bun install --frozen-lockfile
bun run android:prepare
bun run android:debug-apk
```

The debug APK is produced by Gradle under the generated `android/app/build/outputs/apk/debug/` directory.

`android:prepare` installs compatible Capacitor tooling, generates the platform when needed, applies project-owned native configuration, and prepares the application for synchronisation. Use a supported JDK and Android SDK/Android Studio installation for local native builds.

### Release signing

Native CI requires these repository secrets:

- `ANDROID_KEYSTORE_BASE64`
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`

CI validates the keystore, alias, APK/AAB signatures, and certificate fingerprint against [`docs/android-release-certificate.sha256`](docs/android-release-certificate.sha256). It must fail rather than generate a temporary signing key. See [`docs/ANDROID-RELEASE-SIGNING.md`](docs/ANDROID-RELEASE-SIGNING.md) for operational details.

## OTA updates

The Android app uses `@capgo/capacitor-updater` in manual mode and discovers update bundles from public GitHub Releases. It does not require a Capgo account, API key, or separate update server.

### What OTA can update

- HTML
- CSS
- JavaScript
- Static web assets

### What requires a new APK/AAB

- Native Android code
- Permissions
- Capacitor plugins
- Gradle or Android configuration
- Native dependencies

### Update flow

1. The user opens **Settings → به‌روزرسانی اپلیکیشن**.
2. The app checks stable `dashboard-vX.Y.Z` releases and selects the highest valid SemVer version.
3. It requires the GitHub-provided SHA-256 digest for `home-control-ota.zip`.
4. The bundle is downloaded locally but not activated automatically.
5. The user explicitly confirms application of the update.
6. The app restarts into the selected bundle and reports readiness; a failed startup can be rolled back.

Users should finish active device-control operations before applying an OTA bundle.

### Verify an OTA bundle

With an authenticated [GitHub CLI](https://cli.github.com/) installation:

```bash
gh attestation verify ./home-control-ota.zip \
  --repo KavehAhangar051/Home-Control-Dashboard \
  --signer-workflow KavehAhangar051/Home-Control-Dashboard/.github/workflows/ota-release.yml
```

This verifies build provenance and integrity, not the absence of application vulnerabilities.

## PWA installation and updates

On supported mobile browsers, the dashboard can be installed from the browser's install or **Add to Home Screen** action.

The mobile Service Worker caches the application shell and referenced Next.js assets for offline startup. API, MQTT, WebSocket, and cross-origin traffic remain outside Cache Storage. New Service Worker versions wait until the user chooses to apply the update in Settings. Desktop browsers do not register this mobile-only update worker.

Offline startup does not imply offline device control. Live automation still depends on the configured network transports and reachable devices or services.

## Quality, testing, and performance

### Required checks

Before submitting a change, run:

```bash
bun run lint
bun run lint:ox
bun run typecheck
bun run test
bun run build
```

Update `ARCHITECTURE.md`, `DESIGN.md`, or relevant files under `docs/` whenever implementation changes make them inaccurate.

### Benchmarks

`benchmarks/` contains deterministic Tinybench workloads for MQTT parsing and encoding, workflow evaluation, configuration synchronisation, Canvas calculations, macro evaluation, and optimistic pin updates.

```bash
bun run bench
```

CI executes the benchmark suite through CodSpeed CPU simulation to track comparable regressions. A local timing result is useful for development but should not be presented as a field-device performance claim without representative hardware measurements.

### Security and maintenance automation

- Dependabot monitors Bun dependencies and GitHub Actions.
- CodeQL scans JavaScript/TypeScript and workflow code.
- Knip enforces unused-file, dependency, export, and cycle checks.
- Oxlint and the project Anti-Slop plugin provide a blocking lint gate.
- Release workflows validate versions, signatures, digests, and provenance.

## Release model

The project uses independent Semantic Versioning tracks stored in [`version.json`](version.json):

| Track | Tag format | Artifact |
| --- | --- | --- |
| Dashboard | `dashboard-vX.Y.Z` | `home-control-ota.zip` |
| Native Android | `native-vX.Y.Z` | APK and AAB |

`package.json.version` must match `version.json.dashboard`. Documentation-only changes do not require a product version bump or release tag. Ordinary pushes to `main` deploy GitHub Pages but do not publish OTA or Android artifacts.

Published release tags and artifacts are immutable. Fix a defective release by publishing a higher version rather than replacing an existing tag. Read [`VERSIONING.md`](VERSIONING.md) before changing versions or release workflows.

## Documentation

- [`ARCHITECTURE.md`](ARCHITECTURE.md): source layout, module boundaries, runtime constraints, and engineering decisions.
- [`DESIGN.md`](DESIGN.md): verified UI and interaction conventions.
- [`VERSIONING.md`](VERSIONING.md): SemVer tracks, release gates, and publication policy.
- [`docs/TESTING.md`](docs/TESTING.md): testing scope and practices.
- [`docs/RELIABILITY.md`](docs/RELIABILITY.md): reliability boundaries and failure handling.
- [`docs/websocket-protocol-esp32.md`](docs/websocket-protocol-esp32.md): ESP32 WebSocket protocol.
- [`docs/dashboard-configurations-protocol.md`](docs/dashboard-configurations-protocol.md): dashboard configuration contract.
- [`docs/CAPACITOR-ANDROID-CAPABILITY-AUDIT.md`](docs/CAPACITOR-ANDROID-CAPABILITY-AUDIT.md): Android and Capacitor capability audit.
- [`docs/performance/60-FPS-STRATEGY.md`](docs/performance/60-FPS-STRATEGY.md): performance direction.
- [`docs/dimensional-drawings/index.html`](docs/dimensional-drawings/index.html): source-derived UI dimensional drawings.

## Contributing

1. Read [`AGENTS.md`](AGENTS.md) and [`ARCHITECTURE.md`](ARCHITECTURE.md).
2. Create a focused branch.
3. Keep transport, persistence, firmware, and release boundaries explicit.
4. Add or update tests for domain and protocol behaviour.
5. Run the required checks.
6. Update documentation in the same change.
7. Open a pull request with the impact, verification steps, and release classification.

Do not commit dependencies, generated build output, local environment files, credentials, temporary diagnostics, console logs, or generated Android projects unless repository policy explicitly requires them.

## License

No project-wide licence is currently declared. Do not assume the source is available for unrestricted reuse or redistribution until the repository owner adds one. Third-party notices currently tracked by the repository are available under [`LICENSES/`](LICENSES/).
