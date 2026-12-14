# DESIGN.md — UI/UX & Motion Direction

Concise design reference for **Home-Control-Dashboard** (complements `AGENTS.md` and `ARCHITECTURE.md`).

## 1. Visual & Layout Direction
- Keep dashboard layouts clean, scannable, and structured around status clarity, controls, and spatial/data views (`app/`, `components/`, `features/dashboard/`, `features/lighting/`).
- Use design tokens, typography, color rules, and component patterns from `app/globals.css`, `app/reui-nova.css`, `components/ui/`, and `components/reui/` rather than ad-hoc one-off styles.
- Ensure RTL/Persian (`lib/persianText.ts`, `lib/i18n.tsx`) and responsive/mobile (`lib/capacitor/`, `lib/touch.ts`) layouts remain intact.

## 2. Motion & UI Animation Fidelity
- When **UI animations** are enabled in the dashboard, preserve animations, transitions, and motion polish—never strip or downgrade visual motion solely for performance.
- Keep motion and transition modules in `components/motion/`, `components/animate-ui/`, `components/dissolve/`, `components/custom-cursor/`, and `lib/motion/` cohesive and predictable.

## 3. Relevant Skills & Verification
- Consult relevant UI, motion, typography, color, layout, and accessibility skills in `agents/skills/` as needed per `AGENTS.md`.
- Verify UI/style changes with project checks (`lint`, `typecheck`, tests/visual checks as applicable) and report exact outcomes and any skipped checks.
