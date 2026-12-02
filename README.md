# Home Control Dashboard

A browser-based dashboard for monitoring and controlling ESP32-based home-automation devices. The project focuses on a modular React UI, device communication over MQTT/WebSocket transports, and configurable dashboard/settings experiences.

**[دانلود اپلیکیشن اندروید](https://KavehAhangar051.github.io/Home-Control-Dashboard/download/)** · [دریافت مستقیم APK](https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/latest/download/Home-Control-Dashboard.apk) · [دریافت ZIP](https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/latest/download/Home-Control-Dashboard-Android.zip)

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
- Biome (lint/format), Oxlint diagnostic audit, and `node:test` deterministic suite

See [ARCHITECTURE.md](ARCHITECTURE.md) for the current source layout, module responsibilities, communication constraints, and contributor guidance. See [DESIGN.md](DESIGN.md) for verified UI conventions, [docs/dimensional-drawings/index.html](docs/dimensional-drawings/index.html) for source-derived monochrome UI dimensional drawings (`UI-SEG-001`, `UI-DOCK-001`, `UI-GRP-001`), and [docs/TECHNOLOGY-ROADMAP.md](docs/TECHNOLOGY-ROADMAP.md) / [docs/performance/60-FPS-STRATEGY.md](docs/performance/60-FPS-STRATEGY.md) for the active optimization direction.

## Requirements

- Node.js 20.9.0 or newer
- Bun (`bun@1.4.4`, matching `bun.lock`)

## Local development

```bash
git clone https://github.com/KamyarAhangar8778/Home-Control-Dashboard.git
cd Home-Control-Dashboard
bun install --frozen-lockfile
bun run dev
```

Open [http://localhost:3000](http://localhost:3000).

If a feature requires environment values, copy the example file and fill in only the values you need:

```bash
cp .env.example .env.local
```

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
| `bun run lint:ox` | Run Oxlint + Anti-Slop diagnostic checks |
| `bun run typecheck` | Run TypeScript compiler checks (`tsc --noEmit`) |
| `bun run test` | Run core domain, MQTT/ESP32 protocol, and sync tests (`tests/*.test.mjs`; excludes UI/throwaway tests) |
| `bun run check` | Run lint, typecheck, and core domain tests together |
| `bun run format` | Format source directories in place with Biome |
| `bun run clean` | Remove `.next`, `out`, and `tsconfig.tsbuildinfo` |
| `bun run start` | Run the Next.js server; not intended to preview the static `out/` export |
| `bun run r -- <cmd>` | Run a shell command through the `rtk` Lite Mode bridge |
| `bun run tools:check` | Verify and auto-repair `rtk`, symlinks, and permissions |

Run `bun run lint`, `bun run typecheck`, and `bun run build` before submitting changes when possible, and update relevant documentation (`ARCHITECTURE.md`, `DESIGN.md`, `docs/*`) immediately after code changes.

## GitHub Pages

The Next.js configuration applies the `/Home-Control-Dashboard` base path and asset prefix when `GITHUB_PAGES=true`. The deployment workflow is located at [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml).

The repository must have GitHub Pages configured to deploy using **GitHub Actions**. A workflow file alone does not enable Pages in repository settings. Check the Actions run and Pages settings if deployment fails.

## Repository hygiene

Keep source, documentation, lockfiles, and required static assets under version control. Always update docs immediately after code changes so they remain trustworthy, avoid authoring temporary or UI-detail unit tests, and do not commit local environment files, dependencies, build output, console logs, temporary verification artifacts, credentials, or temporary migration files. The `.gitignore` file defines the primary exclusions.

## License

No license is declared in this repository yet. Do not assume the code is available for unrestricted reuse until a license is added.

## Android app download

The Android application is distributed as a **signed release APK**. Use the dedicated [Android download page](https://KavehAhangar051.github.io/Home-Control-Dashboard/download/) for the direct APK and ZIP links.

- [Download the latest APK](https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/latest/download/Home-Control-Dashboard.apk) — install this file directly on Android.
- [Download the Android ZIP](https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/latest/download/Home-Control-Dashboard-Android.zip) — contains the exact same APK.
- [View the latest release notes](https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/latest).

The stable download URLs always resolve to the matching asset in the latest published, non-draft, non-prerelease GitHub Release. The same download card is available in **Settings → به‌روزرسانی اپلیکیشن** inside the dashboard.

The Android app is built from the same Next.js dashboard using Capacitor 8. The native platform is generated in CI, the web bundle is exported to `out/`, and Gradle produces the signed release APK. Requirements for local builds: Node.js 22+, Bun 1.4.4, Java 21, and Android SDK Platform 36.

The `android:prepare` command also runs `scripts/prepare-android.mjs` after Capacitor generates the Android platform. This idempotent step restores the project's custom `MainActivity` and adds the stable AndroidX WebKit 1.16.0 dependency on every prepare. The Android build sets `CAPACITOR_BUILD=true`, which removes/omits generated `.gz` and `.br` sidecars from `out/` before Capacitor sync.

The `.github/workflows/ota-release.yml` workflow builds the OTA bundle and signed Android release from the same `main` commit. It stamps a unique Android version, verifies the APK signature with `apksigner`, checks alignment with `zipalign`, packages the exact APK into `Home-Control-Dashboard-Android.zip`, compares the APK and ZIP contents by SHA-256, and publishes both files as assets of the same OTA release. APK and ZIP receive GitHub Artifact Attestations before publication. Android signing uses the persistent repository secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD`; the same keystore must be retained for future in-place upgrades.

This pipeline publishes **APK + ZIP + OTA bundle**. It does not build an AAB or publish to Google Play. OTA updates only web assets; native code, permissions, Capacitor plugins, and Android configuration require a new APK.

## Android OTA bundle updates

The Android app supports manual web-asset updates through the open-source `@capgo/capacitor-updater` plugin and public GitHub Releases. No Capgo account, API key, or separate update server is required.

- `.github/workflows/ota-release.yml` builds the static `out/` bundle after pushes to `main` and publishes `home-control-ota.zip` in a stable release tagged `ota-<run-number>-<attempt>`.
- The Settings workspace includes **به‌روزرسانی اپلیکیشن**. On Android, the user can check for a release, download it, and explicitly restart the dashboard to apply it.
- The client reads the public GitHub Releases API, selects the newest `ota-*` release, and requires the release asset's GitHub-provided SHA-256 digest before downloading.
- The updater runs in manual mode (`autoUpdate: false`). The app calls `notifyAppReady()` at native startup; the plugin can roll back a bundle that fails its startup-readiness check.
- Only HTML, CSS, JavaScript, and static web assets are included. Native code, permissions, Capacitor plugins, and Android configuration still require a new APK.
- OTA is intentionally user-triggered. Downloading only stores the bundle locally; it is not queued or activated. The explicit apply action calls the plugin's immediate `set()` method after confirmation. Users should finish active device-control operations before applying it.

The OTA workflow ignores documentation-only pushes to avoid rebuilding and publishing unchanged web bundles. It installs the updater package with `--no-save` for static compilation, preserving the committed Bun lockfile. The GitHub Releases API is public and subject to GitHub's unauthenticated API rate limit.

## GitHub security and artifact integrity

- Dependabot checks the Bun dependency graph and GitHub Actions every Monday. Minor and patch updates are grouped to keep review volume manageable; major updates remain separate.
- CodeQL scans JavaScript/TypeScript source and GitHub Actions workflows on pushes and pull requests to `main`, with a weekly scheduled scan.
- The signed Android release APK, its ZIP archive, and the OTA ZIP receive GitHub Artifact Attestations. These provenance records associate each artifact with the repository workflow and source commit.
- GitHub Pages exports omit standalone `.gz` and `.br` sidecars. The sidecars are retained for the repository's own compression-aware static server, while Android assets also omit them to avoid duplicate packaged files.

### Verify downloaded release artifacts

Install the [GitHub CLI](https://cli.github.com/) and authenticate with access to the public repository, then verify the exact downloaded file before installing or applying it:

```bash
gh attestation verify ./Home-Control-Dashboard.apk \
  --repo KavehAhangar051/Home-Control-Dashboard \
  --signer-workflow KavehAhangar051/Home-Control-Dashboard/.github/workflows/ota-release.yml

gh attestation verify ./Home-Control-Dashboard-Android.zip \
  --repo KavehAhangar051/Home-Control-Dashboard \
  --signer-workflow KavehAhangar051/Home-Control-Dashboard/.github/workflows/ota-release.yml

gh attestation verify ./home-control-ota.zip \
  --repo KavehAhangar051/Home-Control-Dashboard \
  --signer-workflow KavehAhangar051/Home-Control-Dashboard/.github/workflows/ota-release.yml
```

The CI workflow performs these checks before publication and requires the signer to be the matching workflow on `main`. Verification establishes artifact integrity and build provenance; it does not prove that the application is vulnerability-free.

## Mobile PWA installation and updates

The mobile dashboard can be installed from a supported browser using the web app manifest. On mobile browsers, the Service Worker caches the application shell and static assets for offline startup while leaving API, MQTT, WebSocket, and cross-origin traffic outside Cache Storage. A new Service Worker is downloaded in the background and waits until the user selects **Apply update** in Settings. Desktop browsers do not register this mobile-only update worker. Capacitor and the Android APK workflow remain available as a separate native distribution path.

## Mobile PWA installation and updates

The mobile dashboard can be installed from a supported browser using the web app manifest. On mobile browsers, the Service Worker stages the application shell and referenced Next.js scripts/styles for offline startup while leaving API, MQTT, WebSocket, and cross-origin traffic outside Cache Storage. A new Service Worker is downloaded in the background and waits until the user selects **Apply update** in Settings. Desktop browsers do not register this mobile-only update worker. Capacitor and the Android APK workflow remain available as a separate native distribution path.
