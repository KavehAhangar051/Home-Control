# Contributing

See [`AGENTS.md`](AGENTS.md) for repository conventions and [`docs/AI-HARDWARE-ACTION-BOUNDARY.md`](docs/AI-HARDWARE-ACTION-BOUNDARY.md) before changing device actions.

## Workflow

1. Sync the assigned working branch with the latest `main` before edits.
2. Keep the change focused; preserve established protocols, safety behavior, RTL, and accessibility.
3. Run relevant checks from [`docs/TESTING.md`](docs/TESTING.md); report failures and checks skipped due to environment limitations.
4. Commit and push only the assigned branch. When direct `main` work is not available, open a PR targeting `main`, review it, and merge only when authorized and checks/policies allow it. Do not rewrite or push unrelated branches.

## Code boundaries

- Put domain behavior in its owning `features/<domain>/` module, reusable presentation in `components/`, and genuinely shared adapters/utilities in `lib/`.
- Use public feature entry points rather than importing another feature's private files.
- Keep live hardware tests isolated; never use production credentials or commit secrets/signing material.
