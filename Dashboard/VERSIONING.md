# Versioning Policy — Home-Control-Dashboard

## 1. Priority Order on Conflict
1. Safety & hardware action boundaries (`docs/AI-HARDWARE-ACTION-BOUNDARY.md`)
2. Architecture contract & repository conventions (`.ai-architect/architecture-contract.yaml` and `AGENTS.md`)
3. Versioning rules in this guide

## 2. Version Tracking
- Keep `version.json` and release notes aligned with user-facing or protocol/schema changes.
- Avoid unrequested edits to `version.json` or release artifacts during unrelated feature or bugfix tasks.
- Report exact verification checks and any unexecuted checks when updating version or release state.


## Release automation

- Dashboard and Native release tags are created by the parent `Home-Control` synchronization workflow; do not create or move product tags manually.
- A Dashboard OTA tag is requested only after the child deployment workflow passes quality checks, builds the static export, and completes the configured Pages deployment. The parent verifies the exact deployed commit before creating `dashboard-vX.Y.Z`.
- Native tags are considered after successful parent/child synchronization and monotonic SemVer plus Android `versionCode` validation. The corresponding `native-vX.Y.Z` tag starts the signed Android APK/AAB pipeline.
- The parent repository is a Bun workspace containing `Dashboard/`; its root `bun.lock` is regenerated after synchronization before release validation. The child `bun.lock` remains the standalone lockfile for this repository.
