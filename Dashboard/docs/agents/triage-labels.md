# Triage labels

Use these exact GitHub issue labels for triage:

| Label | Meaning |
| --- | --- |
| `needs-triage` | Awaiting initial review and categorization |
| `needs-info` | More information is required before proceeding |
| `ready-for-agent` | Clear and ready for agent implementation |
| `ready-for-human` | Requires a human decision or action |
| `wontfix` | Reviewed and intentionally not planned |

The workflow `.github/workflows/ask-matt-issue-triage.yml` creates missing labels and updates their descriptions and colors to the canonical definitions. New/reopened issues enter `needs-triage`; a reply from the original reporter moves an issue from `needs-info` back to `needs-triage`.

Apply exactly one state label to represent an issue's current triage state. Category labels such as `bug` and `enhancement` are separate from state labels. Do not create aliases for the canonical state roles.
