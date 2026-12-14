# Shared Personalizations & Agent Context

This guide outlines how shared agent personalization rules and repository-level guidance stay aligned in **Home-Control-Dashboard**.

## 1. Priority Order on Conflict
1. Safety & hardware action boundaries (`docs/AI-HARDWARE-ACTION-BOUNDARY.md`)
2. Architecture contract & repository conventions (`.ai-architect/architecture-contract.yaml` and `AGENTS.md`)
3. Shared personalization conventions in this guide

## 2. Alignment Rules
- Keep shared agent behavior consistent across prompts, instructions, and domain guides without overriding hardware safety boundaries.
- Prefer concise, verifiable rules grounded in repository files and observed test/check outputs rather than unverified assumptions.
- Report exact check results and any skipped checks when updating shared guidance or related code.
