---
name: claude-design
description: Design one-off HTML artifacts, product prototypes, decks, and interaction studies; use for explicit design-artifact requests or high-fidelity UI explorations.
license: MIT
metadata:
  author: BadTechBandit
  version: "1.1.0"
  platforms: "linux, macos, windows"
  related_skills: "popular-web-designs, tailwind-design-system"
---

# Claude Design for CLI/API Agents

Use this skill when the user requests a designed artifact, prototype, deck, or high-fidelity UI exploration. Read [references/claude-design-workflow.md](references/claude-design-workflow.md) for the full design process, decision tables, visual quality standards, and verification guidance.

## Home-Control Dashboard integration override

- Follow `AGENTS.md`, `ARCHITECTURE.md`, and `DESIGN.md`; inspect actual source components and tokens before designing.
- For changes to the existing dashboard, implement in its actual Next.js/React/TypeScript stack; do not force a standalone HTML artifact unless the user explicitly requests one.
- Use `popular-web-designs` for known visual references and `tailwind-design-system` plus the repository's `DESIGN.md` for token work. A separate `design-md` skill is not installed; do not claim to invoke it.
- Never use Playwright. Do not run intermediate builds or previews; follow the single final build and required lint/format/typecheck gates in `AGENTS.md`.
- Preserve the dashboard's Persian RTL conventions, existing UI primitives, hardware behavior, and backend contracts. Do not add a server route or assume server-side runtime in the static export.
