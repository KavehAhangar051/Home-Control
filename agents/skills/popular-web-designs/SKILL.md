---
name: popular-web-designs
description: Reference 54 real-world visual design systems when styling a website, dashboard, or product interface after a known brand.
metadata:
  version: "1.0.0"
  upstream: "NousResearch/hermes-agent"
  upstream_commit: "cdf7f4ca5f066ac47c87a80cdf01d52e0c221fe7"
---

# Popular Web Designs — remote reference

**Source repository:** [NousResearch/hermes-agent](https://github.com/NousResearch/hermes-agent/tree/cdf7f4ca5f066ac47c87a80cdf01d52e0c221fe7/skills/creative/popular-web-designs)

Do not install, clone, vendor, or copy this skill. Read files directly from the pinned upstream repository only when needed.

## Reading order

1. Read the upstream [`SKILL.md`](https://github.com/NousResearch/hermes-agent/blob/cdf7f4ca5f066ac47c87a80cdf01d52e0c221fe7/skills/creative/popular-web-designs/SKILL.md) to choose an appropriate design system.
2. Read only the selected brand template: `skills/creative/popular-web-designs/templates/<brand>.md`. For example: [Stripe](https://github.com/NousResearch/hermes-agent/blob/cdf7f4ca5f066ac47c87a80cdf01d52e0c221fe7/skills/creative/popular-web-designs/templates/stripe.md), [Linear](https://github.com/NousResearch/hermes-agent/blob/cdf7f4ca5f066ac47c87a80cdf01d52e0c221fe7/skills/creative/popular-web-designs/templates/linear.app.md), or [Vercel](https://github.com/NousResearch/hermes-agent/blob/cdf7f4ca5f066ac47c87a80cdf01d52e0c221fe7/skills/creative/popular-web-designs/templates/vercel.md).
3. Read a second template only when the task explicitly compares design directions. Do not load the full template catalog.

## Home-Control Dashboard overrides

- Treat templates as visual research: extract relevant color, type, spacing, surface, and component principles; do not copy their standalone HTML output or blindly replace the dashboard's design system.
- Implement through the existing Next.js static-export architecture, Tailwind CSS v4, semantic dashboard tokens, existing components, and Persian RTL conventions.
- Preserve Dana typography, accessibility, responsive behavior, dark/light themes, and existing motion preferences. Do not introduce external fonts, dependencies, or third-party scripts merely because a template suggests them.
- Ignore Hermes-specific tools and workflows such as `skill_view`, `write_file`, `browser_exec`, or `generative-widgets`; they are not part of this project.
- Never alter ESP32, MQTT, Cloudflare Worker, database, persistence, or store contracts for visual inspiration.

The upstream skill is a design reference, not a separate runtime or installation.
