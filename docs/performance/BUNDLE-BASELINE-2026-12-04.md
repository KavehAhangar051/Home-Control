# Dashboard Client Bundle Baseline — 2026-12-04

## Scope

This baseline compares the root dashboard route (`/`) in the Turbopack JSONL bundle-analysis artifacts. The comparison follows the `render_dependent` group triggered by `DashboardClientEntry`, rather than summing unrelated routes or every lazy feature chunk.

Artifacts:
- 2026-12-01 baseline: GitHub Actions artifact `15513444993`
- 2026-12-04 current: GitHub Actions artifact `15817061174`, commit `6a37765dd539ba92f157e8120d40098ceb59a1c3`
- 2026-12-04 pre-Canvas-selector snapshot: artifact `15817035020`

## Root dashboard entry comparison

| Metric | 2026-12-01 | 2026-12-04 | Change |
|---|---:|---:|---:|
| Render-dependent output files | 25 | 18 | -28.0% |
| Raw output bytes | 1,356,980 | 974,189 | -28.2% |
| Analyzer `compressed_size` bytes | 517,764 | 351,137 | -32.2% |
| Synchronous module graph nodes from `DashboardClientEntry` | 815 | 675 | -17.2% |
| Project modules in that synchronous graph | 219 | 159 | -27.4% |

The route count differs between artifacts (5 versus 6), but the figures above are deliberately scoped to the same root dashboard entry and its `render_dependent` output group. They are not a whole-site sum.

## Canvas selector change impact

The 2026-12-04 snapshot before the Canvas selector-cache change measured 974,414 raw bytes and 351,156 analyzer-compressed bytes across 18 root-entry outputs. The post-change snapshot measured 974,189 raw bytes and 351,137 compressed bytes.

This is effectively unchanged initial-entry weight. That is expected: the selector changes target runtime work inside the lazily loaded Canvas workspace, not the initial dashboard bundle. Do not attribute the 19-byte delta to a meaningful optimization.

## Interpretation

- The larger reduction from December 1 to December 4 is a real bundle-graph improvement across the intervening project changes; it is not attributable to the Canvas selector change alone.
- The Canvas selector change is a runtime optimization. Its CPU/frame-time impact has not yet been measured on a real Android WebView device.
- `compressed_size` is reported exactly as provided by the analyzer; it is not labelled as gzip or Brotli here.
- Bundle size does not establish LCP, INP, FPS, memory use, or perceived responsiveness.

## Next measurement

Capture the same Android WebView session on a physical device with a repeatable Canvas workload (50, 100, and 200 wires; pin-state updates; group expansion; pan/zoom). Record:
- Long Animation Frames and Long Tasks
- Interaction latency and the affected interaction target
- React commits/renders for `CanvasWiresLayer` and `CanvasGroupNode`
- frame cadence and memory before/after the workload

Compare before/after traces under the same device, browser/WebView version, scene, and interaction script.


## Mobile PageSpeed source review — 5 December 2026

The supplied mobile PageSpeed report identified unused JavaScript as an opportunity (reported estimate: 66 KiB) and cache lifetime as a larger opportunity. A source review found that `CapacitorUpdaterBootstrap` statically imported `@capgo/capacitor-updater` from the root layout even though the updater is used only by Capacitor native runtimes. The updater import is now deferred until after the existing native-platform guard. This is a module-graph optimization; no byte reduction or Lighthouse score change is claimed until the production Bundle Analysis and a matched PageSpeed/Lighthouse run are available.

The report's cache-lifetime recommendation cannot be implemented by adding a `_headers` file to the current GitHub Pages deployment: GitHub Pages does not provide repository-controlled per-path response headers. The existing Service Worker already caches same-origin static assets and fonts after first fetch. A stronger HTTP cache policy requires a hosting layer that supports custom response headers (for example Cloudflare Pages or a configured CDN/proxy); changing hosting is outside this code-only pass. HTML remains update-sensitive and must not receive a year-long immutable policy.

A second source-level adjustment prevents duplicate first-visit transfers during mobile Service Worker installation: content-hashed `/_next/static/` assets are staged with the browser's normal HTTP cache, while mutable public fonts and the shell/manifest/icons keep forced revalidation. The worker cache namespace advances to `home-control-pwa-v5` so the updated install policy is activated cleanly. The Service Worker still stages the complete referenced shell before activation and preserves its bounded caches and offline fallback. Transfer savings are not quantified until a matched mobile network trace is captured.
