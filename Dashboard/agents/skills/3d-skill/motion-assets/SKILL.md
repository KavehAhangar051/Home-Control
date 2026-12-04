---
name: motion-assets
description: Plans and generates the images and video clips an animated website needs with AI image and video models, without wasting money. Covers proposing the concept and asset list with exact prompts and costs before spending, keeping one style across every asset, start and end frames for clips that chain or loop, choosing a model by what it can do, calibrating cost, staying under rate limits, recovering failed jobs, fixing loops and outpaints, and logging every prompt so the project can be rebuilt. Use whenever a site needs generated heroes, characters, product shots, textures, background loops or camera-move clips, or when someone says "use Higgsfield", "use Runway", "use Kling", "use Veo", "generate the assets" or "animate this image".
---

# motion-assets

**Canonical instructions:** [`skills/motion-assets/SKILL.md`](https://github.com/Moh4696/open-3d-skills/blob/abb53d2322de84e18c644c4fb43bbddd2cb6ca7e/skills/motion-assets/SKILL.md) in [`Moh4696/open-3d-skills@abb53d2322de84e18c644c4fb43bbddd2cb6ca7e`](https://github.com/Moh4696/open-3d-skills/tree/abb53d2322de84e18c644c4fb43bbddd2cb6ca7e/skills/motion-assets).

Do not install, clone, vendor, or copy this upstream skill. Read its `SKILL.md` directly from GitHub and follow only the sections relevant to the current task. If the upstream instructions link to more references, open those exact files at the same pinned commit.

## Local runtime files

The executable assets are already present in this repository. Use the corresponding paths under `agents/skills/3d-skill/motion-assets/`; do not download duplicate copies:
- `scripts/loop_check.py`
- `scripts/paste_back.py`

Install only a script's runtime dependencies when that script is actually needed; this is not a skill installation. Do not replace or update local runtime files without reviewing their effect on the project.
