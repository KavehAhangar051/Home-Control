// Shared touch primitives. iOS and iPadOS run their own gestures on top of the
// page — the long-press selection callout and the selection it drags in with
// it — and they win: once the platform claims a touch it cancels ours
// mid-gesture, so a press-and-hold or a drag simply dies. Surfaces that own
// their gesture have to opt out.
//
// What the two classes below cover, precisely:
// - `-webkit-touch-callout: none` stops iOS's long-press callout. WebKit-only:
//   it is not a property other engines have, so it is inert everywhere else.
// - `user-select: none` stops the long-press selection on every engine,
//   Android included, and stops a drag from painting a selection under the
//   cursor. It is inherited, so it reaches every descendant — which is why the
//   two classes differ only in whether they apply it unconditionally.
// What neither covers:
// - Chrome for Android's long-press menu on a link or an image. No CSS
//   suppresses it; a gesture surface that wraps one needs its own
//   `onContextMenu` with `preventDefault()`.
// - The native drag of an `<img>` or `<a>` descendant. `-webkit-user-drag` is
//   not inherited and plain divs and buttons are not drag sources, so setting
//   it on the surface does nothing — the child itself needs `draggable={false}`.

/**
 * Classes for a surface that *is* the control: a thumb, a drum, a stage, a
 * handle, a hold button. Selection is suppressed on every input, because a
 * drag that highlights the control's own label is wrong on a mouse too.
 * Compose with `touch-none` when the surface also owns the scroll axis — leave
 * it off when the page must still scroll from there.
 */
export const TOUCH_GESTURE_CLASS = "select-none [-webkit-touch-callout:none]";

/**
 * Pointer capture, best effort. WebKit throws `NotFoundError` when the pointer
 * is already gone by the time the handler runs — routine on iOS, where the
 * system can claim the touch first — and an uncaught throw takes the rest of
 * the handler, the gesture included, down with it. Touch pointers carry
 * implicit capture anyway, so losing it is never fatal.
 */
export function capturePointer(element: Element, pointerId: number) {
  try {
    element.setPointerCapture(pointerId);
  } catch {
    // Pointer is no longer active — implicit capture still applies on touch.
  }
}

/**
 * Direction lock for a horizontal slider inside a scrolling page.
 *
 * A touch that lands on the track (every slider variant here sets
 * `touch-action: pan-y`, so the browser may still take the gesture over to
 * scroll the page) must not move the value until the gesture proves it is
 * horizontal. The press stays undecided — no value change, no pointer
 * capture — while either axis is still within the slop. A clearly vertical
 * pull (ties included) is handed back to the browser as a scroll; a clearly
 * horizontal pull engages the slider. Deciding on the first few pixels of
 * sideways drift is what made scrolling over a slider change its value: the
 * browser sends moves before it takes over the pan, all of them diagonal.
 *
 * Mouse and pen drags cannot scroll the page (the wheel and keys do that),
 * so they engage on sideways intent alone — a diagonal mouse drag that
 * leaves the track keeps working, as it always has.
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

/** Release a capture taken with `capturePointer`, ignoring a stale pointer. */
export function releasePointer(element: Element, pointerId: number) {
  try {
    if (element.hasPointerCapture(pointerId)) {
      element.releasePointerCapture(pointerId);
    }
  } catch {
    // Capture was already dropped by the browser.
  }
}
