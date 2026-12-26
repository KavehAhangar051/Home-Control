# Bidirectional module synchronization

## Repository map

| Parent folder | Child repository | Synchronization |
|---|---|---|
| `Dashboard/` | `KavehAhangar051/Home-Control-Dashboard` | Bidirectional Git subtree |
| `Hardware/` | `KavehAhangar051/Home-Control-Hardwar-Codes` | Bidirectional Git subtree |
| `Database/` | `KavehAhangar051/Home-Control-DB` | Bidirectional Git subtree |

These are the three canonical parent/child module relationships. Each module has one dedicated child repository; the corresponding folder in `Home-Control` is its synchronized copy.

## Event flow

1. **Any push to `main` in a child repository** starts that child repository's `sync-to-parent.yml` workflow, which immediately dispatches `sync-modules.yml` in `Home-Control`.
2. **Any push to `Home-Control/main`** starts `sync-modules.yml` without path filters, so even root-level or workflow-only commits reconcile all three modules.
3. The coordinator fetches each child repository's `main`, reconciles child commits into the matching parent folder with `git subtree merge`, and pushes the updated parent history.
4. It then creates the matching subtree split and pushes that history back to the child's `main`.
5. Concurrent child updates are fetched and reconciled in bounded retry loops. No force push is used.

A daily reconciliation at 04:17 UTC remains only as a safety net; event-driven main-branch pushes are the primary trigger. The parent workflow is serialized so concurrent synchronization requests are queued rather than silently cancelled. A commit produced by the coordinator may queue one additional no-op request; already-integrated subtree history is detected, preventing an endless loop.

## Parent Bun workspace lockfile

The parent root `package.json` declares `Dashboard/` as a Bun workspace. When Bun runs inside that workspace, it resolves dependencies from the parent root `bun.lock`, not the child repository's standalone `Dashboard/bun.lock`.

After reconciling child modules, `sync-modules.yml` runs `bun install --lockfile-only --ignore-scripts` at the parent root and commits any resulting root lockfile update to `main` before Dashboard validation or release-tag creation. The child `Dashboard/bun.lock` remains independently maintained for builds in `Home-Control-Dashboard`.

## Conflict policy

- Non-conflicting changes are merged and propagated in both directions.
- The coordinator may automatically reconcile conflicts only in the known release-metadata files: `<module>/package.json`, `<module>/version.json`, and `<module>/CHANGELOG.md`.
- JSON metadata is merged structurally against Git's actual merge-base, parent, and child stages. Disjoint fields from both sides are retained; `version`, `dashboard`, and `native` use the highest valid SemVer; `androidVersionCode` uses the highest integer. If both sides make incompatible edits to the same field, or the legacy baseline differs, synchronization stops for manual review.
- Changelog sections from both sides are retained. Duplicate unchanged sections are emitted once, distinct release entries are retained, and newly imported entries are inserted in descending SemVer order within their own release track. If both sides rewrite the same section differently, synchronization stops for manual review.
- Every other same-file conflict remains a hard failure. The resolver never uses `--ours`, `--theirs`, `reset --hard`, snapshot overwrites, force pushes, or automatic selection of an entire side.
- A successful metadata reconciliation is committed as the original subtree merge, then the resulting parent tree is split and propagated back to the child. If any resolution or commit step fails, the merge is aborted and neither repository is advanced by that attempt.
- The resolver is covered by focused Node regression tests, which run before the synchronization script.

## Required repository secrets

Configure these secrets before expecting automatic cross-repository synchronization.

### In `Home-Control`

The existing `CHILD_REPOS_TOKEN` must have **Contents: Read and write** access to these three child repositories:

- `Home-Control-Dashboard`
- `Home-Control-Hardwar-Codes`
- `Home-Control-DB`

For a fine-grained personal access token, select only these repositories and grant the required Contents permission.

### In each child repository

Add `PARENT_SYNC_TOKEN` as an Actions secret. It must have **Actions: Read and write** permission on `KavehAhangar051/Home-Control`, allowing the child workflow to dispatch the parent's `sync-modules.yml` after a push to `main`.

A missing or insufficient token must fail the child synchronization-request workflow visibly; it must not be treated as a successful dispatch. Use dedicated least-privilege tokens. Never place token values in source files or logs. Rotate a token if it is exposed.

## Operational rules

- All synchronization automation targets `main`.
- No synchronization workflow force-pushes, rewrites history, or runs `git pull`.
- Keep direct commits meaningful and grouped.
- Do not edit both copies of the same module independently. Choose the natural starting repository and let synchronization propagate the change.
- Run `workflow_dispatch` on the parent workflow to request a manual reconciliation.
- A successful dispatch means synchronization was queued; it does not by itself prove the run completed.

## Automatic product release tags

After synchronization, the parent workflow checks the Dashboard child's canonical `version.json` and `package.json` against the parent `Dashboard/` subtree.

- Native tags are still considered after successful synchronization, and are created only when the Native SemVer is strictly higher than its immutable legacy baseline and latest published tag.
- Dashboard tags are deliberately withheld from ordinary push/sync runs. The Dashboard deployment workflow requests OTA publication only after Quality gates and the static build pass, and after GitHub Pages deployment succeeds when Pages is enabled.
- When Pages is disabled, a successful Quality + static-export build is an accepted OTA release gate; this keeps Capacitor OTA publication independent of optional public Pages hosting.
- The post-deploy request dispatches this workflow with the exact deployed Dashboard commit SHA. The parent validates that the synchronized child has the same Dashboard version and no runtime-source changes since that deployment before creating `dashboard-vX.Y.Z`.
- Root-level contributor guidance in `CONTRIBUTING.md` is classified as release-only documentation, like `VERSIONING.md` and `README.md`; it does not count as a runtime-source change after deployment.
- Dashboard tags (`dashboard-vX.Y.Z`) start OTA packaging; Native tags (`native-vX.Y.Z`) start Android APK/AAB packaging.
- The existing `PARENT_SYNC_TOKEN` must dispatch this workflow and the existing `CHILD_REPOS_TOKEN` must create immutable child tags and trigger downstream release workflows.
- If validation, synchronization, token permissions, deployment verification, or tag creation fails, no Dashboard release tag is created. Existing tags are immutable and never moved or replaced.
