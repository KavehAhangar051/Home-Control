# AI Architect — Implementation Plan

This document outlines high-level engineering phases and architectural priorities for **Home-Control-Dashboard**.

## 1. Priority Order on Conflict
1. Safety & hardware action boundaries (`docs/AI-HARDWARE-ACTION-BOUNDARY.md`)
2. Architecture contract & repository conventions (`.ai-architect/architecture-contract.yaml` and `AGENTS.md`)
3. Implementation milestones & task-specific skills (`agents/skills/`)

## 2. Execution Principles
- Deliver changes in focused, verifiable increments aligned with existing UI, protocol, mobile/Capacitor, and hardware boundaries.
- Confirm actual repository paths, scripts, and test outputs rather than assuming unverified state.
- Keep physical actuator and high-impact device controls gated behind `docs/AI-HARDWARE-ACTION-BOUNDARY.md`.
