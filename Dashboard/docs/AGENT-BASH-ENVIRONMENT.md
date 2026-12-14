# Agent Bash & Shell Environment Guide

This document defines safe shell/terminal practices for AI/SI and coding agents running commands in **Home-Control-Dashboard**.

## 1. Environment & Tool Discovery
- Inspect `package.json`, `knip.json`, `biome.json`, and repository scripts before running commands.
- Prefer non-interactive, deterministic commands and check exit codes before chaining steps.

## 2. Priority Order on Conflict
1. Safety & hardware action boundaries (`docs/AI-HARDWARE-ACTION-BOUNDARY.md`)
2. Architecture contract & repository conventions (`.ai-architect/architecture-contract.yaml` and `AGENTS.md`)
3. Shell & tool conventions in this guide

## 3. Command Safety & Hardware Boundary
- Treat live device flashes, serial/hardware actuation scripts, and production/network mutations as high-impact per `docs/AI-HARDWARE-ACTION-BOUNDARY.md`.
- Default to safe inspection, dry-run, lint, typecheck, and test commands unless explicit confirmation and safe boundaries are present.
- Avoid destructive filesystem or git operations unless explicitly requested.

## 4. Verification & Reporting
- Run narrow, targeted checks first before broader suites.
- Clearly report what ran, what passed or failed, and any command skipped due to environment limits.
