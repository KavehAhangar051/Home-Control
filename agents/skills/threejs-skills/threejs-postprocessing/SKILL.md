---
name: threejs-postprocessing
description: Three.js post-processing - EffectComposer, bloom, DOF, screen effects. Use when adding visual effects, color grading, blur, glow, or creating custom screen-space shaders.
---

# Three.js Postprocessing

Use this skill for postprocessing work in Three.js. Read [references/threejs-postprocessing-guide.md](references/threejs-postprocessing-guide.md) for the complete API guidance, examples, and implementation patterns.

## Home-Control Dashboard constraints

Read `ARCHITECTURE.md` and inspect the existing Spatial workspace before changing 3D code. Match the installed `three` version and existing asset pipeline; do not copy examples blindly or add dependencies. Preserve lazy-loading boundaries, frame-budget behavior, resource disposal, accessibility fallbacks, and existing workspace behavior. Keep the implementation focused on the requested 3D surface. Follow `AGENTS.md` and `docs/TESTING.md`; do not add tests unless explicitly requested for critical domain/protocol logic, and never use Playwright.
