# Issue Tracker Guide for Agents

This guide defines how AI/SI agents inspect, triage, and reference issues in **Home-Control-Dashboard**.

## 1. Priority Order on Conflict
1. Safety & hardware action boundaries (`docs/AI-HARDWARE-ACTION-BOUNDARY.md`)
2. Architecture contract & repository conventions (`.ai-architect/architecture-contract.yaml` and `AGENTS.md`)
3. Issue tracking rules in this guide

## 2. Working Rules
- Read full issue context, reproduction steps, environment details, and linked PRs/commits before proposing fixes or closing items.
- Keep scope focused on the issue and avoid unrequested edits to unrelated modules or live hardware states.
- Report observed test/check results and any skipped checks clearly.
