# AI Actions Failure Review Guide

This document outlines how AI/SI agents analyze failed or unsafe smart-home/AI actions, prevent regressions, and update guardrails in **Home-Control-Dashboard**.

## 1. Failure Triage Categories
- **Protocol & Payload Errors:** Malformed WebSocket/MQTT messages, missing schema fields, or race conditions across device state updates.
- **Hardware & Safety Boundary Violations:** Unconfirmed or ambiguous actions affecting physical actuators, relays/contactors, locks, power/HVAC loads, or live device states.
- **Context & Verification Gaps:** Edits made without checking current repository contracts or running relevant checks before reporting completion.

## 2. Priority Order on Conflict
1. Safety & hardware action boundaries (`docs/AI-HARDWARE-ACTION-BOUNDARY.md`)
2. Architecture contract & repository conventions (`.ai-architect/architecture-contract.yaml` and `AGENTS.md`)
3. Failure analysis & task-specific skills (`agents/skills/`)

## 3. Remediation & Prevention Rules
- Reproduce or trace the failure from actual logs, schemas, and tests rather than guessing.
- Enforce fail-safe defaults and explicit user confirmation for high-impact hardware or live device actions per `docs/AI-HARDWARE-ACTION-BOUNDARY.md`.
- Add or update regression tests and document root causes clearly, explicitly stating any checks that could not be executed.
