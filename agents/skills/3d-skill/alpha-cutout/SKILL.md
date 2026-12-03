---
name: alpha-cutout
description: Turns an AI-generated (or filmed) clip of a character or product into a transparent, web-ready animation by shooting it on a flat chroma plate and keying it with per-frame plate measurement and edge unmixing. Delivers stacked-alpha MP4 that plays with transparency in every browser including Safari, VP9 alpha WebM, or keyed WebP frame sequences for scroll scrubbing. Use when an animated subject has to sit over page content, between layers of type, or over a 3D scene, when someone asks for "transparent video", "video with alpha", "remove the background from this clip", or when a generated video has a background that should not be there.
---

# alpha-cutout

**Canonical instructions:** [`skills/alpha-cutout/SKILL.md`](https://github.com/Moh4696/open-3d-skills/blob/abb53d2322de84e18c644c4fb43bbddd2cb6ca7e/skills/alpha-cutout/SKILL.md) in [`Moh4696/open-3d-skills@abb53d2322de84e18c644c4fb43bbddd2cb6ca7e`](https://github.com/Moh4696/open-3d-skills/tree/abb53d2322de84e18c644c4fb43bbddd2cb6ca7e/skills/alpha-cutout).

Do not install, clone, vendor, or copy this upstream skill. Read its `SKILL.md` directly from GitHub and follow only the sections relevant to the current task. If the upstream instructions link to more references, open those exact files at the same pinned commit.

## Local runtime files

The executable assets are already present in this repository. Use the corresponding paths under `agents/skills/3d-skill/alpha-cutout/`; do not download duplicate copies:
- `assets/alpha-video.js`
- `scripts/key.py`
- `scripts/plate.py`

Install only a script's runtime dependencies when that script is actually needed; this is not a skill installation. Do not replace or update local runtime files without reviewing their effect on the project.
