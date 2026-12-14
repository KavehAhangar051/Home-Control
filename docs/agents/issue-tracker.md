# Agent Issue Tracker Guide

This guide defines how AI/SI agents inspect, reference, and update issues in **Home-Control-Dashboard**.

## 1. Priority Order on Conflict
1. Safety & hardware action boundaries (`docs/AI-HARDWARE-ACTION-BOUNDARY.md`)
2. Architecture contract & repository conventions (`.ai-architect/architecture-contract.yaml` and `AGENTS.md`)
3. Issue workflow rules in this guide

## 2. Issue Handling Rules
- Read issue details, comments, and linked code/PR context before proposing changes or status updates.
- Keep issue summaries, reproduction steps, and proposed fixes factual and tied to observed repository evidence.
- Never execute unconfirmed live hardware commands or risky production actions when resolving or reproducing an issue.
- Report observed verification results and any unexecuted checks clearly.
