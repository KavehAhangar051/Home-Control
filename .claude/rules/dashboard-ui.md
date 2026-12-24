---
paths:
  - "Dashboard/app/**"
  - "Dashboard/components/**"
  - "Dashboard/features/**"
---

# Dashboard UI conventions

- Canonical authority: `Dashboard/AGENTS.md`, `Dashboard/DESIGN.md`, and `.ai-architect/architecture-contract.yaml`. Keep presentation in `components/` and route composition in `app/`; domain state and device actions stay in feature services.
- Persian RTL first: use logical CSS properties, `<bdi dir="auto">` for mixed LTR values (ABI strings, versions, model codes), and Persian-first copy without filler helper paragraphs.
- Use semantic theme tokens (`--card-bg-solid`, `--border-color`, `--accent3`, status soft tokens) from `Dashboard/app/globals.css`; avoid isolated color literals.
- Layout is mobile-first and container-query driven (`@container/settings-card`, `@min-[22rem]/settings-card`); verify 320px with no horizontal overflow, plus tablet and desktop widths.
- Preserve keyboard access, visible focus, ≥44px touch targets, and reduced-motion behavior. Do not strip animations when the dashboard animation setting enables them.
- Consult `better-layout`, `better-accessibility`, `better-ui`, and `better-typography` skills from `Dashboard/agents/skills/` only when relevant.
