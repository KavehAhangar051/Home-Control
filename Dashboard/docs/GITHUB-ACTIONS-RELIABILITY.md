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
