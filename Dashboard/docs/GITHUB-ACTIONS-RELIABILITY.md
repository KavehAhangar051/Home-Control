# GitHub Actions reliability

This repository keeps build and quality checks independent from optional GitHub-hosted publishing features.

## CodeQL on this private repository

The CodeQL workflow still analyzes JavaScript/TypeScript and GitHub Actions. GitHub Code Scanning upload is not available until the repository has an eligible Code Security configuration, so the workflow saves each language's SARIF report as a downloadable Actions artifact instead of failing during upload.

Artifacts are named `codeql-sarif-javascript-typescript` and `codeql-sarif-actions` and are retained for 14 days. This preserves scan output without pretending that repository Code Scanning alerts were published.

## GitHub Pages deployment

The Pages workflow always installs dependencies, validates release metadata, runs quality gates and regression tests, and builds the static export.

Publishing is opt-in because the repository's Pages site is currently not configured. To enable deployment:

1. Enable GitHub Pages in repository Settings → Pages and select **GitHub Actions** as the source.
2. In Settings → Secrets and variables → Actions → Variables, create `ENABLE_GITHUB_PAGES` with value `true`.

Until both settings are in place, the static build remains validated and the deploy job is skipped explicitly.

## Quality gates

- Biome and Oxlint enforce source quality.
- Knip checks unused exports, duplicate exports, dependencies, files and cycles.
- TypeScript and the domain/protocol test suite remain required gates.

Do not resolve a quality failure by disabling a gate or broadly ignoring an issue. Remove genuinely dead exports, fix the underlying code, or document a narrowly scoped intentional exception.

## Workflow priority tiers and build speed

Workflows are tiered so critical synchronization, releases, and fast feedback gates execute first without competing against slower secondary audits, security scans, or macOS runners:

1. **P0 — Critical path (immediate, never canceled):**
   - `Request parent synchronization` (`sync-to-parent.yml`) runs immediately on `main` pushes.
   - `Publish OTA Bundle` (`ota-release.yml`) runs immediately on `dashboard-v*` and `native-v*` tags. Metadata validation executes directly under Bun without `bun ci`; OTA and Android jobs share Bun and Next.js caches, run static checks and tests in parallel, compress OTA delta assets across all CPU cores (`scripts/package-ota-delta.mjs`), upload verified delta assets serially over a persistent keep-alive HTTPS connection (`>= 1.0s` pacing), keep a warm parallel Gradle daemon across `assembleRelease` and `bundleRelease`, batch package attestation, verify attestations in parallel, and transfer already-compressed APKs/AABs with `compression-level: 0`.
2. **P1 — Fast core CI gates (immediate on code changes, `cancel-in-progress: true`):**
   - `Version policy` (`version-policy.yml`), `Oxlint compatibility verification` (`oxlint-compatibility.yml`), and `Deploy to GitHub Pages` (`deploy-pages.yml`) skip pure documentation commits, reuse Bun and Next.js caches, and run independent lint, typecheck, format, and test checks in parallel.
3. **P2 — Deferred deep audits and analytics (runs after P1 passes on `main`):**
   - `Knip audit` (`knip-audit.yml`) triggers via `workflow_run` after `Oxlint compatibility verification` succeeds on `main` (and directly on pull requests / manual dispatch), caching `node_modules/.cache/knip`.
   - `Bundle analysis` (`bundle-analysis.yml`) triggers via `workflow_run` after `Deploy to GitHub Pages` succeeds on `main` (and manually), reusing the warmed `.next/cache`.
   - `CodSpeed` (`codspeed.yml`) is scoped to benchmark-relevant paths (`benchmarks/**`, `features/**`, `lib/**`, `package.json`, `bun.lock`) with Bun caching so native OIDC attribution stays intact without running on unrelated commits.
4. **P3 — Background security, macOS, and event-driven recovery:**
   - `CodeQL` (`codeql.yml`) defers `main` branch scans behind `Oxlint compatibility verification` (while keeping pull request, weekly scheduled, and manual runs) with concurrency control.
   - `iOS Native Validation` (`ios-native-validation.yml`) triggers only on iOS-relevant files and `native-v*` tags (never on Dashboard-only `package.json` or `ARCHITECTURE.md` changes).
   - `Recover unpublished Native release` (`recover-native-release.yml`) triggers only on `Publish OTA Bundle` completion or manual dispatch rather than every `main` push.
