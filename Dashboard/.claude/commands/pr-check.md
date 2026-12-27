Perform a read-only diff review of the current branch against `main`:

1. Inspect `git status` and `git diff main...HEAD` (or `git diff` if uncommitted).
2. Check compliance with `.ai-architect/architecture-contract.yaml` (module boundaries and invariants).
3. Check compliance with `docs/AI-HARDWARE-ACTION-BOUNDARY.md` (no implied physical actuation from Worker/broker ack; no live device/broker calls in tests).
4. Verify no secrets, `.env` files, signing keys (`*.keystore`, `*.jks`, `*.p12`), build outputs, or `package-lock.json` are included.
5. For UI changes (`app/**`, `components/**`, `features/**`, `styles/**`), verify Persian RTL layout, keyboard accessibility, responsive sizing, and reduced-motion behavior per `DESIGN.md` and `AGENTS.md`.
6. Report findings concisely with file paths and actionable issues. Do not edit files.
