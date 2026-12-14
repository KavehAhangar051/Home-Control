# Plan 003: Pin GitHub Actions dependencies to immutable commits

> **Executor instructions:** Change only action references, their version comments, and the dedicated regression test. Do not alter workflow behavior or publish releases as part of this plan.
>
> **Drift check (run first):** git diff --stat d6929de..HEAD -- .github/workflows tests/workflow-action-pinning.test.mjs
>
> If any workflow changed after the planned baseline, re-read its full contents and re-count action references before editing.

## Status

- **Priority:** P1
- **Effort:** M
- **Risk:** LOW — references remain on the same upstream release versions; the principal risk is resolving a SHA from the wrong repository or tag.
- **Depends on:** none
- **Category:** security
- **Planned at:** commit d6929de, 2026-12-14

## Why this matters

The repository has 18 workflow files and 83 action references. At the audit baseline, 65 references use mutable version tags and only 18 use full 40-character commit SHAs. A compromised upstream action repository or moved tag can therefore change the code executed by a future workflow without a repository change. GitHub recommends full-length SHA pins when a workflow dependency lockfile is not used; the repository already demonstrates the intended SHA-plus-version-comment convention for several actions.

## Current state

- **.github/workflows/ai-actions-failure-review.yml:28,151,199** uses actions/checkout@v7, actions/ai-inference@v3, and actions/upload-artifact@v7.
- **.github/workflows/ask-matt-issue-triage.yml:35,74** uses actions/github-script@v9.
- **.github/workflows/deploy-pages.yml:55,61,65,122,134,151,168,188,229** includes multiple mutable first-party action tags.
- **.github/workflows/ota-release.yml** contains mutable action tags across web and Android release jobs.
- The repository already pins some actions, for example:
  - .github/workflows/deploy-pages.yml:57 uses oven-sh/setup-bun at a full SHA.
  - .github/workflows/codspeed.yml:87 uses CodSpeedHQ/action at a full SHA.
- A full scan of 18 workflow files found 83 uses references: 18 full-SHA pins and 65 mutable references. Recompute this inventory before editing because workflow files may have changed.

### Current mutable-reference excerpts

~~~yaml
# .github/workflows/ai-actions-failure-review.yml
- uses: actions/checkout@v7
- uses: actions/ai-inference@v3
- uses: actions/upload-artifact@v7

# .github/workflows/ask-matt-issue-triage.yml
- uses: actions/github-script@v9
~~~

### Existing pinned-reference convention

~~~yaml
- uses: oven-sh/setup-bun@0c5077e51419868618aeaa5fe8019c62421857d6 # v2.2.0
~~~

## Commands you will need

| Purpose | Command | Expected on success |
|---|---|---|
| Focused regression | node --test tests/workflow-action-pinning.test.mjs | All action-reference pinning assertions pass |
| Full tests | bun run test | All test files pass |
| Typecheck | bun run typecheck | Exit 0 |
| Biome lint | bun run lint | Exit 0 |
| Oxlint | bun run lint:ox | Exit 0, no warnings |
| Formatting | bun run format:check | Exit 0 |
| Diff hygiene | git diff --check | No whitespace errors |

Do not install packages. Do not invoke a workflow_dispatch or publish any release while implementing this plan.

## Scope

**In scope — only these files may be changed or created:**

- All existing .github/workflows/*.yml files that contain mutable external uses references
- tests/workflow-action-pinning.test.mjs (new)

**Out of scope — do not modify:**

- Workflow triggers, branch/tag filters, job dependencies, concurrency, runner images, or environment variables
- Job/workflow permissions, GITHUB_TOKEN scopes, secret names, or credential handling
- Release tags, OTA/APK/AAB artifacts, attestation behavior, artifact names, and publish/recovery logic
- Workflow shell scripts, build commands, application source, package manifests, lockfiles, or branch protection
- Existing full-SHA references unless the referenced upstream commit is proven invalid or withdrawn

## Git workflow

- Work directly on main. Do not create branches, isolated git worktrees, or pull requests.
- Commit and push directly to main only after every workflow reference and test has been verified.
- Suggested commit message: chore(ci): pin GitHub Actions to immutable SHAs
- Do not change required checks or add bun run verify:ci/build as a required commit check.

## Steps

### Step 1 — Inventory and resolve exact upstream commits

1. Enumerate every uses reference in all .github/workflows/*.yml files. Exclude local actions such as ./path if any exist.
2. Preserve the exact action owner/repository and version tag currently in use.
3. For each mutable tag, resolve the tag from the official action repository and verify the resulting full 40-character commit SHA belongs to that repository. Do not guess SHAs, copy a SHA from a fork, or reuse a SHA from a different version.
4. Keep the current version as a trailing YAML comment, for example: uses: actions/checkout@<verified-40-character-sha> # v7.
5. Leave existing valid SHA pins unchanged.
6. Verification: a fresh inventory shows every external uses reference is a full 40-character SHA and every reference retains its original action repository and release-version comment.

### Step 2 — Pin all mutable references without changing workflow semantics

1. Replace only the ref portion of each mutable uses entry with its verified full commit SHA.
2. Keep action inputs, ordering, conditions, job permissions, concurrency, triggers, and release logic byte-for-byte unchanged where possible.
3. Do not change action major/minor/patch versions during pinning. A separate upgrade decision requires a separate plan.
4. Ensure every SHA is taken from the corresponding action repository's official release tag.
5. Verification: git diff shows only uses reference changes and the new regression test; no workflow logic, permission, or secret-handling changes.

### Step 3 — Add a repository regression test

Create tests/workflow-action-pinning.test.mjs using node:test and built-in fs/path modules only.

The test must:

- Enumerate .github/workflows/*.yml.
- Parse every external uses: owner/repository@ref line.
- Require ref to match exactly 40 hexadecimal characters.
- Permit local action paths beginning with ./ without a SHA.
- Fail with the exact workflow path, line number, and action reference for each mutable or malformed ref.
- Confirm that the workflow directory contains at least one workflow file, so an empty scan cannot pass.
- Avoid adding a YAML parser or any dependency.

Verification: node --test tests/workflow-action-pinning.test.mjs exits 0 and reports all workflow action references pinned.

### Step 4 — Verify and review

Run:

1. node --test tests/workflow-action-pinning.test.mjs
2. git diff --check
3. bun run typecheck
4. bun run lint
5. bun run lint:ox
6. bun run format:check
7. bun run test

Expected: every command exits 0. Review the final diff and verify all 83-or-currently-discovered references are pinned or are local actions.

## Done criteria

- [ ] Every external GitHub Actions uses reference in all 18-or-current workflow files points to a verified full 40-character SHA.
- [ ] Each action's existing version is retained in a YAML comment.
- [ ] No action version, input, workflow trigger, permission, job condition, shell script, or release behavior changed.
- [ ] Existing full-SHA pins remain valid.
- [ ] The new regression test fails on a mutable tag and passes for a full SHA/local action.
- [ ] All seven verification commands exit 0.
- [ ] No file outside the in-scope list is changed.
- [ ] Update the status row in plans/README.md after execution.

## STOP conditions

Stop and report if:

- An action tag cannot be resolved to an exact commit in its official source repository.
- The action's release tag is missing, ambiguous, or points to a repository different from the current uses owner/repository.
- Pinning would require changing the action version or input semantics.
- A workflow uses a reusable workflow or a nonstandard reference format that the regression test cannot safely classify.
- A workflow fails because the pinned SHA is not accessible to GitHub Actions; do not silently revert it to a mutable tag.

## Maintenance notes

- When upgrading an action, resolve and review the new release first, then update its SHA and version comment together.
- Keep the regression test strict so new mutable references cannot re-enter through future workflow edits.
- GitHub recommends immutable workflow dependencies; see https://docs.github.com/en/actions/reference/security/secure-use and https://docs.github.com/en/actions/concepts/security/workflow-dependency-lockfiles.
