---
name: capacitor-platform
description: Maintain the Home-Control Dashboard's Capacitor Android integration, native lifecycle, plugin compatibility, permissions, and OTA update boundary.
---

# Capacitor Platform — Home-Control Dashboard

## Read first

1. Read the repository root `AGENTS.md`.
2. Read the Capacitor version policy and Android/OTA sections in `ARCHITECTURE.md`.
3. Read the relevant official Capacitor v8 documentation below.
4. Inspect the actual plugin and lifecycle call sites before proposing changes.

## Verified platform baseline (4 December 2026)

- Package manager: Bun 1.4.4.
- `@capacitor/core`: 8.7.1.
- `@capacitor/app`: 8.1.2.
- `@capgo/capacitor-updater`: 8.54.6.
- Next.js 16.4.6 exports the web app to `out/`; Capacitor uses `webDir: "out"`.
- Android platform files are generated during native preparation and are not tracked in this repository.
- `scripts/install-capacitor-platform.mjs` installs the Capacitor CLI and Android platform at the exact core version, verifies the pinned `@capacitor/android` and `@capacitor/cli` devDependencies exactly match `@capacitor/core`, and checks that App and Capgo Updater major versions match.

The versions above are a snapshot, not permission to upgrade. Verify `package.json`, `bun.lock`, and `ARCHITECTURE.md` before every native change.

## Project-specific invariants

- Keep `package.json` and `bun.lock` authoritative. `@capacitor/android` and `@capacitor/cli` stay pinned in devDependencies at the exact `@capacitor/core` version so a plain `cap sync` after `bun ci` can never pick up a stale platform package; the prepare script enforces this equality. Do not hard-code a different version in CI.
- Keep Capacitor core, App plugin, and Capgo Updater on compatible major versions. The preparation script enforces this; do not weaken or bypass it.
- Capacitor 9 is not approved for this project. The current architecture documentation records unresolved Capgo Updater compatibility and Android minimum-SDK implications. Do not upgrade until those constraints are explicitly resolved.
- Preserve the `capacitor.config.json` plugin allowlist and OTA settings unless the requested change specifically requires a reviewed configuration change.
- `CapacitorUpdater.notifyAppReady()` must acknowledge the active native bundle promptly. Do not move it behind network calls, legacy service-worker cleanup, or application data loading.
- Keep the updater package eagerly imported into the main application bundle. Do not lazy-load it into a separately fetched Next.js chunk.
- Keep `getCapacitorUpdater()` synchronous. Capacitor plugin proxies must not be returned through an async function/Promise resolution path.
- Preserve OTA rollback, failed-update cleanup, readiness timeout, and legacy PWA cleanup behavior.
- Do not change Android permission aliases, native bridge method names, plugin payloads, device-info fields, MQTT/WebSocket contracts, or ESP32 behavior as part of a Capacitor cleanup.
- Do not commit generated `android/` platform output, signing material, keystores, or secrets.
- Native-only changes are Native release-track changes. Web/OTA runtime changes are Dashboard track changes. If both artifacts change, follow the dual-track release policy in `AGENTS.md`.

## Native workflow

Use the repository scripts; do not substitute generic `npx cap` or `npm install` instructions:

```bash
bun run r -- bun run android:prepare
bun run r -- bun run android:sync
```

For a native debug artifact, use the existing `android:debug-apk` script only when the task requires a build. Follow the root AGENTS requirement to avoid intermediate builds and perform the required final build once after all edits.

All shell commands must run through `bun run r -- <command>` or `bash ./tools/r <command>`. Do not install extra global tooling or remote Skills without explicit need and approval.

## Capacitor App lifecycle reference

Use the official v8 App API when a lifecycle/deep-link/back-button requirement is explicitly in scope:

- `appStateChange` reports app/activity state changes.
- `pause` and `resume` are platform lifecycle events; on Android they correspond to Activity lifecycle callbacks, with `resume` emitted only after a prior pause.
- `appRestoredResult` is relevant when a plugin launches an external Activity and Android may recreate the app before returning its result.
- Register listeners only when the feature needs them, and remove listener handles during teardown. Do not add global lifecycle listeners speculatively.
- A `backButton` listener disables Capacitor's default back behavior; preserve the intended navigation semantics before adding one.

Official references:

- https://capacitorjs.com/docs/v8
- https://capacitorjs.com/docs/v8/apis/app
- https://capacitorjs.com/docs/v8/android
- https://capacitorjs.com/docs/v8/android/troubleshooting
- https://capacitorjs.com/docs/v8/plugins/android

## Verification

- Follow `AGENTS.md` for lint, format, typecheck, build timing, and release authorization.
- Use existing checks only. Do not add temporary tests, UI tests, Playwright, or new dependencies. New tests are permitted only when the user explicitly requests coverage for critical domain/protocol logic.
- For a change to the native lifecycle or OTA boundary, inspect existing source and existing diagnostics; do not claim device-level validation without an actual Android device/emulator run.
- Report whether the change affects Dashboard, Native, or both, and state any unverified device behavior explicitly.
