# AI-assisted GitHub Actions failure review

The **AI GitHub Actions Failure Review** workflow diagnoses failed CI runs without changing the product or attempting an automatic fix.

## What it does

- Starts after a GitHub Actions run completes with `failure`, `timed_out`, `action_required`, or `startup_failure` on `main`.
- Ignores pull-request runs and its own workflow runs.
- Collects the run metadata, failed jobs, failed steps, and failed-step logs.
- Bounds the log context to 120,000 characters while retaining the beginning and end of long logs.
- Uses GitHub Copilot CLI through `actions/ai-inference` to produce a Persian diagnosis.
- Publishes the report in the analyzer run's job summary and as a downloadable `actions-failure-review-<run-id>` artifact.

It can also analyze an older failed run manually: open **Actions → AI GitHub Actions Failure Review → Run workflow**, select the `main` branch, enter the failed run ID, and start the workflow. The target must belong to this repository, be from `main`, and not be a pull-request run.

The trigger uses an explicit list of the repository's workflow display names. When a workflow is added or renamed, update the `workflow_run.workflows` list in the analyzer so it remains covered.

## Authentication and billing

The workflow uses the short-lived `GITHUB_TOKEN` only for read-only Actions API access. Because this is a personally owned repository, Copilot inference uses a fine-grained personal access token stored as the repository Actions secret `COPILOT_GITHUB_TOKEN`; GitHub documents this token path for personal repositories.

Create a fine-grained PAT restricted to this repository with **Copilot Requests: Read** permission, then add it under **Settings → Secrets and variables → Actions → New repository secret** with the exact name `COPILOT_GITHUB_TOKEN`. Do not paste the token into chat or commit it. The token is passed only to the AI inference step. If the secret is absent or Copilot access is unavailable, the workflow still publishes a deterministic report containing failed job/step evidence and the source run link, but no AI diagnosis.

References:
- [Copilot CLI in GitHub Actions](https://docs.github.com/en/copilot/concepts/agent-capabilities/agent-powered-workflows-and-operations/copilot-cli-in-github-actions)
- [Using Copilot CLI in GitHub Actions with GITHUB_TOKEN](https://docs.github.com/en/copilot/how-tos/copilot-cli/use-copilot-cli-in-actions)

## Security boundaries

- The analyzer checks out only the trusted `main` branch to read its own prompt. It never checks out the commit or branch from the failed run.
- It reads logs through the GitHub Actions API and treats them as untrusted text.
- Copilot receives no tool allow-list. The AI step is analysis-only; it cannot edit the repository, create issues, rerun workflows, or deploy anything.
- The workflow has only `actions: read`, `contents: read`, and `copilot-requests: write` permissions.
- Pull-request runs are excluded. The analyzer validates the repository, branch, event, and conclusion again before collecting evidence.
- The workflow never changes application code, Dashboard behavior, Capacitor code, ESP firmware, versions, or release tags.

## Failure handling

If Copilot CLI installation or inference fails, the AI step is non-blocking and the workflow creates a fallback report. A successful analyzer run therefore means that evidence collection and report publication completed; it does not imply that AI inference succeeded. Check the report's Copilot step outcome before relying on an AI diagnosis.

The report is advisory. A maintainer must verify the proposed root cause against the relevant source and CI configuration before making changes.
