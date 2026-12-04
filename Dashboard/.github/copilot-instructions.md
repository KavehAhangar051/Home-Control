# Dashboard repository instructions

Follow `AGENTS.md`, `ARCHITECTURE.md`, and `VERSIONING.md` before making relevant changes. This repository is synchronized bidirectionally with `Home-Control/Dashboard`; do not manually mirror changes.

Only work on `main`. Never use `git pull`, force-push, or rewrite history. Use grouped Conventional Commits. Dashboard and Native versions are independent SemVer tracks. Do not increment versions on every push. Recommend the appropriate bump at task completion, but only edit release metadata or create/push release tags when explicitly authorized. Keep `package.json.version` equal to `version.json.dashboard`.
