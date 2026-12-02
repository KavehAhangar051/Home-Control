---
name: threejs-materials
description: Three.js materials - PBR, basic, phong, shader materials, material properties. Use when styling meshes, working with textures, creating custom shaders, or optimizing material performance.
---

# Three.js Materials

Use this skill for materials work in Three.js. Read [references/threejs-materials-guide.md](references/threejs-materials-guide.md) for the complete API guidance, examples, and implementation patterns.

## Home-Control Dashboard constraints

Read `ARCHITECTURE.md` and inspect the existing Spatial workspace before changing 3D code. Match the installed `three` version and existing asset pipeline; do not copy examples blindly or add dependencies. Preserve lazy-loading boundaries, frame-budget behavior, resource disposal, accessibility fallbacks, and existing workspace behavior. Keep the implementation focused on the requested 3D surface. Follow `AGENTS.md` and `docs/TESTING.md`; do not add tests unless explicitly requested for critical domain/protocol logic, and never use Playwright.
