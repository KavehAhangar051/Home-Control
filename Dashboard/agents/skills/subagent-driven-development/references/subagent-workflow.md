# Subagent-Driven Development Workflow

This reference coordinates independent implementation tasks with fresh implementer and reviewer contexts. Repository policy always overrides generic workflow advice in this file.

## Authority and stop conditions

Follow `docs/AI-HARDWARE-ACTION-BOUNDARY.md`, `.ai-architect/architecture-contract.yaml`, `AGENTS.md`, and `agents/skills/SKILLS-GUIDE.md` in that order. Do not silently rule on a conflict between those sources, the plan, and the user's instructions.

Stop and ask a short clarifying question when:

- Required context or acceptance criteria are missing.
- Instructions conflict or every available path requires a guess.
- An action is destructive, security-sensitive, outside the assigned branch, or beyond the authorized Git/check scope.
- A live or physical device action lacks explicit confirmation and a verified safe state.

Do not pause for routine progress approval when the plan and permissions are already clear.

## When to use

Use this workflow when all of these are true:

- A current implementation plan divides work into independent, reviewable tasks.
- The runtime provides a real subagent dispatch tool.
- The controller can supply task briefs, diffs, and explicit Git/check permissions.

Otherwise execute inline or sequentially. Do not create parallel implementers that mutate the same working tree; independent read-only research and reviews may run in parallel.

## Roles

| Role | Owns | Must not do |
| --- | --- | --- |
| Controller | Plan preflight, context handoff, serialized writes, review packages, final report | Hide conflicts, invent facts, or claim unobserved dispatches/checks |
| Implementer | One task brief, focused edits, self-review, authorized checks | Dispatch helpers, expand scope, or mutate Git beyond permission |
| Reviewer | Read-only spec, quality, safety, and evidence review | Edit files, change Git state, or approve unverified claims |

## Required inputs

Before dispatching, resolve these inputs or mark the task `NEEDS_CONTEXT`:

| Input | Rule |
| --- | --- |
| Task brief | One task with observable acceptance criteria; do not paste the whole plan |
| Current context | Relevant source paths, interfaces, and decisions already made |
| Branch and base | Assigned branch and recorded base SHA; sync latest `main` before editing |
| Git permission | Explicit `NONE`, `COMMIT`, `COMMIT_AND_PUSH`, or a narrower custom scope |
| Check permission | Exact commands, or `NONE`; never infer permission to run tests or builds. Add new tests only for explicitly requested critical domain/protocol logic; never use Playwright |
| Artifacts | Plan-scoped brief, report, ledger, and diff paths |

## Setup

1. Confirm the assigned branch and synchronize it with the latest `main` using the repository's safe Git workflow. Do not switch branches or create a worktree unless explicitly authorized.
2. Read the plan and its current specification. Verify current source instead of treating historical plans or reports as runtime truth.
3. From this skill's directory, run `bash scripts/sdd-workspace PLAN_FILE` to create or locate the plan-scoped, Git-ignored artifact directory. Never read or write another plan's directory.
4. Record the base SHA and create a ledger at `progress.md` in that directory. Its first line must be `# SDD ledger — plan: <plan file path>`. After compaction, resume from the ledger and `git log`; do not re-dispatch tasks marked complete or rely on conversation memory alone.
5. Preflight task dependencies and shared files. Record conflicts and missing inputs in the ledger; resolve them with the user before implementation when they affect scope, safety, or verification.

## Task loop

### 1. Prepare and dispatch

1. From this skill's directory, run `bash scripts/task-brief PLAN_FILE N`. Confirm that the resulting brief is nonempty and contains the acceptance criteria.
2. Record `BASE=$(git rev-parse HEAD)` before implementation.
3. Dispatch one implementer using [../implementer-prompt.md](../implementer-prompt.md). Supply every required input, including exact Git and check permissions.
4. Wait for the report. Do not dispatch another writer while this implementer can still mutate the working tree.

### 2. Handle the implementer report

| Status | Controller action |
| --- | --- |
| `DONE` | Inspect the report and prepare the diff for independent review |
| `DONE_WITH_CONCERNS` | Read and resolve or carry every concern into review |
| `NEEDS_CONTEXT` | Supply the missing context or stop; do not force a retry |
| `BLOCKED` | Identify the blocker and change the context, scope, or approach before retrying |

### 3. Review the actual diff

For committed work, run `bash scripts/review-package PLAN_FILE BASE HEAD` from this skill's directory and pass the printed file to [../task-reviewer-prompt.md](../task-reviewer-prompt.md). Use the recorded base, not `HEAD~1`.

For uncommitted work authorized by the controller, provide a readable diff file and identify it as uncommitted. Do not create a commit solely to produce a review package.

The reviewer compares the diff with the brief, checks current source only for concrete risks, and returns spec and quality verdicts with `file:line` evidence. Reports and test claims remain unverified until checked against the diff or command output.

### 4. Fix and re-review

- Send Critical and Important findings back with the same brief and report paths.
- Use [../re-review-prompt.md](../re-review-prompt.md) to verdict each finding and inspect only the fix diff for new breakage.
- Record Minor findings in the ledger for final triage; do not silently discard them.
- Use at most five fix rounds. After that, stop and report unresolved findings; never park a load-bearing safety, security, or correctness issue without explicit user direction.
- Run only the checks authorized for that round and report skipped checks exactly.

## Model selection

If the dispatch tool supports an explicit model choice, use the least capable option that can safely handle the task's complexity and risk. Mechanical, well-specified edits need less judgment than architecture, concurrency, safety, or final review work. If the tool does not support model selection, omit the field rather than emitting an unsupported dispatch argument.

## Final review and delivery

1. Fetch the latest `main` and determine the actual merge base; review the complete assigned-branch diff against the plan and canonical policy.
2. Resolve or explicitly report all Critical and Important findings. Triage deferred Minor findings in the final report.
3. Report changed files, commits, exact check outcomes, skipped checks, and remaining concerns.
4. Push only the assigned branch and open a PR to `main` when direct `main` work is unavailable. Review and merge only with explicit authorization.
5. Leave artifact cleanup to the controller and only when authorized. Never delete sibling plan workspaces or use a broad destructive cleanup command.

## Completion quality checks

- Every required placeholder was resolved or produced `NEEDS_CONTEXT`/`BLOCKED`.
- The implemented diff matches the brief and contains no unrelated refactor.
- Current source, active contracts, and command output support every factual or verification claim.
- Git, hardware, and check actions stayed within explicit authorization.
- The final report distinguishes passed, failed, skipped, and not-verified checks.
