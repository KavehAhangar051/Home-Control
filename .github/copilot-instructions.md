# Home-Control repository instructions

Follow `AGENTS.md` as the primary project policy. Before cross-repository work, read `SYNC_ARCHITECTURE.md`. For module work, read that module's child-repository `AGENTS.md` and relevant architecture documentation.

Only work on `main`. Never use `git pull`, force-push, rewrite history, or independently edit both copies of a synchronized module. Use grouped Conventional Commits. Treat the parent and child module repositories as bidirectional peers; synchronization workflows reconcile histories and stop on conflicts.

For Dashboard/Native changes, follow `Dashboard/VERSIONING.md`. Do not bump versions on every push or publish tags without explicit authorization. At task completion, classify affected release tracks and recommend a SemVer bump when relevant.
