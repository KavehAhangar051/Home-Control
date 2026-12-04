---
name: react-best-practices
description: Apply Vercel's React and Next.js performance rules when implementing, reviewing, or refactoring React code.
license: MIT
metadata:
  author: Vercel
  upstream: "vercel-labs/agent-skills"
  upstream_path: "skills/react-best-practices"
  upstream_commit: "5a37a6329fbad3666c3207392a6a7c0110e92efb"
---

# React Best Practices — remote reference

**Source repository:** [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills/tree/5a37a6329fbad3666c3207392a6a7c0110e92efb/skills/react-best-practices)

Do not install, clone, vendor, or copy this skill. Read the files directly from the pinned upstream repository as the task requires.

## Reading order

1. Read [`skills/react-best-practices/SKILL.md`](https://github.com/vercel-labs/agent-skills/blob/5a37a6329fbad3666c3207392a6a7c0110e92efb/skills/react-best-practices/SKILL.md).
2. For a focused change, identify the relevant rule in the upstream SKILL's quick-reference section and read only that file under `skills/react-best-practices/rules/<rule-name>.md`.
3. For a broad React/Next.js performance review, read the compiled [`AGENTS.md`](https://github.com/vercel-labs/agent-skills/blob/5a37a6329fbad3666c3207392a6a7c0110e92efb/skills/react-best-practices/AGENTS.md), then inspect only the rule files relevant to confirmed findings.
4. Read the upstream `README.md` only when the task concerns the source repository's rule structure or maintenance process. Do not fetch generated test cases or build tooling for ordinary project work.

## Home-Control Dashboard React overrides

- React Compiler is enabled in production. Do not add `useMemo` or `useCallback` reflexively; follow compiler behavior and existing local patterns.
- Respect feature boundaries. Keep Add Segment state and domain validation in `useAddSegmentForm`; keep transient picker/dialog state local.
- Lazy-load expensive emoji/icon data only when opened. Prefetch a following wizard step only through an existing supported interaction intent.
- Avoid inline component definitions, unstable list keys, unnecessary Effects, and duplicated derived state.
- Never move hardware state, persistence, or domain behavior into presentation components. Preserve MQTT, ESP32, Cloudflare Worker, database, and store contracts.

The local directory name remains `react-best-practices` for compatibility with `SKILLS-GUIDE.md`; the upstream source uses the same path under `skills/`.
