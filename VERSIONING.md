# Versioning policy

Home Control Dashboard follows [Semantic Versioning 2.0.0](https://semver.org/).

## Independent version tracks

The canonical source is `version.json`:

- `dashboard`: version of the web UI and OTA bundle.
- `native`: version of Android-native code, Capacitor plugins, permissions, and platform configuration.
- `androidVersionCode`: positive, monotonically increasing Android integer. It is not a user-facing version.

`package.json.version` must always equal `version.json.dashboard`. CI validates this invariant before a release.

## When to increment

- PATCH: backward-compatible bug fixes (`1.4.2` → `1.4.3`).
- MINOR: backward-compatible features (`1.4.2` → `1.5.0`).
- MAJOR: incompatible behavior or contract changes (`1.4.2` → `2.0.0`).
- Prereleases use SemVer suffixes such as `2.0.0-alpha.1`, `2.0.0-beta.1`, and `2.0.0-rc.1`. Stable OTA releases are published without prerelease suffixes.

Use Conventional Commit messages: `fix:` for fixes, `feat:` for features, and `type(scope)!:` plus a `BREAKING CHANGE:` footer for breaking changes. These commit types guide the human release decision; they do not silently mutate versions.

## Release procedure

1. Decide whether the change affects the dashboard, native app, or both.
2. Update `version.json.dashboard` and `package.json.version` together for a dashboard release.
3. For a native release, update `version.json.native` and increase `androidVersionCode`. Never reuse an Android version code.
4. Run `bun run version:check`, then the normal lint, typecheck, and test gates.
5. Commit the release metadata. Create `dashboard-vX.Y.Z` for a dashboard release, or `native-vX.Y.Z` for a native-only release. If both tracks change, use the dashboard tag; that release includes the APK built from both version values.
6. Push the commit and tag to `main`. Manual workflow dispatch requires the existing matching tag.

A dashboard-only OTA release does not change the native version or Android version code. Native changes still require an APK. Reusing an already-published SemVer version is prohibited; make a new patch release instead.

## Migration baseline

The initial SemVer baseline is `1.0.714`. This intentionally advances beyond the legacy four-component build label `1.0.713.1`; old run-number tags such as `ota-713-1` are legacy identifiers, not SemVer releases.
