---
name: humanizer
description: Humanize or edit text by removing formulaic AI writing patterns while preserving the author's meaning and voice. Use when explicitly asked to humanize, de-AI, de-slop, or review prose before publication.
license: MIT
metadata:
  author: "Siqi Chen (@blader), ported by Hermes Agent"
  version: "2.5.1"
  platforms: "linux, macos, windows"
  related_skills: "better-writing"
---

# Humanizer

Use this skill only for an explicit writing/editing request or when a requested writing artifact needs a focused prose-quality pass. Read [references/humanizer-patterns.md](references/humanizer-patterns.md) for the complete pattern catalog, voice-calibration process, examples, and output method.

## Home-Control Dashboard policy override

Preserve the user's meaning, factual claims, Persian terminology, and intended tone. Never invent anecdotes, first-person experiences, citations, statistics, quotes, or emotional reactions to make text sound human. Do not force humor, messiness, personal opinions, or a more casual tone when the source does not contain them. Do not automatically rewrite all assistant output or project documentation; apply this skill only when it materially improves a requested writing task. For UI copy, also follow the project's concise, non-repetitive UI-copy rules in `AGENTS.md` and `DESIGN.md`.
