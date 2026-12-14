# AI Actions Failure Review Guide

Failure triage and root-cause workflow for CI, automation, and agent actions in **Home-Control-Dashboard** (complements `AGENTS.md` and `docs/AI-HARDWARE-ACTION-BOUNDARY.md`).

- Inspect exact logs, exit codes, and diffs before changing code; separate transient environment/network errors from deterministic regressions.
- Add or update targeted tests for non-trivial fixes and report observed results and skipped checks.
