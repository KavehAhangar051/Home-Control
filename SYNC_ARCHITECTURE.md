# Bidirectional repository synchronization

## Repository map

| Parent folder | Child repository | Synchronization |
|---|---|---|
| `Dashboard/` | `KavehAhangar051/Home-Control-Dashboard` | Bidirectional Git subtree |
| `Hardware/` | `KavehAhangar051/Home-Control-Hardwar-Codes` | Bidirectional Git subtree |
| `Database/` | `KavehAhangar051/Home-Control-DB` | Bidirectional Git subtree |

The parent and child repositories are peers for source changes. A developer or coding agent may commit a module change to `main` in either location. The synchronization workflow merges child history into the parent folder and then splits the merged subtree back to the child repository. The original commit history is retained; the workflow does not replace a folder with a snapshot.

## Event flow

1. A push to a child repository's `main` dispatches `sync-modules.yml` in the parent repository.
2. A push to a module folder in the parent's `main` starts the same workflow directly.
3. The parent workflow fetches each child `main`, merges its commit with `git subtree merge`, and pushes the resulting parent history.
4. It then runs `git subtree split` for that folder and pushes the split commit to the matching child `main`.
5. A concurrent child update is fetched and reconciled in a bounded retry loop. No force push is used.

The workflow is serialized with a queue so concurrent requests are not silently cancelled. A child push made by the parent workflow may cause one additional no-op synchronization request; it does not create an endless loop because already-integrated commits are detected.

## Conflict policy

- Non-conflicting edits from both repositories are merged and propagated in both directions.
- A same-file conflict stops the workflow and reports the conflicted paths.
- The workflow never resolves conflicts with `--ours`, `--theirs`, `reset --hard`, or a snapshot overwrite.
- Resolve the conflict by preparing the intended combined content and making both sides converge, then dispatch synchronization again. Do not force-push either repository.

## Required repository secrets

Configure these secrets before expecting automatic cross-repository synchronization:

### In `Home-Control`

`CHILD_REPOS_TOKEN` must be able to read and write module content in all three child repositories. It is used for both subtree synchronization and automated product-tag creation.

- Fine-grained PAT: **Contents: Read and write** on all three child repositories. If the sync workflow must push files under `.github/workflows/`, also grant **Workflows: Read and write**.
- Classic PAT: keep the existing repository access and include the **`workflow`** scope. Fine-grained PATs need **Workflows: Read and write** when automation must add or modify workflow files.
- This permission is also required when creating a GitHub Release against a tag commit that changes files under `.github/workflows/`. The one-time OTA compatibility release points to such a commit, so its creation is blocked until this permission is granted.
- The current `CHILD_REPOS_TOKEN` can synchronize ordinary files but does not currently have the required workflow permission. Update the secret before running the compatibility-release workflow or syncing workflow-file changes.

- `Home-Control-Dashboard`
- `Home-Control-Hardwar-Codes`
- `Home-Control-DB`

### In each child repository

Add `PARENT_SYNC_TOKEN` with **Actions: write** permission on `Home-Control`, so the child workflow can dispatch the parent's `sync-modules.yml`.

Use dedicated least-privilege tokens. Never place token values in source files or logs. Rotate a token if it is exposed.

## Operational rules

- All automation targets `main`; no workflow force-pushes or runs `git pull`.
- Keep direct commits grouped and meaningful.
- Do not edit both copies of a module independently in one task.
- Run `workflow_dispatch` on the parent workflow to request a manual reconciliation.
- If a sync run fails, inspect its log before retrying. A conflict or permission failure must be corrected, not bypassed.


## Automatic product release tags

After the bidirectional synchronization script has successfully reconciled all modules, the parent workflow checks the Dashboard child repository's canonical `version.json` and `package.json` against the parent `Dashboard/` subtree.

- A release tag is created only when a Dashboard or Native SemVer is strictly higher than its immutable legacy baseline and the latest published tag for that track.
- Ordinary code pushes that do not advance a product version do not create tags or releases.
- The parent workflow validates the synchronized Dashboard package and checks before creating any tag. It then creates the tag in `Home-Control-Dashboard` at the exact synchronized child `main` commit.
- Dashboard tags (`dashboard-vX.Y.Z`) start OTA packaging. Native tags (`native-vX.Y.Z`) start Android APK/AAB packaging.
- The workflow uses the existing `CHILD_REPOS_TOKEN` secret (Contents: Read and write on the Dashboard child repository). It must be a PAT or GitHub App token capable of triggering downstream tag-push workflows; the repository's `GITHUB_TOKEN` is not suitable for this cross-repository release trigger.
- If validation, synchronization, token permissions, or tag creation fails, the workflow fails and does not claim a release. Existing tags are immutable and never moved or replaced.
- No additional secret is required when the existing `CHILD_REPOS_TOKEN` has the documented permissions.
