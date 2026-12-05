# Home Control Dashboard

[![CodSpeed](https://img.shields.io/endpoint?url=https://codspeed.io/badge.json)](https://app.codspeed.io/KavehAhangar051/Home-Control-Dashboard?utm_source=badge)

A browser-based dashboard for monitoring and controlling ESP32-based home-automation devices. The project focuses on a modular React UI, device communication over MQTT/WebSocket transports, and configurable dashboard/settings experiences.

**[دسترسی به داشبورد در اندروید](https://KavehAhangar051.github.io/Home-Control-Dashboard/download/)**

## Features and project areas

- Multi-workspace dashboard and IoT UI (`Grid`, `Trellis`, infinite `Canvas`, 3D `Spatial`, and node-based `Workflows` studio).
- IoT feature modules for ESP32 device communication over MQTT (WebSocket), local WebSocket, and Cloudflare KV sync.
- Settings UI for theme/appearance presets (Light/Dark View Transitions, accents, contrast), typography, stability/FPS mode, and broker configuration.
- Responsive RTL navigation: vertical right-rail header (`MasterHeader`) + footer on desktop (`md:`+), and a floating bottom Dock with upward-expanding `ExpandableTabs` panels and integrated voice trigger (`MobileDockNav`) on mobile (`< md`), alongside browser Web Audio feedback (`lib/audio`).
- Static-site export and GitHub Pages deployment workflow.

Device availability depends on the ESP32 firmware, network connectivity, broker/socket configuration, and browser security policies. A successful UI command publish does not by itself guarantee that a physical device changed state.

## Technology

- Next.js 16.4 App Router (`output: "export"` + Turbopack + React Compiler), React 19.3, TypeScript 7
- Tailwind CSS v4 and PostCSS
- Zustand 5 (`features/iot/hooks/useIoTStore.ts`) for client and hardware state
- MQTT.js (async WebSocket transport) and native WebSocket client
- Motion 14 (`LazyMotion` + async `domMax` + `AnimateView`), `@dnd-kit/react` / `@dnd-kit/dom`, Base UI, `@danfessler/trellis-react`, and `three` (WebGL 3D Spatial workspace)
- Biome (lint/format), Oxlint + Anti-Slop blocking lint gate, and `node:test` deterministic suite

See [ARCHITECTURE.md](ARCHITECTURE.md) for the current source layout, module responsibilities, communication constraints, and contributor guidance. See [DESIGN.md](DESIGN.md) for verified UI conventions, [docs/dimensional-drawings/index.html](docs/dimensional-drawings/index.html) for source-derived monochrome UI dimensional drawings (`UI-SEG-001`, `UI-DOCK-001`, `UI-GRP-001`), and [docs/TECHNOLOGY-ROADMAP.md](docs/TECHNOLOGY-ROADMAP.md) / [docs/performance/60-FPS-STRATEGY.md](docs/performance/60-FPS-STRATEGY.md) for the active optimization direction.

## Requirements

- Node.js 20.9.0 or newer
- Bun (`bun@1.4.4`, matching `bun.lock`)

## Local development

```bash
git clone https://github.com/KavehAhangar051/Home-Control-Dashboard.git
cd Home-Control-Dashboard
bun install --frozen-lockfile
bun run dev
```

Open [http://localhost:3000](http://localhost:3000).

The core dashboard does not require a local `.env.local` file. Configure the Cloudflare Worker URL in Settings; it is stored in browser `localStorage`. Build and deployment flags are supplied by the corresponding scripts and GitHub Actions workflows.

Do not commit `.env.local`, real credentials, private broker details, or API keys. Values embedded in a static client-side application are visible to users; do not put secrets in client-side configuration.

## Available commands

| Command | Purpose |
| --- | --- |
| `bun run dev` | Start the Next.js development server with Turbopack |
| `bun run dev:webpack` | Start the Webpack dev workflow (`DISABLE_HMR=true` compatibility) |
| `bun run build` | Run the production static export (`out/`) with Turbopack |
| `bun run analyze` | Capture a Turbopack bundle analysis snapshot under `.next/diagnostics/analyze` |
| `bun run analyze:export` | Export the saved Turbopack bundle analyzer graph as JSON Lines |
| `bun run lint` | Run Biome lint checks across `app`, `components`, `features`, and `lib` |
| `bun run lint:ox` | Run the blocking Oxlint + Anti-Slop lint gate (`--deny-warnings`) |
| `bun run typecheck` | Run TypeScript compiler checks (`tsc --noEmit`) |
| `bun run test` | Run core domain, MQTT/ESP32 protocol, and sync tests (`tests/*.test.mjs`; excludes UI/throwaway tests) |
| `bun run bench` | Run CPU benchmarks for MQTT parsing/encoding, workflow evaluation, and config sync (`benchmarks/`) |
| `bun run check` | Run lint, typecheck, and core domain tests together |
| `bun run format` | Format source directories in place with Biome |
| `bun run clean` | Remove `.next`, `out`, and `tsconfig.tsbuildinfo` |
| `bun run start` | Run the Next.js server; not intended to preview the static `out/` export |
| `bun run r -- <cmd>` | Run a shell command through the `rtk` Lite Mode bridge |
| `bun run tools:check` | Verify and auto-repair `rtk`, symlinks, and permissions |

Run `bun run lint`, `bun run typecheck`, and `bun run build` before submitting changes when possible, and update relevant documentation (`ARCHITECTURE.md`, `DESIGN.md`, `docs/*`) immediately after code changes.

## Performance benchmarks

`benchmarks/` contains deterministic Tinybench workloads for MQTT parsing/encoding, workflow graph evaluation and wire validation, Cloudflare/ESP config mapping, macro evaluation, Canvas viewport/drag calculations, and optimistic/batch pin updates. Synchronous workloads use Tinybench `runSync`; asynchronous pin-update paths are measured separately.

Run `bun run bench` for local timings. CI runs the same suite through CodSpeed CPU simulation on pushes to `main` and pull requests, providing comparable performance tracking and regression reports. For local CodSpeed profiling, use `codspeed run -m simulation -- bun run bench`.

## GitHub Pages

The Next.js configuration applies the `/Home-Control-Dashboard` base path and asset prefix when `GITHUB_PAGES=true`. The deployment workflow is located at [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml).

The repository must have GitHub Pages configured to deploy using **GitHub Actions**. A workflow file alone does not enable Pages in repository settings. Check the Actions run and Pages settings if deployment fails.

## Repository hygiene

Keep source, documentation, lockfiles, and required static assets under version control. Always update docs immediately after code changes so they remain trustworthy, avoid authoring temporary or UI-detail unit tests, and do not commit local environment files, dependencies, build output, console logs, temporary verification artifacts, credentials, or temporary migration files. The `.gitignore` file defines the primary exclusions.

## License

No license is declared in this repository yet. Do not assume the code is available for unrestricted reuse until a license is added.

## Android APK and OTA updates

The latest Android installer is published as `Home-Control-Dashboard.apk` in the [latest GitHub Release](https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/latest). The [Android download page](https://KavehAhangar051.github.io/Home-Control-Dashboard/download/) and **Settings → به‌روزرسانی اپلیکیشن** link directly to that asset.

The release publishes one universal `Home-Control-Dashboard.apk` for direct installation and `Home-Control-Dashboard.aab` for Google Play distribution. Separate ABI APKs were removed after inspecting the actual release artifact: the ARM64, ARMv7, x86_64 and universal APKs were byte-for-byte identical (same SHA-256, 3,752,653 bytes each) and contained no ABI-specific native libraries. Android 9/10 compatibility is governed by the app's minimum/target SDK and runtime capability checks, not by separate APK filenames. The current Capacitor 8 baseline supports API 24+.

Every Android Release build uses the same persistent JKS signing identity, supplied to GitHub Actions through the `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD` secrets. Before building, CI validates the keystore and alias, then compares the signing certificate's SHA-256 fingerprint with the public pin in [`docs/android-release-certificate.sha256`](docs/android-release-certificate.sha256). A missing secret, invalid keystore, or fingerprint mismatch fails the release; CI must never generate or fall back to a temporary key. The APK and AAB signatures are checked against the same pinned certificate. Back up the private keystore securely outside the repository and do not rotate it after distribution: Android requires a matching signing identity (or a valid signing-certificate lineage) to accept an app update. See the [Android app-signing guidance](https://developer.android.com/studio/publish/app-signing).

If GitHub Release publishing is blocked by repository Actions permissions, the verified APK is also uploaded as the `Home-Control-Dashboard-APK` workflow artifact for 90 days. Enable **Settings → Actions → General → Workflow permissions → Read and write permissions** to allow the workflow to attach it to the Release.

The Capacitor Android platform remains available locally with `bun run android:prepare`; `bun run android:debug-apk` is for development. OTA updates only web assets; native code, permissions, Capacitor plugins, and Android configuration still require a new APK.

## Android OTA bundle updates

The Android app supports manual web-asset updates through the open-source `@capgo/capacitor-updater` plugin and public GitHub Releases. No Capgo account, API key, or separate update server is required.

- `.github/workflows/ota-release.yml` runs only for immutable `dashboard-vX.Y.Z` and `native-vX.Y.Z` tags. A Dashboard tag builds and publishes `home-control-ota.zip`; a Native tag builds and publishes the Android APK/AAB.
- The Settings workspace includes **به‌روزرسانی اپلیکیشن**. On Android, the user can check for a release, download it, and explicitly restart the dashboard to apply it.
- The client reads the public GitHub Releases API and selects the highest stable SemVer `dashboard-vX.Y.Z` release (not merely the newest timestamp). It requires the release asset's GitHub-provided SHA-256 digest before downloading.
- The updater runs in manual mode (`autoUpdate: false`). The app calls `notifyAppReady()` at native startup; the plugin can roll back a bundle that fails its startup-readiness check.
- Only HTML, CSS, JavaScript, and static web assets are included. Native code, permissions, Capacitor plugins, and Android configuration still require a new APK.
- OTA is intentionally user-triggered. Downloading only stores the bundle locally; it is not queued or activated. The explicit apply action calls the plugin's immediate `set()` method after confirmation. Users should finish active device-control operations before applying it.

The parent `Home-Control` synchronization workflow creates release tags only after successful bidirectional synchronization and canonical SemVer validation. Ordinary pushes to `main`, including documentation-only commits, do not publish OTA or Android artifacts. Dashboard and Native releases use independent immutable version tags; the GitHub Releases API is public and subject to its unauthenticated rate limit.

## GitHub security and artifact integrity

- Dependabot checks the Bun dependency graph and GitHub Actions every Monday. Minor and patch updates are grouped to keep review volume manageable; major updates remain separate.
- CodeQL scans JavaScript/TypeScript source and GitHub Actions workflows on pushes and pull requests to `main`, with a weekly scheduled scan.
- The OTA ZIP receives a GitHub Artifact Attestation associating the artifact with the repository workflow and source commit.
- GitHub Pages exports omit standalone `.gz` and `.br` sidecars. The sidecars are retained for the repository's own compression-aware static server, while Android assets also omit them to avoid duplicate packaged files.

### Verify the downloaded OTA bundle

Install the [GitHub CLI](https://cli.github.com/) and authenticate with access to the public repository, then verify the downloaded OTA file:

```bash
gh attestation verify ./home-control-ota.zip \
  --repo KavehAhangar051/Home-Control-Dashboard \
  --signer-workflow KavehAhangar051/Home-Control-Dashboard/.github/workflows/ota-release.yml
```

The CI workflow performs this check before publication and requires the signer to be the matching workflow on `main`. Verification establishes artifact integrity and build provenance; it does not prove that the application is vulnerability-free.

## Mobile PWA installation and updates

The mobile dashboard can be installed from a supported browser using the web app manifest. On mobile browsers, the Service Worker stages the application shell and referenced Next.js scripts/styles for offline startup while leaving API, MQTT, WebSocket, and cross-origin traffic outside Cache Storage. A new Service Worker is downloaded in the background and waits until the user selects **Apply update** in Settings. Desktop browsers do not register this mobile-only update worker. Capacitor remains available for native development and APK distribution through GitHub Releases.
