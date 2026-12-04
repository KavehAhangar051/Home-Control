---
name: exploded-view
description: Builds interactive 3D explainers of how a machine or product works, in three.js, with a staged exploded view driven by a slider or scroll, x-ray shells, a section cut through the casing, labels pinned to parts with leader lines that never cover the model, and hover or click to pick parts. Works on code-built models and loaded GLB files. Use for "show how it works", teardown or cutaway pages, product anatomy, engine, motor, gearbox, camera, phone or vehicle internals, technical education pages, or turning a 2D cutaway drawing into an interactive 3D one.
---

# exploded-view

**Canonical instructions:** [`skills/exploded-view/SKILL.md`](https://github.com/Moh4696/open-3d-skills/blob/abb53d2322de84e18c644c4fb43bbddd2cb6ca7e/skills/exploded-view/SKILL.md) in [`Moh4696/open-3d-skills@abb53d2322de84e18c644c4fb43bbddd2cb6ca7e`](https://github.com/Moh4696/open-3d-skills/tree/abb53d2322de84e18c644c4fb43bbddd2cb6ca7e/skills/exploded-view).

Do not install, clone, vendor, or copy this upstream skill. Read its `SKILL.md` directly from GitHub and follow only the sections relevant to the current task. If the upstream instructions link to more references, open those exact files at the same pinned commit.

## Local runtime files

The executable assets are already present in this repository. Use the corresponding paths under `agents/skills/3d-skill/exploded-view/`; do not download duplicate copies:
- `assets/demo/index.html`
- `assets/demo/motor.js`
- `assets/explode.js`

Install only a script's runtime dependencies when that script is actually needed; this is not a skill installation. Do not replace or update local runtime files without reviewing their effect on the project.
