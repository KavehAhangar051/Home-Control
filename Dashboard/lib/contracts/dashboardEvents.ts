/**
 * Canonical custom DOM event registry and typed helpers.
 * Eliminates scattered string event names and ad-hoc `CustomEvent` casts.
 */
export const DASHBOARD_EVENTS = {
  PAGE_VISIBILITY_CHANGE: "dashboard:pagevisibilitychange",
  RUNTIME_ERROR: "home-control:runtime-error",
} as const;

export interface RuntimeErrorEventDetail {
  message: string;
  stack?: string;
  componentStack?: string | null;
}

function isBooleanDetail(value: unknown): value is boolean {
  return typeof value === "boolean";
}

/**
 * Extracts a validated boolean visibility payload from a `dashboard:pagevisibilitychange` event.
 * Returns `null` for unrelated or malformed events.
 */
export function readDashboardPageVisibilityDetail(event: Event | undefined): boolean | null {
  if (!event || event.type !== DASHBOARD_EVENTS.PAGE_VISIBILITY_CHANGE) {
    return null;
  }

  if (typeof CustomEvent === "undefined" || !(event instanceof CustomEvent)) {
    return null;
  }

  return isBooleanDetail(event.detail) ? event.detail : null;
}

/**
 * Dispatches the unified dashboard page visibility event on `document` (or a provided `EventTarget`).
 */
export function dispatchDashboardPageVisibility(
  isVisible: boolean,
  target: Pick<EventTarget, "dispatchEvent"> | null = typeof document !== "undefined"
    ? document
    : null,
): void {
  if (!target || typeof CustomEvent === "undefined") return;

  target.dispatchEvent(
    new CustomEvent<boolean>(DASHBOARD_EVENTS.PAGE_VISIBILITY_CHANGE, { detail: isVisible }),
  );
}

/**
 * Subscribes to `dashboard:pagevisibilitychange` with a validated boolean callback and cleanup handle.
 */
export function subscribeDashboardPageVisibility(
  handler: (isVisible: boolean) => void,
  target: Pick<EventTarget, "addEventListener" | "removeEventListener"> | null = typeof document !==
  "undefined"
    ? document
    : null,
): () => void {
  if (!target) return () => {};

  let isDisposed = false;

  const listener: EventListener = (event) => {
    const detail = readDashboardPageVisibilityDetail(event);

    if (detail !== null) {
      handler(detail);
    }
  };

  target.addEventListener(DASHBOARD_EVENTS.PAGE_VISIBILITY_CHANGE, listener);

  return () => {
    if (isDisposed) return;

    isDisposed = true;
    target.removeEventListener(DASHBOARD_EVENTS.PAGE_VISIBILITY_CHANGE, listener);
  };
}

/**
 * Dispatches a structured React Error Boundary diagnostics event for the boot diagnostics overlay.
 */
export function dispatchRuntimeErrorEvent(
  detail: RuntimeErrorEventDetail,
  target: Pick<EventTarget, "dispatchEvent"> | null = typeof window !== "undefined" ? window : null,
): void {
  if (!target || typeof CustomEvent === "undefined") return;

  target.dispatchEvent(
    new CustomEvent<RuntimeErrorEventDetail>(DASHBOARD_EVENTS.RUNTIME_ERROR, {
      detail,
    }),
  );
}
