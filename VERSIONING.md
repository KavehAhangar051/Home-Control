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

## Release history ownership

[CHANGELOG.md](CHANGELOG.md) is the single canonical, user-facing history for Dashboard and Native product changes. Keep version-specific feature summaries there. This file defines version metadata, compatibility, tag creation, release automation, publication and recovery policy; do not duplicate release notes here.

Legacy run-number migration facts remain in the migration baseline because they are compatibility constraints, not release notes.

## Release tracks

### Dashboard-only release

1. Update version.json.dashboard and package.json.version to the same higher SemVer.
2. Run bun run version:check, lint, typecheck, and tests.
3. Commit the metadata and code to main.
4. The `Deploy to GitHub Pages` workflow runs Quality gates and builds the static export. After a successful Pages deployment, its final job dispatches the parent synchronization workflow with the exact deployed commit SHA. If Pages hosting is disabled, a successful Quality + static-export build is accepted for Capacitor OTA delivery. The parent creates `dashboard-vX.Y.Z` only after synchronization confirms the same Dashboard version and no runtime-source changes since that deployment. Never create the Dashboard tag manually.

Only this tag builds and publishes `home-control-ota.zip`. A normal push/sync does not create a Dashboard product Release before deployment succeeds. The tag workflow creates a draft Release, uploads and verifies the ZIP, then publishes the Release. The in-app updater cannot discover a bare tag, draft Release, or Actions artifact.

### Native release

1. Update version.json.native to a higher SemVer.
2. Increase androidVersionCode above every previously published Native release code. Never reuse a code.
3. Commit the metadata and native code to main.
4. After successful bidirectional synchronization, the parent Home-Control workflow validates the Dashboard and automatically creates the matching tag native-vX.Y.Z on the synchronized child main commit. Verify the tag and Android build workflow; do not create the tag manually.

Only this tag builds the APK and AAB. Android versionName and versionCode are stamped from canonical metadata. CI run numbers never determine product versions. The workflow creates the draft Release, attaches the universal APK, all four ABI APKs, AAB and checksums, verifies every asset digest and publishes only after validation.

If Android compilation, signing, APK/AAB verification, or provenance succeeds but the final GitHub Release publication step fails, use the `Recover unpublished Native release` workflow. It reuses the verified artifact from the original successful tag run, validates its checksums and attestations, and publishes against the existing immutable tag without rebuilding or changing product versions.

If both tracks change in one commit, update both tracks and create both matching tags on that same commit.

## Release safety gates

On every relevant push, CI also verifies that current metadata is not lower than any published SemVer tag. Before publishing, CI verifies strict SemVer syntax and prerelease ordering, package/dashboard equality, tag-to-metadata equality, tag ancestry from main, strictly increasing versions per track beyond the immutable legacyBaseline floors, and strictly increasing Android versionCode for Native releases beyond the legacy code floor.

OTA and Android artifacts are created as draft releases and become public only after asset verification. Published versions are immutable. If a release has a defect, publish a higher PATCH version; do not replace or reuse its version/tag.

OTA delta packaging is capped at 80 per-file assets per release. If the static export contains more than 80 files, the optional delta manifest/assets are omitted and the verified full ZIP is published instead; this bounds serial upload time to roughly 80 seconds. Eligible delta assets are still uploaded serially with a minimum one-second interval to respect GitHub content-creation and secondary-rate limits. Transient upload failures use bounded backoff; do not parallelize release-asset uploads. If optional per-file delta uploads still fail after retries, `.github/workflows/ota-release.yml` omits the incomplete delta manifest and proceeds to verify and publish the already-uploaded, attested full `home-control-ota.zip` so the release is never left stuck as a draft.

If a Dashboard OTA workflow still fails after uploading the full ZIP, recovery (`.github/workflows/publish-ota-draft.yml`) resolves the draft release by database ID via `gh release view` (never `/releases/tags/<tag>`, which returns HTTP 404 for drafts), downloads the existing draft ZIP, verifies GitHub's SHA-256 digest and the original workflow attestation, validates the bundle, removes any incomplete optional delta manifest, and publishes the full-ZIP fallback. Recovery never replaces an existing release asset.

The OTA and Native update clients discover only published, non-prerelease `dashboard-v*` and `native-v*` releases using lightweight `git/matching-refs` and bounded descending `releases/tags/<tag>` probes (never `/releases?per_page=100`). A tag whose release is still building or in draft never blocks updates: the client resolves the newest published verified release and optionally displays a non-blocking status notice (`pendingReleaseVersion`) for the newer in-progress tag. The client bypasses the HTTP cache for release discovery and strictly verifies official download URLs and SHA-256 digests before download.

Native Android APK/AAB publication normally completes in the `publish-android` job of `.github/workflows/ota-release.yml`. `.github/workflows/recover-native-release.yml` also runs after any completed Native tag workflow: if final Release publication failed after the verified package artifact was saved, it reuses that artifact, checks checksums and attestations, and completes publication. A Native tag alone does not make an APK downloadable.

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

This authorization does not apply to analysis, explanation, review, or planning-only requests; requests explicitly limited to code changes without publication; or requests that explicitly say not to release. If the affected release track or publication impact is materially ambiguous, the agent must stop before publishing and ask one focused question.

### Release decision matrix

| Change scope | Version track | Release tag | Expected artifact |
|---|---|---|---|
| Dashboard UI, frontend logic, web assets, OTA runtime behavior | Dashboard | dashboard-vX.Y.Z | OTA ZIP |
| Android source, Capacitor/native plugins, permissions, Gradle/native build config, native-only dependencies | Native | native-vX.Y.Z | APK and AAB |
| Changes affecting both shipped tracks | Both | Both matching tags on the same verified commit | OTA ZIP, APK, AAB |
| Documentation, tests, CI, or internal tooling only, without shipped runtime changes | None | No product tag | No product release |

A Dashboard-only release must not increment the Native version or Android versionCode. A Native-only release must not increment the Dashboard version. For a combined release, update both independent tracks. Never invent a Hardware or Database release tag; those repositories currently have no independent product release track defined here.

### Mandatory release sequence

1. Classify actual code impact before editing and inspect current version.json, package.json, published tags, and release history.
2. Choose PATCH/MINOR/MAJOR based on compatibility and behavior impact. Never lower, reuse, or overwrite a version.
3. Update only affected version fields. For Dashboard, keep package.json.version equal to version.json.dashboard. For Native, increase androidVersionCode above every previously published value.
4. Run relevant, practical checks such as bun run version:check and focused tests. Full verification and Build commands are optional and are not commit prerequisites; record their actual status.
5. Commit the complete change and version metadata to main with a meaningful Conventional Commit, then push directly to main.
6. Do not wait for parent synchronization, GitHub Pages, tag-triggered workflows, builds, or artifact publication before reporting the successful push. The parent synchronization workflow creates matching release tags for newer product versions; do not create duplicate tags manually.
7. The tag-triggered release workflow owns GitHub Release creation, package upload, digest/provenance verification and publication. Do not manually create a duplicate Release. Report the exact commit, version bumps and expected tags; mark tag creation, Release publication, workflow results and artifacts as unverified unless already visible. A successful push is not proof of publication.
8. If a push is rejected or a protection rule blocks it, report the exact failure. Never bypass rulesets, force-push, delete/reuse tags, or rewrite history.

All Git changes remain on main. Never run git pull, force-push, or rewrite history.


## Release automation and recovery contract

- `dashboard-v*` and `native-v*` tags trigger `.github/workflows/ota-release.yml`; this is the primary Release publisher for both tracks.
- Dashboard recovery uses the retained `Home-Control-OTA-Bundle` artifact created after attestation verification.
- Native recovery uses the original `Home-Control-Dashboard-APK` artifact. Recovery never rebuilds or replaces an immutable published package.
- If no verified artifact exists, no Release is published. Fix the failed build/signing step and use a higher product version; never create an empty Release.
- Operational steps and required assets are in [docs/native/RELEASE-OPERATIONS.md](docs/native/RELEASE-OPERATIONS.md).

## Retention policy and track-bump validation

- **5-version retention window:** `.github/workflows/release-retention.yml` runs `scripts/cleanup-github-releases.mjs` automatically whenever a GitHub Release is published (`release: [published]`) or a release/recovery workflow completes. It retains strictly the **latest 5 published SemVer releases and matching tags** for `dashboard-v*` and **latest 5 published SemVer releases and matching tags** for `native-v*`, while pruning version #6 and older, abandoned drafts, and legacy `ota-*` / `android-build-*` entries. Fresh in-flight drafts (<45 minutes old) newer than the latest published version are protected until publication finishes.
- **Tag protection ruleset requirement:** Automatic pruning of `dashboard-v*` and `native-v*` tags older than the latest 5 requires `ADMIN_GITHUB_TOKEN` (Repository Admin) to be allowed in the bypass list of `rulesetNumberOne` (or removing only the `deletion` rule while keeping `update` and `non_fast_forward` immutability active). Release cleanup runs unconditionally even if tag deletion is restricted.
- **Track-bump CI guard (`bun run version:tracks`):** `scripts/check-track-version-bump.mjs` runs inside `.github/workflows/version-policy.yml` and fails whenever shipped Dashboard runtime files (`app/`, `components/`, `features/`, `lib/`, `public/`, `styles/`, `next.config.*`) or shipped Native files (`android/`, `lib/capacitor/` except `lib/capacitor/usePlatformRuntime.ts`, `scripts/native/`, Android preparation scripts, `capacitor.config.*`) change since the latest track tag without advancing the corresponding `version.json` track (and `androidVersionCode` for Native).
- `lib/capacitor/usePlatformRuntime.ts` is a React-only adapter that reads the existing Capacitor bridge to choose Dashboard navigation/UI. It ships as Dashboard/OTA JavaScript and does not modify Android sources, native plugin APIs, permissions, lifecycle or APK packaging; changes to this hook therefore require only the Dashboard track.
