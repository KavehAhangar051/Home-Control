---
description: Self-review a scoped branch diff against canonical policies before opening or merging a PR to main.
argument-hint: "[PR number or branch]"
---

# PR self-review

Read `AGENTS.md`, `Dashboard/AGENTS.md`, `Dashboard/docs/AGENT-INSTRUCTIONS.md`, and `Dashboard/VERSIONING.md`. Target: `$ARGUMENTS`.

1. Scope: `git status --short`, `git diff --stat`, and `gh pr diff <number>` (when a PR exists). Confirm only intended files are included and no secrets, build output, local env files, or generated Android output slipped in.
2. Policy checks: canonical authority preserved, hardware boundary respected, Persian RTL/keyboard/reduced-motion intact, module boundaries preserved, and version/release metadata untouched unless shipped runtime artifacts changed.
3. Verification: run the narrowest relevant checks from `/verify` and separate new failures from pre-existing baseline errors.
4. Delivery: work on the assigned branch only; push only that branch; open or merge a PR targeting `main` with `--merge` when authorized. Never force-push, rewrite history, run `git pull`, or delete release tags.
5. Report exact checks, failures, skipped steps, and anything requiring manual device or visual review.
