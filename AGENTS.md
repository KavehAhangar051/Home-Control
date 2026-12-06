# Home-Control — AI development instructions

## Repository topology

This repository is the parent workspace. The following folders are synchronized bidirectionally with their dedicated repositories:

- `Dashboard/` ↔ `KavehAhangar051/Home-Control-Dashboard`
- `Hardware/` ↔ `KavehAhangar051/Home-Control-Hardwar-Codes`
- `Database/` ↔ `KavehAhangar051/Home-Control-DB`

In addition, `Dashboard/` has a third synchronized mirror at `KavehAhangar051/Home-Control-Mobile-Expo-React-Native/Dashboard/`. Only that Dashboard subtree is synchronized. The mobile repository's `apps/mobile/` application source is independent and must never be copied into this repository's `Dashboard/` or into the `Home-Control-Dashboard` repository.

Read `SYNC_ARCHITECTURE.md` before changing synchronization, repository structure, or module ownership. Read the relevant child repository's `AGENTS.md` before editing that module.

## Mandatory Git rules

- Work only on `main`; do not create or switch to feature branches.
- Never run `git pull`, force-push, rewrite history, or delete a release tag.
- Keep commits meaningful and grouped by completed phase; do not commit trivial one-line changes separately.
- Use Conventional Commits (`feat`, `fix`, `refactor`, `perf`, `docs`, `test`, `build`, `ci`, `chore`).
- Do not edit both copies of a module independently in the same task. Choose the natural starting repository, commit there, and let synchronization propagate it.
- Never resolve a synchronization conflict by blindly choosing the parent or child copy. Combine the intended changes and preserve both sides.

## Mandatory AI workflow and release decisions

Before any action (including repository inspection, edits, commits, or publication), read this root file. Then read the relevant child repository's root AGENTS.md. For release decisions, always read Dashboard/VERSIONING.md. For synchronization changes, read SYNC_ARCHITECTURE.md and inspect the actual workflow/script before editing.

- First classify the task as Dashboard web/OTA, Android Native, Hardware/firmware, Database/Cloudflare, or a combination.
- Dashboard and Android Native use independent SemVer tracks in Dashboard/version.json; Dashboard/package.json.version must equal version.json.dashboard.
- Dashboard web assets/UI/logic require the Dashboard track when a shippable OTA bundle is intended. Android source, Capacitor plugins, permissions, Gradle/native build configuration, and native-only dependencies require the Native track. If both tracks change, bump both and publish both matching tags on the same verified commit.
- Hardware and Database currently have no independent SemVer/tag release tracks defined. Do not invent version fields or tags. Commit and synchronize those modules; if their changes require Dashboard/Native compatibility updates, release those defined product tracks too.
- Select PATCH/MINOR/MAJOR from actual compatibility and behavior impact. Read current metadata and published tags; never reuse or lower a version. Do not bump product versions for documentation-only, tests-only, CI-only, or tooling-only changes that do not alter shipped runtime artifacts.
- Authorization: a user request to implement/fix and complete work under this project's normal commit/push workflow authorizes the required version bump and release tag(s) for affected shipped artifacts. Do not ask for second confirmation for these routine release steps. This does not apply to analysis/planning-only requests, explicit code-only/no-publish requests, or explicit no-release instructions. If scope is materially ambiguous, stop before publication and ask one focused question.
- For authorized releases, follow Dashboard/VERSIONING.md: validate, commit to main, and wait for successful parent/child synchronization. The parent sync workflow then validates the synchronized Dashboard and automatically creates matching tag(s) in the Dashboard child repository when the version is newer than the published track. Do not manually duplicate tag creation.
- Before changing `.github/workflows/` files in a child repository through parent synchronization, verify that `CHILD_REPOS_TOKEN` has the required workflow permission. Never bypass GitHub's workflow-file permission checks.
- A normal push to main is not a product release and does not create OTA/APK artifacts. Verify the tag workflow and actual artifacts before claiming publication.
- Never use git pull, force-push, rewrite history, delete/reuse release tags, bypass rulesets, or work outside main.

## Required task sequence for every coding agent

1. Read this root AGENTS.md before acting.
2. Read the relevant child repository's AGENTS.md before editing that module.
3. Read Dashboard/VERSIONING.md before any Dashboard/Native version or release decision.
4. Inspect current code, metadata, tags, and synchronization state; do not rely only on conversation history.
5. Implement the complete requested scope, run relevant checks, commit grouped changes to main, and verify synchronization.
6. For an authorized runtime release, perform the exact version/tag workflow in Dashboard/VERSIONING.md and verify generated artifacts. A plain main-branch push is never evidence of an APK/OTA release.

## Completion requirements

- Inspect only the relevant module and its dependencies.
- Run the module's documented validation commands where the environment permits.
- Report actual checks, failures, and unverified steps. Never claim a build, device test, or release succeeded unless it was executed and verified.
