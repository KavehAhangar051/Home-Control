export function isCallable(value: unknown): value is (...args: unknown[]) => unknown {
  return typeof value === "function";
}

export function scheduleIdleWork(cb: () => void, timeout = 250): () => void {
  if (typeof window === "undefined") return () => {};
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(cb, { timeout });
    return () => window.cancelIdleCallback?.(id);
  }
  const id = window.setTimeout(cb, 24);
  return () => window.clearTimeout(id);
}

export function supportsImageBitmapDecoding(): boolean {
  return typeof window !== "undefined" && typeof window.createImageBitmap === "function";
}
