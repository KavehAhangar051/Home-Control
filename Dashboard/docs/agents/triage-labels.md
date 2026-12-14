# Triage Labels Guide for Agents

This guide defines consistent label usage when AI/SI agents categorize or triage issues and pull requests in **Home-Control-Dashboard**.

## 1. Priority Order on Conflict
1. Safety & hardware action boundaries (`docs/AI-HARDWARE-ACTION-BOUNDARY.md`)
2. Architecture contract & repository conventions (`.ai-architect/architecture-contract.yaml` and `AGENTS.md`)
3. Triage and labeling rules in this guide

## 2. Labeling Rules
- Apply labels based on verified evidence in the issue/PR scope (area, severity, type, or status) rather than guesswork.
- Avoid inventing duplicate or ambiguous labels when existing repository labels already fit.
- Keep changes scoped to triage/metadata unless code or doc edits were requested, and report any unverified items clearly.
