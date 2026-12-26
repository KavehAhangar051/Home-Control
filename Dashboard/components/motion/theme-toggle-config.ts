/**
 * @file components/motion/theme-toggle-config.ts
 * @description Circle and rectangle View Transition styles and origin maps for ThemeToggle.
 */

import { DURATION, EASE_IN_OUT, EASE_OUT } from "@/lib/ease";

export const THEME_VARIANTS = ["circle-blur", "circle", "rectangle"] as const;

export type ThemeVariant = (typeof THEME_VARIANTS)[number];

export type RectStart =
  "top-left" | "top-right" | "bottom-left" | "bottom-right" | "center" | "bottom-up";

export const VT_STYLE_ID = "beui-theme-toggle-vt";
export const DEFAULT_THEME_VARIANT: ThemeVariant = "circle-blur";

const cssEasing = (curve: readonly number[]) => `cubic-bezier(${curve.join(", ")})`;

export const VT_CSS = `
html[data-beui-vt="rect"]::view-transition-old(root) {
  animation: none;
  mix-blend-mode: normal;
}
html[data-beui-vt="rect"]::view-transition-new(root) {
  mix-blend-mode: normal;
  animation: beui-rect-reveal ${DURATION.page * 1000}ms ${cssEasing(EASE_OUT)};
}
html[data-beui-vt="circle"]::view-transition-old(root),
html[data-beui-vt="circle-blur"]::view-transition-old(root) {
  animation: none;
  mix-blend-mode: normal;
}
html[data-beui-vt="circle"]::view-transition-new(root) {
  mix-blend-mode: normal;
  animation: beui-circle-reveal ${DURATION.slow * 1000}ms ${cssEasing(EASE_IN_OUT)};
}
html[data-beui-vt="circle-blur"]::view-transition-new(root) {
  mix-blend-mode: normal;
  animation: beui-circle-blur-reveal ${DURATION.slow * 1000}ms ${cssEasing(EASE_IN_OUT)};
  /* Scoped to the short-lived full-page snapshot, never promoted at rest. */
  will-change: filter;
}
@keyframes beui-rect-reveal {
  from { clip-path: var(--beui-vt-from, inset(100% 0 0 0)); }
  to   { clip-path: inset(0 0 0 0); }
}
@keyframes beui-circle-reveal {
  from { clip-path: circle(0% at var(--beui-vt-origin, 50% 100%)); }
  to   { clip-path: circle(150% at var(--beui-vt-origin, 50% 100%)); }
}
@keyframes beui-circle-blur-reveal {
  from { clip-path: circle(0% at var(--beui-vt-origin, 50% 100%)); filter: blur(8px); }
  to   { clip-path: circle(150% at var(--beui-vt-origin, 50% 100%)); filter: blur(0px); }
}
`;

export const RECT_FROM: Record<RectStart, string> = {
  "top-left": "inset(0 100% 100% 0)",
  "top-right": "inset(0 0 100% 100%)",
  "bottom-left": "inset(100% 100% 0 0)",
  "bottom-right": "inset(100% 0 0 100%)",
  center: "inset(50% 50% 50% 50%)",
  "bottom-up": "inset(100% 0 0 0)",
};

export const CIRCLE_ORIGIN: Record<RectStart, string> = {
  "top-left": "0% 0%",
  "top-right": "100% 0%",
  "bottom-left": "0% 100%",
  "bottom-right": "100% 100%",
  center: "50% 50%",
  "bottom-up": "50% 100%",
};
