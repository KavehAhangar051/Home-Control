---
name: threejs-animation
description: Three.js animation - keyframe animation, skeletal animation, morph targets, animation mixing. Use when animating objects, playing GLTF animations, creating procedural motion, or blending animations.
---

# Three.js Animation

Use this skill for animation work in Three.js. Read [references/threejs-animation-guide.md](references/threejs-animation-guide.md) for the complete API guidance, examples, and implementation patterns.

## Home-Control Dashboard constraints

Read `ARCHITECTURE.md` and inspect the existing Spatial workspace before changing 3D code. Match the installed `three` version and existing scene/render lifecycle; do not copy examples blindly or add dependencies. Preserve lazy-loading boundaries, frame-budget behavior, resource disposal, accessibility fallbacks, and existing workspace behavior. Keep the implementation focused on the requested 3D surface. Follow `AGENTS.md` and `docs/TESTING.md`; do not add tests unless explicitly requested for critical domain/protocol logic, and never use Playwright.
