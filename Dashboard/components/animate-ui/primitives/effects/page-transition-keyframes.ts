import { CSS_EASE_DRAWER, CSS_EASE_OUT } from "@/lib/ease";

export const PAGE_TRANSITION_EFFECTS = [
  "fade",
  "slide",
  "push",
  "zoom",
  "iris",
  "wipe",
  "bands",
  "stack",
  "flow",
  "chop",
] as const;

export type PageTransitionEffectPreset = (typeof PAGE_TRANSITION_EFFECTS)[number];

export type PageTransitionDirection = "forward" | "back";

export interface PageTransitionOrigin {
  x: number;
  y: number;
}

export interface PageTransitionViewportSize {
  width: number;
  height: number;
}

export interface PageTransitionContainerRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Converts a viewport-relative pointer origin into the animated container's local percentages. */
export function mapViewportOriginToContainer(
  origin: PageTransitionOrigin,
  viewport: PageTransitionViewportSize,
  container: PageTransitionContainerRect,
): PageTransitionOrigin {
  const viewportX = (origin.x / 100) * viewport.width;
  const viewportY = (origin.y / 100) * viewport.height;

  const localX =
    viewport.width > 0 && container.width > 0
      ? ((viewportX - container.left) / container.width) * 100
      : 50;

  const localY =
    viewport.height > 0 && container.height > 0
      ? ((viewportY - container.top) / container.height) * 100
      : 50;

  return {
    x: Math.max(0, Math.min(100, localX)),
    y: Math.max(0, Math.min(100, localY)),
  };
}

/**
 * Mirrors the entrance keyframes in styles/view-transitions.css for DOM-based
 * browsers that use WAAPI instead of native View Transition snapshots.
 */
export function buildPageTransitionEntranceKeyframes(
  effect: PageTransitionEffectPreset,
  direction: PageTransitionDirection,
  isRtl: boolean,
  origin: PageTransitionOrigin = { x: 50, y: 50 },
): Keyframe[] {
  const directionSign = (isRtl ? -1 : 1) * (direction === "back" ? -1 : 1);

  switch (effect) {
    case "fade":
      return [{ opacity: 0 }, { opacity: 1 }];

    case "flow":
      return [
        {
          opacity: 0,
          transform: `translate3d(${26 * directionSign}px, 0, 0) scale3d(0.98, 0.98, 1)`,
        },
        { opacity: 1, transform: "translate3d(0, 0, 0) scale3d(1, 1, 1)" },
      ];

    case "slide":
      return [
        {
          opacity: 0.85,
          transform: `translate3d(${100 * directionSign}%, 0, 0)`,
        },
        { opacity: 1, transform: "translate3d(0, 0, 0)" },
      ];

    case "push":
      return [
        { transform: `translate3d(${100 * directionSign}%, 0, 0)` },
        { transform: "translate3d(0, 0, 0)" },
      ];

    case "zoom":
      return [
        { opacity: 0, transform: "scale3d(1.05, 1.05, 1) translateZ(0)" },
        { opacity: 1, transform: "scale3d(1, 1, 1) translateZ(0)" },
      ];

    case "iris":
      return [
        { clipPath: `circle(0% at ${origin.x}% ${origin.y}%)` },
        { clipPath: `circle(150% at ${origin.x}% ${origin.y}%)` },
      ];

    case "wipe":
      return [{ clipPath: "inset(0 0 0 100%)" }, { clipPath: "inset(0 0 0 0)" }];

    case "bands":
      return [
        {
          clipPath:
            "polygon(0% 0%, 0% 25%, 0% 25%, 0% 50%, 0% 50%, 0% 75%, 0% 75%, 0% 100%, 0% 100%, 0% 0%)",
          offset: 0,
        },
        {
          clipPath:
            "polygon(0% 0%, 100% 0%, 100% 25%, 55% 25%, 55% 50%, 85% 50%, 85% 75%, 40% 75%, 40% 100%, 0% 100%)",
          offset: 0.5,
        },
        {
          clipPath:
            "polygon(0% 0%, 100% 0%, 100% 25%, 100% 25%, 100% 50%, 100% 50%, 100% 75%, 100% 75%, 100% 100%, 0% 100%)",
          offset: 1,
        },
      ];

    case "stack":
      return [
        {
          transform: "translate3d(0, 6%, 0) scale3d(0.98, 0.98, 1)",
          opacity: 0,
        },
        {
          transform: "translate3d(0, 0, 0) scale3d(1, 1, 1)",
          opacity: 1,
        },
      ];

    case "chop":
      return [
        { clipPath: "inset(0 50% 0 50%)", opacity: 0.7 },
        { clipPath: "inset(0 0 0 0)", opacity: 1 },
      ];
  }
}

export function getPageTransitionEntranceEasing(effect: PageTransitionEffectPreset): string {
  return effect === "slide" || effect === "push" || effect === "stack"
    ? CSS_EASE_DRAWER
    : CSS_EASE_OUT;
}
