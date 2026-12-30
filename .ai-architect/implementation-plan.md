# AI Architect — Implementation Plan

Delivery principles for **Home-Control-Dashboard** (complements `AGENTS.md` and `.ai-architect/architecture-contract.yaml`).

- Ship focused, verifiable increments aligned with module boundaries and code-level validation/gating in `.ai-architect/architecture-contract.yaml`.
- Enforce prompt/boundary contracts via executable checks (for example `Dashboard/scripts/audit-agent-contracts.mjs`) rather than prose-only rules.
- Report exact check outcomes and any skipped checks.
