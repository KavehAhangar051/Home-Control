# React View Transitions — local routing note

This file intentionally replaces the 58 KB compiled copy. The full upstream guide is available at the pinned source:
[vercel-labs/agent-skills / react-view-transitions / AGENTS.md](https://github.com/vercel-labs/agent-skills/blob/5a37a6329fbad3666c3207392a6a7c0110e92efb/skills/react-view-transitions/AGENTS.md)

## Read order

1. Read the local [`SKILL.md`](SKILL.md) first; it contains Home-Control-specific integration constraints.
2. Read the upstream [`AGENTS.md`](https://github.com/vercel-labs/agent-skills/blob/5a37a6329fbad3666c3207392a6a7c0110e92efb/skills/react-view-transitions/AGENTS.md) only when a complete compiled reference is needed.
3. Otherwise read only the relevant upstream file:
   - [`css-recipes.md`](https://github.com/vercel-labs/agent-skills/blob/5a37a6329fbad3666c3207392a6a7c0110e92efb/skills/react-view-transitions/references/css-recipes.md)
   - [`implementation.md`](https://github.com/vercel-labs/agent-skills/blob/5a37a6329fbad3666c3207392a6a7c0110e92efb/skills/react-view-transitions/references/implementation.md)
   - [`nextjs.md`](https://github.com/vercel-labs/agent-skills/blob/5a37a6329fbad3666c3207392a6a7c0110e92efb/skills/react-view-transitions/references/nextjs.md)
   - [`patterns.md`](https://github.com/vercel-labs/agent-skills/blob/5a37a6329fbad3666c3207392a6a7c0110e92efb/skills/react-view-transitions/references/patterns.md)
   - [`troubleshooting.md`](https://github.com/vercel-labs/agent-skills/blob/5a37a6329fbad3666c3207392a6a7c0110e92efb/skills/react-view-transitions/references/troubleshooting.md)

Do not install, clone, vendor, or copy the upstream skill. Fetch the required file directly from its GitHub URL at commit `5a37a6329fbad3666c3207392a6a7c0110e92efb`.

## Home-Control Dashboard overrides

- The local root `AGENTS.md` and architecture rules take precedence over generic guidance.
- Use the existing Animate UI `PageTransition` / `PageTransitionShared` primitives for page and major-view transitions. Do not create a parallel hand-rolled system where those primitives already own behavior.
- Keep `ThemeToggle` isolated from page transitions.
- Keep real-time IoT controls, GPIO interactions, telemetry, Canvas surfaces, and workflow nodes immediate; do not delay device interaction for decorative motion.
- Respect both `animationsEnabled` and `prefers-reduced-motion`.
- React `<ViewTransition>` and `addTransitionType` are stable in React 19.3+. Verify the installed React version before use; do not recommend Canary solely to obtain these APIs. See the [official React 19.3 release notes](https://react.dev/blog/2026/09/09/react-19-3).
