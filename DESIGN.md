# DESIGN.md — UI, Motion & Visual System Guide

Compact design guide for **Home-Control-Dashboard** (complements `AGENTS.md` without repeating global repo/git rules).

## 1. Visual & Layout Principles
- Keep dashboard layouts clear, scannable, and consistent across desktop and mobile/Capacitor views (`app/`, `components/`, `features/dashboard/`, `features/lighting/`).
- Separate presentation components (`components/ui/`, `components/reui/`, `components/charts/`, `components/gauge/`) from device protocol/hardware state logic.
- Respect RTL/Persian typography and layout helpers (`lib/i18n.tsx`, `lib/persianText.ts`, `app/globals.css`) where applicable.

## 2. Motion & Animation Fidelity
- When **UI animations** are enabled in the dashboard, preserve animations, transitions, and motion polish—never strip or degrade UI/UX motion solely for performance.
- Keep motion smooth, intentional, and aligned with `components/motion/`, `components/animate-ui/`, and `lib/motion/`.

## 3. Verification
- Check visual/layout/motion behavior and relevant lint/typecheck/test commands before concluding, and report exact results and skipped checks.

- Android update compatibility requires the single persistent release keystore. Verify its certificate against `docs/android-release-certificate.sha256` before releasing APKs or AABs.
