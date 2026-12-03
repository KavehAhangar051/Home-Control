---
name: cursor-rig
description: Makes a painted or illustrated character turn its head to follow the visitor's cursor, looking like one continuous painting that moves, without a 3D model or face tracking. Generates head-pose keyframes with an image-editing model and head-turn clips with an image-to-video model, then builds a pose grid on one fixed body (selected by measured head position, aligned, masked, with optical-flow in-betweens) and plays it with a spring-driven canvas player that also blinks. Use when someone wants a hero character, mascot or portrait whose eyes or face follow the mouse, a "look at the cursor" effect, or an illustration that reacts to the visitor.
---

# cursor-rig

**Canonical instructions:** [`skills/cursor-rig/SKILL.md`](https://github.com/Moh4696/open-3d-skills/blob/abb53d2322de84e18c644c4fb43bbddd2cb6ca7e/skills/cursor-rig/SKILL.md) in [`Moh4696/open-3d-skills@abb53d2322de84e18c644c4fb43bbddd2cb6ca7e`](https://github.com/Moh4696/open-3d-skills/tree/abb53d2322de84e18c644c4fb43bbddd2cb6ca7e/skills/cursor-rig).

Do not install, clone, vendor, or copy this upstream skill. Read its `SKILL.md` directly from GitHub and follow only the sections relevant to the current task. If the upstream instructions link to more references, open those exact files at the same pinned commit.

## Local runtime files

The executable assets are already present in this repository. Use the corresponding paths under `agents/skills/3d-skill/cursor-rig/`; do not download duplicate copies:
- `assets/rig.js`
- `scripts/build_rig.py`

Install only a script's runtime dependencies when that script is actually needed; this is not a skill installation. Do not replace or update local runtime files without reviewing their effect on the project.
