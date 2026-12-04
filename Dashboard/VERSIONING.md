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

## Release tracks

### Dashboard-only release

1. Update version.json.dashboard and package.json.version to the same higher SemVer.
2. Run bun run version:check, lint, typecheck, and tests.
3. Commit the metadata and code to main.
4. Create and push the matching tag dashboard-vX.Y.Z on that commit.

Only this tag builds and publishes home-control-ota.zip. A normal push to main deploys the website but MUST NOT create an OTA release.

### Native release

1. Update version.json.native to a higher SemVer.
2. Increase androidVersionCode above every previously published Native release code. Never reuse a code.
3. Commit the metadata and native code to main.
4. Create and push the matching tag native-vX.Y.Z on that commit.

Only this tag builds the APK and AAB. Android versionName and versionCode are stamped from canonical metadata. CI run numbers never determine product versions.

If both tracks change in one commit, update both tracks and create both matching tags on that same commit.

## Release safety gates

On every relevant push, CI also verifies that current metadata is not lower than any published SemVer tag. Before publishing, CI verifies strict SemVer syntax and prerelease ordering, package/dashboard equality, tag-to-metadata equality, tag ancestry from main, strictly increasing versions per track beyond the immutable legacyBaseline floors, and strictly increasing Android versionCode for Native releases beyond the legacy code floor.

OTA and Android artifacts are created as draft releases and become public only after asset verification. Published versions are immutable. If a release has a defect, publish a higher PATCH version; do not replace or reuse its version/tag.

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


## Release readiness across the parent and child repositories

When a release-ready change is committed under `Home-Control/Dashboard`, wait for the parent synchronization workflow to finish successfully and confirm that `Home-Control-Dashboard/main` contains the synchronized commit before creating a release tag. Create `dashboard-vX.Y.Z` or `native-vX.Y.Z` only in `Home-Control-Dashboard`, where the release workflows run. Do not tag a pending or failed synchronization.
