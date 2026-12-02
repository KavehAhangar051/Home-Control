---
name: threejs-textures
description: Three.js textures - texture types, UV mapping, environment maps, texture settings. Use when working with images, UV coordinates, cubemaps, HDR environments, or texture optimization.
---

# Three.js Textures

Use this skill for texture loading, UV mapping, environment maps, texture configuration, and texture optimization. Read [references/threejs-textures-guide.md](references/threejs-textures-guide.md) for the full API guidance and examples.

## Home-Control Dashboard constraints

Read `ARCHITECTURE.md` and inspect the existing Spatial workspace before changing 3D assets. Match the installed `three` version and asset pipeline; do not copy examples blindly or add dependencies. Preserve lazy-loading boundaries, frame-budget behavior, texture disposal, memory budgets, accessibility fallbacks, and existing workspace behavior. Follow `AGENTS.md` and `docs/TESTING.md`; do not add tests unless explicitly requested for critical domain/protocol logic, and never use Playwright.
