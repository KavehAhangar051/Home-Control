---
description: Audit parent/child subtree synchronization state and Dashboard/Native version metadata without publishing.
argument-hint: "[Dashboard | Hardware | Database | all]"
---

# Synchronization audit

Read `SYNC_ARCHITECTURE.md`, `Dashboard/VERSIONING.md`, and `.claude/rules/sync-and-release.md` before inspecting. Module: `$ARGUMENTS` (default: `all`).

Delegate the read-only reconciliation check to the `release-sync-auditor` agent. Do not modify files or create tags during an audit.

Inspect:
- `git status --short`, `git log --oneline -5`, and `git fetch origin main` (never `git pull`).
- Parity of `Dashboard/package.json.version` and `Dashboard/version.json.dashboard`; `npm run version:check` in `Dashboard/`.
- Latest published tags and whether any release state is stale or duplicated; tags are immutable and must never be deleted or moved.
- Whether root `bun.lock` and `Dashboard/bun.lock` are consistent with the current workspace declarations.
- Any same-file conflicts in synchronized subtrees; conflicts outside release metadata require manual review, never `--ours`/`--theirs`.

Report observed state, exact commands run, and any action that requires explicit user authorization. A successful sync dispatch is not evidence that reconciliation finished.
