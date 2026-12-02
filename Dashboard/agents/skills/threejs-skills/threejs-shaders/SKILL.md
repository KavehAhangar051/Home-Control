---
name: threejs-shaders
description: Three.js shaders - GLSL, ShaderMaterial, uniforms, custom effects. Use when creating custom visual effects, modifying vertices, writing fragment shaders, or extending built-in materials.
---

# Three.js Shaders

Use this skill for shaders work in Three.js. Read [references/threejs-shaders-guide.md](references/threejs-shaders-guide.md) for the complete API guidance, examples, and implementation patterns.

## Home-Control Dashboard constraints

Read `ARCHITECTURE.md` and inspect the existing Spatial workspace before changing 3D code. Match the installed `three` version and existing asset pipeline; do not copy examples blindly or add dependencies. Preserve lazy-loading boundaries, frame-budget behavior, resource disposal, accessibility fallbacks, and existing workspace behavior. Keep the implementation focused on the requested 3D surface. Follow `AGENTS.md` and `docs/TESTING.md`; do not add tests unless explicitly requested for critical domain/protocol logic, and never use Playwright.
