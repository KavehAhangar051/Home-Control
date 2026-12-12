# GitHub Actions reliability and scheduling

This repository is public. Standard GitHub-hosted runners used here do not consume the account's monthly GitHub Actions minutes; larger runners and third-party services may have separate charges or quotas. Workflow scoping still matters because it reduces unnecessary builds, queue contention, API calls, and external-service usage.

## Scheduling policy

### P0 — Required synchronization and release paths

- `Request parent synchronization`: every push to `main`. This is intentional: every dashboard change must propagate to the parent `Home-Control` repository.
- `Publish OTA Bundle`: only `dashboard-v*` and `native-v*` release tags. The workflow itself selects the correct product-track job.
- `Finalize verified OTA draft`: only a failed Dashboard-tagged OTA run, or an explicit manual recovery.
- `Recover unpublished OTA release`: only a failed Dashboard-tagged OTA run, or an explicit manual recovery.
- `Recover unpublished Native release`: only a failed Native-tagged release run, or an explicit manual recovery.

Recovery workflows are branch-filtered so Dashboard and Native recovery do not wake for the other release track.

### P1 — Relevant code and documentation changes

- `Deploy to GitHub Pages`: only shipped dashboard source, runtime assets, build configuration, and release metadata. Tests and lint-rule-only changes use the quality-only workflow. The workflow file itself does not trigger a deployment; use manual dispatch to validate a workflow edit.
- `Quality validation`: tests, Oxlint plugin/rule files, Biome/Oxlint configuration, and the format-check script. It runs quality gates without building or deploying the site.
- `Version policy`: shipped runtime/native code and version/release metadata changes, plus pull requests and manual dispatch. It does not run for test-only changes or deployment-workflow edits.
- `Documentation validation`: Markdown/docs and the documentation-link validator only. It does not run for package metadata or its own workflow-file edits.

### P2 — Performance and security

- `CodSpeed`: benchmark definitions and the IoT/runtime dependencies they measure. Unrelated repository libraries, unrelated Rust code, and the workflow file itself do not trigger it. Both suites remain available on relevant benchmark changes and manual dispatch.
- `CodeQL`: weekly scheduled scan and manual dispatch. It does not start after every successful build.
- `Bundle analysis`: manual, named before/after snapshots only.
- `Knip audit`: manual while its baseline is being repaired; it is not chained to every push.
- `Oxlint compatibility verification`: pull requests to `main`, the dedicated compatibility branch, or manual dispatch.

### P3 — On-demand and event-specific work

- `Ask Matt issue triage`: issue opened/reopened and new comments. The job runs for issue intake or a reporter reply to an issue labeled `needs-info`; arbitrary comments and pull-request comments are skipped before a runner is allocated.
- `AI GitHub Actions Failure Review`: manual only. Supply the failed run ID when investigation is needed.
- `iOS Native Validation`: manual only because it uses a macOS runner and iOS is not the shipped Native release target.
- `GitHub Release Retention`: published releases, successful release/recovery workflow completions, weekly safety sweep, or manual dispatch. It does not run on ordinary pushes or cleanup-script edits.

## Duplicate-work prevention

- Workflow configuration edits do not automatically trigger their own expensive workflow. Use `workflow_dispatch` when a workflow edit needs a validation run.
- Tests-only changes run quality gates but do not build/deploy the static site.
- Version checks remain separate from deployment and only run for product/version-relevant changes.
- Release recovery is branch-filtered by product track; retention runs after the relevant release/recovery path and keeps a weekly safety net.
- Parent synchronization is intentionally not path-filtered because the parent repository must receive every change.

## Billing and usage

GitHub's billing documentation states that standard GitHub-hosted runner usage is free for public repositories. The current workflows use standard `ubuntu` and `macos` hosted runners. CodSpeed is an external service and should be treated as a separate usage/quota surface. For actual private-repository or larger-runner usage, inspect each job's Usage panel and the account's Actions billing page.

References:
- https://docs.github.com/en/actions/concepts/billing-and-usage
- https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax
- https://docs.github.com/en/actions/how-tos/monitor-workflows/view-job-execution-time
