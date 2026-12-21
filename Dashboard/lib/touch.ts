export const TOUCH_GESTURE_CLASS = "touch-none select-none";

export function capturePointer(target: EventTarget | null, pointerId: number): void {
  if (target && "setPointerCapture" in target && typeof (target as Element).setPointerCapture === "function") {
    try {
      (target as Element).setPointerCapture(pointerId);
    } catch {
      // Ignore if pointer already released
    }
  }
}

export function releasePointer(target: EventTarget | null, pointerId: number): void {
  if (target && "releasePointerCapture" in target && typeof (target as Element).releasePointerCapture === "function") {
    try {
      if ((target as Element).hasPointerCapture?.(pointerId)) {
        (target as Element).releasePointerCapture(pointerId);
      }
    } catch {
      // Ignore if already released
    }
  }
}
