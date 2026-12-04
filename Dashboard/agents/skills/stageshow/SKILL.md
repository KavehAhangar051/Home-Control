---
name: stageshow
description: Create polished faux product illustrations, feature cards, bento compositions, and authored cursor-led demos. Use when a task needs a product-style visual rather than a real operational control.
metadata:
  version: "1.1.1"
  upstream: "benjitaylor/skills"
  upstream_commit: "299140fafd08df55a9c234e610c3f64af3f45531"
---

# Stageshow — remote reference

**Source repository:** [benjitaylor/skills](https://github.com/benjitaylor/skills/tree/299140fafd08df55a9c234e610c3f64af3f45531/stageshow)

Do not install, clone, vendor, or copy this skill. Read the required files directly from the pinned upstream repository, on demand.

## Reading order

1. Read the complete upstream [`stageshow/SKILL.md`](https://github.com/benjitaylor/skills/blob/299140fafd08df55a9c234e610c3f64af3f45531/stageshow/SKILL.md).
2. Before composing a still, read [`references/craft.md`](https://github.com/benjitaylor/skills/blob/299140fafd08df55a9c234e610c3f64af3f45531/stageshow/references/craft.md) and [`references/framing.md`](https://github.com/benjitaylor/skills/blob/299140fafd08df55a9c234e610c3f64af3f45531/stageshow/references/framing.md).
3. For motion, additionally read [`references/motion.md`](https://github.com/benjitaylor/skills/blob/299140fafd08df55a9c234e610c3f64af3f45531/stageshow/references/motion.md) and [`references/choreography.md`](https://github.com/benjitaylor/skills/blob/299140fafd08df55a9c234e610c3f64af3f45531/stageshow/references/choreography.md).
4. Select the closest gold example from the table in the upstream SKILL. Read only that example's `index.tsx`, its directly related CSS, and any imported source files that are necessary to understand the composition.
5. Consult [`references/kit.md`](https://github.com/benjitaylor/skills/blob/299140fafd08df55a9c234e610c3f64af3f45531/stageshow/references/kit.md) only when a specific kit API is relevant. Read other references such as `looks.md`, `bento.md`, `annotations.md`, `rehearse.md`, or `teaching.md` only for the corresponding task.

Use the pinned commit in every upstream URL. Do not fetch the entire `kit/`, `examples/`, `teaching/`, or `scripts/` directories.

## Home-Control Dashboard overrides

- This skill is for authored illustrations and presentation-only previews. Never replace real ESP32 controls, live IoT cards, device state, automation behavior, or operational UI with faux controls.
- Do not install dependencies, copy the upstream kit, run the upstream playground, or run any browser-filming/Playwright scripts. Playwright is prohibited by `AGENTS.md`.
- Use existing dashboard components and tokens, Tailwind CSS v4, Persian RTL, Dana typography, and the project's established responsive patterns. Any motion must honor `animationsEnabled`, `useDashboardReducedMotion`, and the existing reduced-motion behavior.
- Preserve all MQTT, ESP32, Cloudflare Worker, database, persistence, and store contracts. Do not introduce a parallel UI primitive system.
- The local CSS namespace checker is intentionally retained at `scripts/class-clash.mjs` with its `class-clash-core.mjs` dependency. When checking changed CSS, pass the actual project directories/files explicitly; the removed upstream examples and teaching folders are not local inputs. The checker uses the root `postcss` dependency.

The upstream source is documentation and reference material only; the project-specific rules above take precedence.
