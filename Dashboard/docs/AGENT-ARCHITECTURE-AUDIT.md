# Agent Architecture Audit Guide

This guide defines how AI/SI agents audit agent configurations, skill bundles, instruction hierarchy, and architectural boundaries in **Home-Control-Dashboard**.

## 1. Audit Scope
- Instruction files (`AGENTS.md`, `CLAUDE.md`, `.github/copilot-instructions.md`, `docs/SI-AGENT-CODER-TOOLS.md`, `docs/AGENT-BASH-ENVIRONMENT.md`)
- Architectural contracts and context (`.ai-architect/architecture-contract.yaml`, `.ai-architect/project-context.md`, `.ai-architect/implementation-plan.md`)
- Skill registry and metadata (`agents/skills/SKILLS-GUIDE.md` and `agents/skills/*`)
- Hardware and automation safety boundaries (`docs/AI-HARDWARE-ACTION-BOUNDARY.md`)

## 2. Priority Order on Conflict
1. Safety & hardware action boundaries (`docs/AI-HARDWARE-ACTION-BOUNDARY.md`)
2. Architecture contract & repository conventions (`.ai-architect/architecture-contract.yaml` and `AGENTS.md`)
3. Audit scope & task-specific skills (`agents/skills/`)

## 3. Audit Checklist
- **Authority & Consistency:** Verify there are no conflicting rules across entry points or duplicate definitions that drift over time.
- **Skill Hygiene:** Confirm skills in `agents/skills/` are loaded selectively (1–3 relevant skills per task) rather than bulk-loaded into context.
- **Hardware Safety Alignment:** Verify that physical actuators, relays/contactors, locks, power/HVAC controls, and live device commands require explicit user confirmation and default to dry-run/simulation.
- **Evidence & Verification:** Report exact observed checks, passing/failing commands, and any skipped verification steps without guessing.
