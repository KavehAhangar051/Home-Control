---
name: design-mobile-apps
description: Use when the user wants to design a mobile app or UI screens, when they mention their Sleek (sleek.design) projects, or when implementing Sleek designs in code (HTML, React Native, SwiftUI).
compatibility: Requires SLEEK_API_KEY environment variable. Network access limited to https://sleek.design only.
metadata:
  requires-env: SLEEK_API_KEY
  allowed-hosts: https://sleek.design
---

# Designing with Sleek

Use this skill only when the user explicitly asks to create or implement mobile designs through Sleek. Read [references/sleek-api-workflow.md](references/sleek-api-workflow.md) for the full API contract, device authorization flow, screen generation, implementation, and error handling guidance.

## Home-Control Dashboard policy override

- Do not use Sleek for ordinary dashboard UI work or assume a Sleek account/API key is available. Use the existing Next.js/React/TypeScript stack and project UI skills unless the user explicitly requests Sleek.
- Never ask the user to paste a raw API key into chat, source code, a commit, or a repository file. Use the documented device authorization flow only with explicit user approval; do not persist secrets in the repository.
- Before sending project information or images to Sleek, obtain explicit authorization and exclude credentials, private broker details, device identifiers, household data, and other sensitive content.
- Follow `AGENTS.md`, `ARCHITECTURE.md`, and `DESIGN.md`. Preserve RTL, accessibility, static-export constraints, hardware behavior, and backend contracts.
- Never use Playwright or add tests contrary to `docs/TESTING.md`.
