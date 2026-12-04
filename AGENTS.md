# Home-Control — AI development instructions

## Repository topology

This repository is the parent workspace. The following folders are synchronized bidirectionally with their dedicated repositories:

- `Dashboard/` ↔ `KavehAhangar051/Home-Control-Dashboard`
- `Hardware/` ↔ `KavehAhangar051/Home-Control-Hardwar-Codes`
- `Database/` ↔ `KavehAhangar051/Home-Control-DB`

Read `SYNC_ARCHITECTURE.md` before changing synchronization, repository structure, or module ownership. Read the relevant child repository's `AGENTS.md` before editing that module.

## Mandatory Git rules

- Work only on `main`; do not create or switch to feature branches.
- Never run `git pull`, force-push, rewrite history, or delete a release tag.
- Keep commits meaningful and grouped by completed phase; do not commit trivial one-line changes separately.
- Use Conventional Commits (`feat`, `fix`, `refactor`, `perf`, `docs`, `test`, `build`, `ci`, `chore`).
- Do not edit both copies of a module independently in the same task. Choose the natural starting repository, commit there, and let synchronization propagate it.
- Never resolve a synchronization conflict by blindly choosing the parent or child copy. Combine the intended changes and preserve both sides.

## Version and release decisions

- Dashboard and Android Native use independent SemVer tracks defined by `Dashboard/VERSIONING.md` and `Dashboard/version.json`.
- A normal code push must not increment a product version automatically.
- For each completed task, identify whether it affects Dashboard, Native, Hardware, Database, or more than one module. Recommend the appropriate Dashboard/Native release bump (PATCH/MINOR/MAJOR) with a short reason when applicable.
- Change canonical version metadata only when the user explicitly requests a release/version update or the task explicitly includes release preparation.
- Never create or push release tags, publish releases, or change Android `versionCode` without explicit user authorization.
- Before a release, follow `Dashboard/VERSIONING.md`; keep `package.json.version` equal to `version.json.dashboard`.

## Completion requirements

- Inspect only the relevant module and its dependencies.
- Run the module's documented validation commands where the environment permits.
- Report actual checks, failures, and unverified steps. Never claim a build, device test, or release succeeded unless it was executed and verified.
