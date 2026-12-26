# Native and OTA release operations

This is the operational source of truth for how a product version becomes an update visible inside the app.

## The critical distinction

A Git tag is a trigger, not an app update. The Android updater discovers **published GitHub Releases** and their verified assets.

| State | Meaning | Visible to updater |
|---|---|---|
| Git tag exists | A versioned source commit is selected | No |
| Actions build running | Package is being compiled and checked | No |
| Draft Release exists | Release record exists, but publication is incomplete | No |
| Published Release with required assets | Package metadata, digests and provenance have passed | Yes |

Never create an empty Release just to make a version appear. Never mark a draft as published before all required assets are verified.

## Who creates what

1. A shipped change updates the appropriate field(s) in `version.json`; Dashboard's `package.json.version` stays equal to `version.json.dashboard`.
2. The change is committed and pushed to `main`.
3. The parent `Home-Control` workflow reconciles the synchronized repositories. Native tags may be created after this synchronization.
4. Dashboard tags are created only when the `Deploy to GitHub Pages` workflow finishes Quality gates and the static build successfully, and its Pages deployment succeeds when hosting is enabled. If Pages is disabled, the validated static export is an accepted gate for Capacitor OTA. The final deployment job dispatches the parent workflow with the deployed commit SHA; the parent confirms the Dashboard version and verifies that no runtime files changed after that build before creating the immutable `dashboard-vX.Y.Z` tag. Do not create a duplicate tag manually.
5. The product tag starts `.github/workflows/ota-release.yml`.
6. The workflow creates the GitHub Release, uploads verified packages, checks SHA-256 asset digests and provenance, then publishes the Release.
7. The updater discovers the published Release and selects the correct artifact.

AI agents must not stop after changing `version.json` or pushing a commit and then claim the update is available. They must state the expected tag and Release pipeline, while marking downstream publication as unverified unless already visible. The owner explicitly prefers not to block development while Actions are running.

## Dashboard / OTA track

Tag: `dashboard-vX.Y.Z`

Required published asset: `home-control-ota.zip` with a valid GitHub SHA-256 digest. The OTA workflow verifies its attestation and optional delta manifest/assets. If optional delta assets fail, the verified full ZIP is the supported fallback.

The OTA workflow stores a 90-day `Home-Control-OTA-Bundle` Actions artifact immediately after package attestation verification and before Release creation. This is a recovery checkpoint, not an updater download source.

### Dashboard recovery

If the main `Publish OTA Bundle` run fails after that checkpoint:

1. `Finalize verified OTA draft` runs automatically for the failed `dashboard-v*` tag.
2. It downloads the exact original run's `Home-Control-OTA-Bundle` artifact.
3. It verifies workflow attestation, ZIP integrity, immutable tag, and SHA-256.
4. It creates a draft Release if the original run failed before creating one, or reuses the matching draft.
5. It attaches the ZIP only if missing, verifies the exact tag and asset digest, and publishes only after validation.

If the original run failed before the artifact checkpoint, recovery must fail visibly; no package can be fabricated. Inspect the failed build step and correct the underlying issue before retrying.

For deliberate manual recovery, open Actions → **Finalize verified OTA draft**, provide the exact Dashboard tag and original workflow run ID, and run it. Never pass a tag commit through `--target`; the immutable existing tag is the Release identity.

## Native Android track

Tag: `native-vX.Y.Z`

Required published assets:

- `Home-Control-Dashboard.apk` — universal compatibility installer.
- `Home-Control-Dashboard-arm64-v8a.apk`
- `Home-Control-Dashboard-armeabi-v7a.apk`
- `Home-Control-Dashboard-x86.apk`
- `Home-Control-Dashboard-x86_64.apk`
- `Home-Control-Dashboard.aab`
- `SHA256SUMS`

Each ABI-specific APK is a complete standalone installer built with `ndk.abiFilters`, not a configuration split requiring a base APK. All APKs/AAB must use the single persistent JKS signing key whose certificate SHA-256 is pinned in `docs/android-release-certificate.sha256`. The updater selects a device-compatible ABI APK; the universal APK remains a compatibility fallback. An AAB is not directly installable.

### Native recovery

The main tag workflow saves `Home-Control-Dashboard-APK` after signing, ABI checks, checksum generation and provenance attestation. The `Recover unpublished Native release` workflow now runs after **any completed** Native tag workflow, not only successful runs. It is a no-op when the Release is already published; when a verified artifact exists but final publication failed, it reuses that artifact, verifies checksums and attestations, fills missing draft assets, verifies all required assets, and publishes.

A missing/expired artifact or failed signing/build check is not recoverable by publishing. Fix the source failure and use a new higher version/tag; never replace an immutable published tag or package.

## Troubleshooting checklist

1. Confirm the exact product tag exists in this repository.
2. Open the matching **Publish OTA Bundle** Actions run; distinguish validation/build failure from Release upload/publication failure.
3. Open the Release by exact tag. Confirm it is **published**, not draft, and every required asset is present.
4. Check each asset has a positive size, official GitHub download URL, and SHA-256 digest; check the original workflow attestation.
5. For Dashboard, run **Finalize verified OTA draft** with the original run ID if automatic recovery did not complete.
6. For Native, run **Recover unpublished Native release** if the original run contains the verified package artifact.
7. If no verified artifact exists, do not create a blank Release. Fix the failed build/signing step and publish a higher version.

## Related sources

- [VERSIONING.md](../../VERSIONING.md)
- [AGENTS.md](../../AGENTS.md)
- [Android release signing](../ANDROID-RELEASE-SIGNING.md)
- [Android installation and verification](../ANDROID-INSTALLATION.md)
- [GitHub Releases](https://github.com/KavehAhangar051/Home-Control-Dashboard/releases)
