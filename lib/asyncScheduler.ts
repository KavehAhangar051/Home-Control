export function scheduleIdleTask(cb: () => void, timeout = 250): () => void {
  if (typeof window === "undefined") return () => {};
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(cb, { timeout });
    return () => window.cancelIdleCallback?.(id);
  }
  const id = window.setTimeout(cb, 32);
  return () => window.clearTimeout(id);
}

const pendingWrites = new Map<string, number>();

export function cancelIdleStorageWrite(key: string): void {
  const id = pendingWrites.get(key);
  if (id !== undefined && typeof window !== "undefined") {
    window.clearTimeout(id);
    pendingWrites.delete(key);
  }
}
