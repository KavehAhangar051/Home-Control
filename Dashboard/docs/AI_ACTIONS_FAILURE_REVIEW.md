# AI-assisted GitHub Actions failure review

The **AI GitHub Actions Failure Review** workflow diagnoses failed CI runs without changing the product or attempting an automatic fix.

## What it does

- Starts after a GitHub Actions run completes with `failure`, `timed_out`, `action_required`, or `startup_failure` on `main`.
- Ignores pull-request runs and its own workflow runs.
- Collects the run metadata, failed jobs, failed steps, and failed-step logs.
- Bounds the log context to 120,000 characters while retaining the beginning and end of long logs.
- Uses the Copilot-only `actions/ai-inference@v3` action to invoke GitHub Copilot CLI and produce a Persian diagnosis.
- Publishes the report in the analyzer run's job summary and as a downloadable `actions-failure-review-<run-id>` artifact.

It can also analyze an older failed run manually: open **Actions → AI GitHub Actions Failure Review → Run workflow**, select the `main` branch, enter the failed run ID, and start the workflow. The target must belong to this repository, be from `main`, and not be a pull-request run.

The trigger uses an explicit list of the repository's workflow display names. When a workflow is added or renamed, update the `workflow_run.workflows` list in the analyzer so it remains covered.

## Authentication and billing

The workflow uses the short-lived `GITHUB_TOKEN` only for read-only Actions API access (`actions: read`, `contents: read`). Because this is a personally owned repository, the Copilot CLI authenticates through a fine-grained personal access token stored as the repository Actions secret `ADMIN_GITHUB_TOKEN`; the workflow maps that secret to `COPILOT_GITHUB_TOKEN` **only inside the AI inference step**.

The PAT must be owned by your personal GitHub account (not an organization) and include the account-level **Copilot Requests** permission. The token name does not grant administrator permissions. Copilot inference does not need repository write or administrator access; do not grant unrelated permissions. If this token was created with broad repository administration permissions, replace it with a dedicated fine-grained Copilot token. Do not paste the token into chat or commit it. The token is not used by checkout, the GitHub CLI, or other workflow steps.

The analyzer creates a separate YAML-safe context file before calling the AI action. It indents every injected metadata/log line so arbitrary titles and log content cannot break the structured `.prompt.yml`; the original context stays unchanged for the fallback report.

If the secret is absent, expired, missing `Copilot Requests`, or Copilot access is unavailable, the workflow still publishes a deterministic report containing failed job/step evidence and the source run link, but no AI diagnosis.

References:
- [Authenticating GitHub Copilot CLI](https://docs.github.com/en/copilot/how-tos/copilot-cli/set-up-copilot-cli/authenticate-copilot-cli)
- [Automating Copilot CLI with GitHub Actions](https://docs.github.com/en/copilot/how-tos/copilot-cli/automate-copilot-cli/automate-with-actions)
- [actions/ai-inference](https://github.com/actions/ai-inference)

## Security boundaries

- The analyzer checks out only the trusted `main` branch to read its own prompt. It never checks out the commit or branch from the failed run.
- It reads logs through the GitHub Actions API and treats them as untrusted text.
- The Copilot CLI receives no `--allow-tool` options and GitHub MCP is not enabled. The AI step is analysis-only; it cannot edit the repository, create issues, rerun workflows, or deploy anything.
- The workflow's `GITHUB_TOKEN` has only `actions: read` and `contents: read` permissions; Copilot inference uses the separate PAT through its environment variable.
- Pull-request runs are excluded. The analyzer validates the repository, branch, event, and conclusion again before collecting evidence.
- The workflow never changes application code, Dashboard behavior, Capacitor code, ESP firmware, versions, or release tags.

## Failure handling

If Copilot CLI installation or inference fails, the AI step is non-blocking and the workflow creates a fallback report. A successful analyzer run therefore means that evidence collection and report publication completed; it does not imply that AI inference succeeded. Check the report's Copilot step outcome before relying on an AI diagnosis.

The report is advisory. A maintainer must verify the proposed root cause against the relevant source and CI configuration before making changes.
