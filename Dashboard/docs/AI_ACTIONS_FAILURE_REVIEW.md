# AI Actions Failure Review Guide

This guide defines how AI/SI agents diagnose, review, and prevent failures in AI/automation actions and CI/workflow runs in **Home-Control-Dashboard**.

## 1. Priority Order on Conflict
1. Safety & hardware action boundaries (`docs/AI-HARDWARE-ACTION-BOUNDARY.md`)
2. Architecture contract & repository conventions (`.ai-architect/architecture-contract.yaml` and `AGENTS.md`)
3. Failure analysis & workflow rules in this guide

## 2. Failure Review Steps
- Reproduce or inspect exact logs, exit codes, stack traces, and failing step boundaries before proposing fixes.
- Separate transient environment/network errors from deterministic code, configuration, or contract regressions.
- Never apply unverified live hardware or deployment actions while diagnosing a failure; keep fixes scoped to the root cause.

## 3. Prevention & Verification
- Add or update targeted tests/checks when fixing a non-trivial failure so regressions do not recur.
- Report observed root causes, applied fixes, and exact check results (including any skipped checks).
