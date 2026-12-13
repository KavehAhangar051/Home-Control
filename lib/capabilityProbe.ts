/**
 * Capability helpers for browser APIs that are not implemented on every target.
 *
 * Each helper answers one capability question with an `in` probe, so call sites never branch on
 * `typeof` (which describes a representation) but on the presence of a named feature.
 */

/** Whether a callback/ref prop holds a function rather than a ref object. */
export function isCallable(value: CallableCandidate): value is CallableFunction {
  return typeof value === "function";
}

/** A value that may or may not be a callable callback. */
export type CallableCandidate = CallableFunction | RefObjectCandidate | null | undefined;

/** The non-callable shape a forwarded ref prop may hold. */
export interface RefObjectCandidate {
  readonly current: unknown;
}

/** Timing for {@link scheduleIdleWork}: how long to wait for idle, and the timer fallback. */
export interface IdleWorkTiming {
  idleTimeoutMs: number;
  fallbackDelayMs: number;
}

/** The Idle Callback API as optional members, i.e. how browsers without it actually look. */
interface IdleCallbackHost {
  requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
  cancelIdleCallback?: (handle: number) => void;
}

/** The window typed for browsers that may not implement the Idle Callback API at all. */
function readIdleCallbackHost(): IdleCallbackHost | null {
  return "requestIdleCallback" in window && "cancelIdleCallback" in window ? window : null;
}

/**
 * Runs `run` during the next idle period, or on a timer where the Idle Callback API is missing
 * (Firefox and older Safari). Returns a function that cancels whichever mechanism was used.
 */
export function scheduleIdleWork(run: () => void, timing: IdleWorkTiming): () => void {
  const host = readIdleCallbackHost();
  const requestIdleCallback = host?.requestIdleCallback;
  const cancelIdleCallback = host?.cancelIdleCallback;

  if (!requestIdleCallback || !cancelIdleCallback) {
    const timer = window.setTimeout(run, timing.fallbackDelayMs);

    return () => window.clearTimeout(timer);
  }

  const handle = requestIdleCallback.call(host, run, { timeout: timing.idleTimeoutMs });

  return () => cancelIdleCallback.call(host, handle);
}

/** Whether this browser can decode an image source into an `ImageBitmap` off the main thread. */
export function supportsImageBitmapDecoding(): boolean {
  return "createImageBitmap" in globalThis;
}

/**
 * Narrows a value to an instance of `ctor` without widening the caller's declared type.
 *
 * `Base` is inferred from the call site, so a value that is already typed is not re-declared
 * as `unknown` just to be tested; the predicate then adds the more specific instance type.
 */
export function hasInstanceOf<Base, Instance extends Base>(
  value: Base,
  ctor: abstract new (...args: never[]) => Instance,
): value is Instance {
  return value instanceof ctor;
}

/** The pointer payload of a DOM event, when the event is a pointer event at all. */
export function readPointerEvent(event: Event): PointerEvent | null {
  return hasInstanceOf(event, PointerEvent) ? event : null;
}

/**
 * Whether an element can run a Web Animation (`element.animate`).
 *
 * The Web Animations API is missing on older Safari and is not in some embedded webviews; the
 * viewport animator falls back to direct style writes there.
 */
export function supportsElementAnimation(element: Element): element is Element & Animatable {
  return "animate" in element;
}
