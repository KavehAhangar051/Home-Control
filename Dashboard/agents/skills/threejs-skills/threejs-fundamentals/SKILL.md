---
name: threejs-fundamentals
description: Three.js scene setup, cameras, renderer, Object3D hierarchy, coordinate systems. Use when setting up 3D scenes, creating cameras, configuring renderers, managing object hierarchies, or working with transforms.
---

# Three.js Fundamentals

**Canonical technical guide:** [`CloudAI-X/threejs-skills/threejs-fundamentals/SKILL.md`](https://github.com/CloudAI-X/threejs-skills/blob/0e181866f095b5f06d005133876e926515390d95/skills/threejs-fundamentals/SKILL.md) at pinned commit [`0e181866f095b5f06d005133876e926515390d95`](https://github.com/CloudAI-X/threejs-skills/tree/0e181866f095b5f06d005133876e926515390d95). Read the relevant sections of that upstream file directly from GitHub before implementing this topic. Do not install, clone, vendor, or copy the upstream skill.

## Home-Control Dashboard constraints

- Read the root `AGENTS.md` and `ARCHITECTURE.md`; inspect the existing Spatial workspace and its current scene/render lifecycle before changing 3D code.
- Match the repository's installed `three` version and current renderer. The upstream guide targets a newer Three.js release; do not upgrade dependencies or copy incompatible APIs just to match it.
- Do not add dependencies unless the task requires them and the project architecture approves them.
- Preserve lazy-loading boundaries, frame-budget behavior, resource disposal, accessibility fallbacks, and existing workspace behavior. For loaders/materials/textures, preserve the existing asset pipeline and memory budgets.
- Keep implementation focused on the requested 3D surface. Follow `docs/TESTING.md`; do not add tests unless explicitly requested for critical domain/protocol logic. Never use Playwright.
