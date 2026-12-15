# Testing Guide — Home-Control-Dashboard

Concise testing and verification guide for **Home-Control-Dashboard** (complements `AGENTS.md` and `docs/AGENT-BASH-ENVIRONMENT.md`).

## 1. Test & Check Order
1. Start with targeted checks closest to the modified files (focused test files, typecheck, lint) before running broad or end-to-end suites.
2. Inspect `package.json`, `biome.json`, `knip.json`, and `tests/` to confirm exact script names and fixtures before running commands.

## 2. Safety & UI Motion Considerations
- Keep tests and UI previews isolated from live physical hardware endpoints, relays/contactors, locks, and real credentials per `docs/AI-HARDWARE-ACTION-BOUNDARY.md`.
- When **UI animations** are enabled in the dashboard, verify UI/motion behavior without removing or weakening animations solely for performance.

## 3. Reporting
- Clearly report which checks ran, what passed or failed, and any check that could not be executed in the current environment.

## 4. Quality hardening verification — 14 December 2026

- The environment has no `bun` executable on `PATH`, so direct `npm run check` and `npm run build` stop before their scripts start. The equivalent project scripts were run with `npx --yes bun@1.4.4 run ...`; this uses the repository's pinned scripts without changing dependencies or lockfiles.
- `bun run check` passed version validation and Biome lint (89 warnings and 20 informational diagnostics remain), then stopped in the Anti-Slop RuleTester because Oxlint's test plugin could not allocate its 6.4 GB ArrayBuffer under the available memory limit. The standalone Oxlint CLI also aborted in its allocator; neither result is treated as a code pass.
- TypeScript typecheck passed; full Node regression suite passed (386 tests / 84 suites); changed-file Biome check and `git diff --check` passed.
- Production static build passed, including Next.js compile, typecheck, and static route generation. Optional Rust canvas build was skipped because Cargo is unavailable; the build script reports that it uses its JavaScript engine fallback. The optional export compression step reported no `out/` directory and skipped compression.
- Knip reported existing unused candidates (`features/iot/components/styles/index.ts`, `DEFAULT_USER_PROFILE`, and two font status exports). They were not removed without a caller/public-surface review.
- `bun run docs:check` failed its existing content assertion: `CONTRIBUTING.md must describe the main-only workflow`. No CONTRIBUTING edit was made as part of this scoped pass.
- No physical-device, live MQTT, Local WebSocket, Cloudflare Worker, or database verification was run.
