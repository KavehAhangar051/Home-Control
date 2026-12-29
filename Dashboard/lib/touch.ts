export const TOUCH_GESTURE_CLASS = "touch-pan-y select-none";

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

export type SliderGestureDirection = "undecided" | "horizontal" | "vertical";

export function resolveSliderGestureDirection(
  pointerType: string,
  dx: number,
  dy: number,
): SliderGestureDirection {
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  if (pointerType === "mouse") return "horizontal";
  const threshold = 6;
  if (absX < threshold && absY < threshold) return "undecided";
  if (absY > absX * 1.2) return "vertical";
  if (absX > absY * 1.1) return "horizontal";
  return "undecided";
}
