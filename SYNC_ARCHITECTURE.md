# Bidirectional repository synchronization

## Repository map

| Parent folder | Child repository | Synchronization |
|---|---|---|
| `Dashboard/` | `KavehAhangar051/Home-Control-Dashboard` | Bidirectional Git subtree |
| `Hardware/` | `KavehAhangar051/Home-Control-Hardwar-Codes` | Bidirectional Git subtree |
| `Database/` | `KavehAhangar051/Home-Control-DB` | Bidirectional Git subtree |
| `Dashboard/` mirror in mobile repository | `KavehAhangar051/Home-Control-Mobile-Expo-React-Native/Dashboard/` | Dashboard-only Git subtree mirror |

The first three rows are the existing parent/child module relationships. The mobile repository is a third peer for **the Dashboard subtree only**; its application source under `apps/mobile/` is not imported into `Home-Control` and is never sent to `Home-Control-Dashboard`.

## Event flow

1. A push to a child repository's `main` dispatches `sync-modules.yml` in the parent repository. The mobile repository dispatches only when `Dashboard/**` changes; changes under `apps/mobile/**` remain local to that repository.
2. A push to a module folder in the parent's `main` starts the same workflow directly.
3. The parent workflow reconciles the three original child modules using `git subtree merge` and pushes the resulting parent history.
4. The coordinator extracts the mobile repository's `Dashboard/` directory with `git subtree split` and merges only that split into `Home-Control/Dashboard`.
5. The canonical Dashboard child sync runs again so mobile-originated Dashboard changes are propagated to `Home-Control-Dashboard/main`.
6. The coordinator fetches the updated parent Dashboard subtree, then adds or merges it at `Dashboard/` in the mobile repository. The root mobile application and all other mobile-only files are preserved.
7. A concurrent child update is fetched and reconciled in a bounded retry loop. No force push is used.

The parent workflow is serialized with a queue so concurrent synchronization requests are not silently cancelled. A commit produced by the coordinator may queue one additional no-op request; already-integrated subtree history is detected, so this does not create an endless loop.

## Conflict policy

- Non-conflicting edits from the three Dashboard copies are merged and propagated.
- A same-file Dashboard conflict stops the workflow and reports the conflicted paths.
- The workflow never resolves conflicts with `--ours`, `--theirs`, `reset --hard`, or a snapshot overwrite.
- The `apps/mobile/` tree is outside all Dashboard subtree operations and must never be pushed to either Dashboard repository.
- Resolve conflicts by preparing the intended combined Dashboard content, then request synchronization again. Do not force-push either repository.

## Required repository secrets

Configure these secrets before expecting automatic cross-repository synchronization.

### In `Home-Control`

Expand the existing `CHILD_REPOS_TOKEN` so it has **Contents: Read and write** access to all four child repositories:

- `Home-Control-Dashboard`
- `Home-Control-Hardwar-Codes`
- `Home-Control-DB`
- `Home-Control-Mobile-Expo-React-Native`

The token must be able to clone and push the new private mobile repository. If it is a fine-grained PAT, explicitly add the new repository to its selected repository access.

### In `Home-Control-Mobile-Expo-React-Native`

Add `PARENT_SYNC_TOKEN` as an Actions secret. It must have **Actions: Read and write** permission on `KavehAhangar051/Home-Control`, allowing this repository to dispatch the parent's `sync-modules.yml` after a Dashboard subtree push.

The existing `PARENT_SYNC_TOKEN` in `Home-Control-Dashboard` remains responsible for dispatching the central coordinator from the canonical Dashboard repository.

Use dedicated least-privilege tokens. Never place token values in source files or logs. Rotate a token if it is exposed.

## First-time bootstrap

1. Create the mobile repository and its independent Expo scaffold.
2. Add or expand the two secrets/permissions described above.
3. Manually dispatch `sync-modules.yml` in `Home-Control` on `main`.
4. The coordinator sees that the new repository has no `Dashboard/` directory, skips importing a nonexistent subtree, and seeds `Dashboard/` from the already-reconciled parent.
5. Verify that `Dashboard/` appears in the mobile repository and that `apps/mobile/` remains unchanged.

## Operational rules

- All automation targets `main`; no workflow force-pushes or runs `git pull`.
- Keep direct commits grouped and meaningful.
- Do not edit multiple copies of the same Dashboard source independently in one task.
- Run `workflow_dispatch` on the parent workflow to request a manual reconciliation.
- A successful dispatch means synchronization was queued; it does not by itself prove the run completed.
- The mobile repository is not a folder-level child of `Home-Control`; only its Dashboard subtree is shared.

## Automatic product release tags

After synchronization, the parent workflow checks the Dashboard child repository's canonical `version.json` and `package.json` against the parent `Dashboard/` subtree.

- A release tag is created only when a Dashboard or Native SemVer is strictly higher than its immutable legacy baseline and the latest published tag for that track.
- Ordinary code pushes that do not advance a product version do not create tags or releases.
- The parent workflow validates the synchronized Dashboard package and checks before creating any tag. It then creates the tag in `Home-Control-Dashboard` at the exact synchronized child `main` commit.
- Dashboard tags (`dashboard-vX.Y.Z`) start OTA packaging; Native tags (`native-vX.Y.Z`) start Android APK/AAB packaging.
- The existing `CHILD_REPOS_TOKEN` must remain able to trigger the downstream tag-push workflows.
- If validation, synchronization, token permissions, or tag creation fails, the workflow fails and does not claim a release. Existing tags are immutable and never moved or replaced.
