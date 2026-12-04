---
name: imagegen-frontend-mobile
description: Generate premium, app-native mobile screen concepts and multi-screen flows as images only. Use when the user explicitly requests mobile UI imagery or visual concepts for iOS, Android, or cross-platform apps; do not use for code implementation.
---

# Mobile App Image Generation

This skill produces mobile screen images and screen-flow images only. Read [references/mobile-image-art-direction.md](references/mobile-image-art-direction.md) before generating; it contains the detailed art-direction, readability, platform-awareness, composition, and multi-screen consistency rules.

## Home-Control Dashboard boundary

- Use only for an explicit request for mobile UI images or visual concepts. If the user wants a working screen in the application, implement the existing React/Next.js code instead.
- Preserve the existing Home-Control visual identity and Persian RTL language when the user requests imagery for this product. Do not invent device states, hardware capabilities, metrics, settings, or controls.
- Treat supplied screenshots and brand assets as source context; do not fabricate real project screenshots or claim that a generated image is a functioning UI.
- Follow `AGENTS.md` and `DESIGN.md`; do not introduce UI preview cards or duplicate explanatory text that the product has intentionally removed.
