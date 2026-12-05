# Home Control versioning and release policy

Home Control uses independent Semantic Versioning 2.0.0 tracks for the Dashboard/OTA bundle and the Android Native application.

## Canonical metadata

The only version source of truth is version.json:

- dashboard: version of the web dashboard and OTA bundle.
- native: version of Android-native code, Capacitor plugins, permissions, and native configuration.
- androidVersionCode: Android's monotonically increasing integer. It is not a user-facing version.
- schemaVersion: version of this metadata file's schema.

package.json.version MUST exactly equal version.json.dashboard. CI checks this on every relevant push and before every release. Android's generated Gradle file is stamped from version.json; workflow run numbers never determine product versions.

## Migration baseline

The previous pipeline used run-number identifiers rather than product versions. The highest published OTA identifier is ota-792-1; its Android package uses the legacy label 1.0.792.1 and versionCode 79201.

The one-time SemVer migration baseline is stored permanently in version.json under legacyBaseline. Do not lower or remove these floors:

| Track | Current baseline | Meaning |
|---|---:|---|
| Dashboard | 1.0.792 | Maps legacy ota-792-1 to 1.0.792 |
| Native | 1.0.792 | Maps legacy 1.0.792.1 to 1.0.792 |
| Android versionCode | 79201 | Last known published APK code; the first new Native release must use a greater code |

The OTA checker understands these legacy labels during migration. New releases MUST use SemVer tags; legacy ota-* tags are ignored.

**One-time client migration bridge:** Dashboard 1.0.792 clients only discover legacy `ota-*` releases. The dedicated parent workflow `Publish legacy OTA compatibility bridge` publishes `ota-793-1` as a compatibility alias containing byte-identical `home-control-ota.zip` from `dashboard-v1.0.793`, with the same verified SHA-256 digest. This alias is not a separate product release or build. The updated checker normalizes `ota-793-1` to `1.0.793`; all subsequent product releases remain SemVer-only. The workflow uses `CHILD_REPOS_TOKEN`; that token must include the classic `workflow` scope or fine-grained `Workflows: Read and write` permission because the source commit includes workflow-file changes.

## SemVer increment rules

Use the same rules independently for Dashboard and Native:

- PATCH: backward-compatible fixes, e.g. 1.4.2 to 1.4.3.
- MINOR: backward-compatible functionality, e.g. 1.4.2 to 1.5.0.
- MAJOR: breaking changes, e.g. 1.4.2 to 2.0.0.
- Prereleases: 1.5.0-alpha.1, 1.5.0-beta.1, 1.5.0-rc.1. They sort below the corresponding stable release.

Conventional Commits are required for readable history and release decisions:

- fix: normally indicates a PATCH.
- feat: normally indicates a MINOR.
- type(scope)!: or a BREAKING CHANGE footer indicates a MAJOR.

Commit types guide the release decision; they do not silently modify versions.

## Dashboard release notes

From 1.8.16 onward, release notes are maintained in [CHANGELOG.md](CHANGELOG.md). That file is the single authoritative source for dashboard version entries. The summaries below are preserved for versions 1.8.15 and earlier that were not written in Keep a Changelog format at the time.

<a id="dashboard-release-history-before-1816"></a>

### Dashboard 1.8.15

- Replaces per-node workflow incoming-signal summary allocations with a compact bitmask in the precompiled evaluator. Preserves incoming-edge traversal order, cycle handling, timer/segment/group evaluation and action dispatch. Dashboard-only PATCH optimization.

### Dashboard 1.8.14

- Merges optimistic digital and analog state for batch pin actions in one Zustand update, skipping unchanged values while preserving the existing gateway dispatch, rollback, timer and device protocol behavior. Corrects the magnetic-target benchmark to reuse the gesture-scoped validator used by the live pointer path. Dashboard-only PATCH optimization.

### Dashboard 1.8.13

- Extends the opt-in browser performance report with Long Animation Frame timing breakdowns and bounded attribution for the three longest contributing main-thread scripts. Script query strings and fragments are excluded; collection remains local and production-opt-in. No ESP32, MQTT, persistence, Native or backend behavior changes. Dashboard-only PATCH.

### Dashboard 1.8.12

- Removes redundant recursive JSON-tree validation from MQTT `state_sync` record parsing after `JSON.parse`, while retaining the existing field-level type and range checks. Two CodSpeed CPU Simulation runs measured the full snapshot parser at 0.9438–0.9439 ms versus the 1.0275 ms baseline (about 8.1% lower modeled CPU time). MQTT payloads, ESP32 protocol semantics, state ordering, acknowledgements, and timer behavior are unchanged. Dashboard-only PATCH.

### Dashboard 1.8.11

- Removes permanent `will-change` and `backface-visibility` promotion hints from Canvas perimeter sparks and Workflow signal particles. Existing CSS/WAAPI transforms, artwork, timing, reduced-motion behavior, and page-visibility pausing remain unchanged. Dashboard-only PATCH optimization; no Native, ESP32, MQTT, persistence, or backend contract changes.

### Dashboard 1.8.10

- Prepares Spatial scene shaders through Three.js `WebGLRenderer.compileAsync()` before the first draw and repeats preparation after WebGL context restoration. Software-renderer pacing, scene contents, interactions, and all ESP32/MQTT/backend contracts remain unchanged. Dashboard-only PATCH release.

### Dashboard 1.6.3

- Keeps registered-segment rows geometrically stable when delete confirmation opens on mobile. Presentation-only; segment records, GPIO validation, MQTT commands, persistence, Cloudflare synchronization and Native behavior are unchanged.

### Dashboard 1.6.1

- Reuses the spatial renderer's raycast target and intersection buffers instead of allocating them on each hover probe.
- Reuses Three.js world matrices already prepared by the WebGL render pass for CSS3D overlay projection.
- Skips unchanged node transforms and updates selection, drag, hover and active-state materials only for affected nodes; avoids redundant drawing-buffer resizes when effective DPR is unchanged.
- Dashboard-only PATCH release. No Native version, Android versionCode, ESP32 behavior, MQTT protocol, persistence schema or device command semantics changed.

## Release tracks

### Dashboard-only release

1. Update version.json.dashboard and package.json.version to the same higher SemVer.
2. Run bun run version:check, lint, typecheck, and tests.
3. Commit the metadata and code to main.
4. After successful bidirectional synchronization, the parent Home-Control workflow validates the Dashboard and automatically creates the matching tag dashboard-vX.Y.Z on the synchronized child main commit. Verify the tag and OTA workflow; do not create the tag manually.

Only this tag builds and publishes home-control-ota.zip. A normal push to main deploys the website but MUST NOT create an OTA release.

### Native release

1. Update version.json.native to a higher SemVer.
2. Increase androidVersionCode above every previously published Native release code. Never reuse a code.
3. Commit the metadata and native code to main.
4. After successful bidirectional synchronization, the parent Home-Control workflow validates the Dashboard and automatically creates the matching tag native-vX.Y.Z on the synchronized child main commit. Verify the tag and Android build workflow; do not create the tag manually.

Only this tag builds the APK and AAB. Android versionName and versionCode are stamped from canonical metadata. CI run numbers never determine product versions.

If Android compilation, signing, APK/AAB verification, or provenance succeeds but the final GitHub Release publication step fails, use the `Recover unpublished Native release` workflow. It reuses the verified artifact from the original successful tag run, validates its checksums and attestations, and publishes against the existing immutable tag without rebuilding or changing product versions.

If both tracks change in one commit, update both tracks and create both matching tags on that same commit.

## Release safety gates

On every relevant push, CI also verifies that current metadata is not lower than any published SemVer tag. Before publishing, CI verifies strict SemVer syntax and prerelease ordering, package/dashboard equality, tag-to-metadata equality, tag ancestry from main, strictly increasing versions per track beyond the immutable legacyBaseline floors, and strictly increasing Android versionCode for Native releases beyond the legacy code floor.

OTA and Android artifacts are created as draft releases and become public only after asset verification. Published versions are immutable. If a release has a defect, publish a higher PATCH version; do not replace or reuse its version/tag.

### GitHub Release API and workflow permission constraint

- The immutable SemVer tag is created first by the parent synchronization workflow. A release workflow must create the Release against that existing tag using `gh release create <tag> --verify-tag`.
- Do not pass `--target <tag-commit-sha>` when creating a Release with the built-in `GITHUB_TOKEN`. If that commit adds or modifies files under `.github/workflows/` relative to the default branch, GitHub requires the token's Workflows: write permission; that permission cannot be granted to `GITHUB_TOKEN`, and the API returns `403 Resource not accessible by integration`.
- Omitting `--target` avoids that permission boundary. The existing immutable tag remains the release identity; `target_commitish` is not proof of the tag's commit. Validate the Release `tag_name`, resolve the tag independently, and verify the attached asset digest and provenance.
- Apply this rule to Dashboard, Native, and recovery/finalization workflows. Do not work around it by replacing tags or weakening tag protection.

## GitHub repository protection

Configure GitHub Rulesets as follows:

1. In both repositories, protect main from force pushes and deletion. Keep direct pushes available because this project works directly on main.
2. In Home-Control-Dashboard, create tag rulesets targeting dashboard-v* and native-v*.
3. Restrict updates and deletion of those tags; allow creation only to the maintainer/release automation.
4. Keep release tags permanent. A new release always gets a new SemVer tag.

GitHub Rulesets are repository settings, not source files. They must be enabled in Settings, Rules, Rulesets by an account with repository administration access.

## Routine commands

- Validate metadata: bun run version:check
- Validate release history before a tag build: bun run version:history -- dashboard-vX.Y.Z or native-vX.Y.Z
- Full local checks: bun run check

The parent Home-Control repository and this child repository are synchronized bidirectionally using Git subtree history. Dashboard code changes may be committed to main in either repository; the synchronization workflow reconciles both histories and stops on conflicts. Do not independently edit both copies of the same file. Create dashboard-v* and native-v* release tags in this child repository because the release workflows run here.

## AI agent release execution policy

Every coding agent must read the repository-root AGENTS.md before inspecting or changing code and must read this document before any version or release decision. When working from the parent repository, it must also read the parent root AGENTS.md and the relevant module instructions.

### When implementation requests authorize publication

A user request to implement/fix a change and complete the work under this project's normal commit/push workflow authorizes the agent to perform the required version bump and publish the matching release tag(s) for affected shipped artifact(s). The agent must not ask for a second confirmation solely to perform these routine release steps.

This authorization does not apply to analysis, explanation, review, or planning-only requests; requests explicitly limited to code changes without publication; or requests that explicitly say not to release. If the affected release track or publication impact is materially ambiguous, the agent must stop before publishing and ask.
