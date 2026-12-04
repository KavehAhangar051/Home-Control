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

`CHILD_REPOS_TOKEN` must be a fine-grained token with **Contents: Read and write** access to all three child repositories:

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
