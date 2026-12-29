export const TOUCH_GESTURE_CLASS = "select-none [-webkit-touch-callout:none]";

export function capturePointer(target: EventTarget | null, pointerId: number): void {
  if (target instanceof Element && typeof target.setPointerCapture === "function") {
    try {
      target.setPointerCapture(pointerId);
    } catch {
      // Ignore pointer capture failures on detached or synthetic targets.
    }
  }
}

export function releasePointer(target: EventTarget | null, pointerId: number): void {
  if (target instanceof Element && typeof target.releasePointerCapture === "function") {
    try {
      if (!target.hasPointerCapture || target.hasPointerCapture(pointerId)) {
        target.releasePointerCapture(pointerId);
      }
    } catch {
      // Ignore release failures on synthetic events.
    }
  }
}

/**
 * Direction lock for a horizontal slider inside a scrolling page.
 */
export type SliderGestureDirection = "slider" | "scroll" | "undecided";

/** Travel (px) a touch must cover on an axis before that axis can win. */
export const SLIDER_TOUCH_SLOP_PX = 8;

const SLIDER_POINTER_SLOP_PX = 4;

export function resolveSliderGestureDirection(
  pointerType: string,
  dx: number,
  dy: number,
): SliderGestureDirection {
  const axis = Math.abs(dx);
  const cross = Math.abs(dy);

  if (pointerType !== "touch") {
    return axis >= SLIDER_POINTER_SLOP_PX ? "slider" : "undecided";
  }

  // Scroll wins ties: an ambiguous diagonal that the user meant as a page
  // scroll must never change the value by accident.
  if (cross >= SLIDER_TOUCH_SLOP_PX && cross >= axis) return "scroll";

  if (axis >= SLIDER_TOUCH_SLOP_PX && axis > cross) return "slider";

  return "undecided";
}
