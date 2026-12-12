# Module Repository Sync

`Home-Control` is the parent workspace. The three child repositories remain independently usable repositories, and Git Subtree preserves their commit history while synchronizing module folders.

| Parent folder | Child repository |
| --- | --- |
| `Hardware/` | `KavehAhangar051/Home-Control-Hardwar-Codes` |
| `Database/` | `KavehAhangar051/Home-Control-DB` |
| `Dashboard/` | `KavehAhangar051/Home-Control-Dashboard` |

## What happens on a push?

- A push to a module folder in the parent triggers the parent workflow. It fetches each child repository's latest `main`, reconciles child commits into their matching folders, then splits and pushes each module back to its child repository.
- A push to a child repository requests an immediate parent run through that child's `.github/workflows/sync-to-parent.yml`.
- The immediate dispatch is an optimization, not a dependency: if `PARENT_SYNC_TOKEN` is missing or cannot dispatch the workflow, the child workflow emits a warning and exits successfully.
- The parent workflow also runs every 10 minutes on `main`. This scheduled reconciliation is the fallback that discovers child-only commits even when immediate dispatch is unavailable.
- If the same change is already present, Git reports the subtree as up to date; synchronization must not create a content change just to trigger another run.

## Required secrets

### In the parent repository: `KavehAhangar051/Home-Control`

The repository secret `CHILD_REPOS_TOKEN` must have access to all three child repositories with **Contents: Read and write** permission. The parent workflow uses it to fetch and push child histories.

### In each child repository

For immediate reverse synchronization, configure `PARENT_SYNC_TOKEN` as a repository Actions secret. The fine-grained token should be restricted to `KavehAhangar051/Home-Control` and grant **Actions: Read and write** permission so the child can dispatch `sync-modules.yml`.

The scheduled parent workflow does not use `PARENT_SYNC_TOKEN`; it uses `CHILD_REPOS_TOKEN` from the parent repository. Never commit token values or print them in logs.

## Commit messages and history

- The workflow uses Git Subtree without `--squash`, preserving the original child commit history.
- Original commit messages, authors, and timestamps are retained when imported. Synchronization may add a merge commit such as `chore(sync): reconcile Hardware from KavehAhangar051/Home-Control-Hardwar-Codes`.
- A commit created in the parent and split into a child may have a different Git object SHA because the subtree path and parent graph differ. Do not assume identical hashes across repositories.
- The workflow never force-pushes. If the same lines were changed differently in parent and child, synchronization stops with a conflict rather than discarding either side. Resolve the combined content and request synchronization again.

## Recommended working style

Work in either the parent or the matching child repository, not both copies independently at the same time. Use informative Conventional Commit messages such as `feat: add module health status endpoint`, `fix: handle reconnect after socket timeout`, or `docs: clarify dashboard configuration`.
