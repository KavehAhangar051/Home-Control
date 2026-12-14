# Agent Triage Labels Guide

This guide defines how AI/SI agents classify and label issues or tasks in **Home-Control-Dashboard**.

## 1. Priority Order on Conflict
1. Safety & hardware action boundaries (`docs/AI-HARDWARE-ACTION-BOUNDARY.md`)
2. Architecture contract & repository conventions (`.ai-architect/architecture-contract.yaml` and `AGENTS.md`)
3. Triage and labeling rules in this guide

## 2. Classification Rules
- Apply labels based on verified evidence in the issue or code (affected domain, bug vs. enhancement, priority, or hardware/safety impact).
- Flag issues touching physical actuators, relays/contactors, locks, power/HVAC controls, or live hardware bridges as high-impact per `docs/AI-HARDWARE-ACTION-BOUNDARY.md`.
- Avoid speculative labels when reproduction or domain impact is unconfirmed; note any unverified items clearly.
