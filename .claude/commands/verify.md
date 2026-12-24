---
description: Run the narrowest relevant Home-Control verification checks and report exact passes, failures, and skipped checks.
argument-hint: "[dashboard | native | docs | config]"
---

# Scoped verification

Read `AGENTS.md` (root) and `Dashboard/AGENTS.md` first. Scope: `$ARGUMENTS` (default: all relevant checks for the changed files).

1. Identify the changed module(s) with `git status --short` and `git diff --stat`.
2. Run the narrowest relevant checks from `Dashboard/` (or parent root for config):
   - TypeScript: `npm run typecheck`
   - Lint: `npm run lint` (and scoped Biome lint on changed files to separate new findings from baseline errors)
   - Formatting: `npm run format:check`, plus `npx @biomejs/biome@<pinned> format --check <changed files>` when `format:check` reports no baseline
   - Version metadata: `npm run version:check`
   - Documentation links: `npm run docs:check`
   - Config/skill files: JSON parse for `.claude/**/*.json`, `node --check` for `.mjs` scripts, relative link check for new docs
   - Production build (`npm run build`) only when the change is release- or deployment-impacting
3. Do not run checks against live devices, production brokers, or production credentials.
4. Report exact commands, pass/fail results, baseline failures with their causes, and checks you skipped. Never report a skipped check as a pass.
