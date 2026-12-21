const listeners = new Set<(dpr: number) => void>();

export function getDisplayDpr(): number {
  if (typeof window === "undefined") return 1;
  return Math.max(1, Math.min(3, window.devicePixelRatio || 1));
}

export function snapToDevicePixel(value: number, dpr = getDisplayDpr()): number {
  return Math.round(value * dpr) / dpr;
}

export function subscribeDisplayDpr(cb: (dpr: number) => void): () => void {
  listeners.add(cb);
  if (typeof window === "undefined") return () => listeners.delete(cb);
  const onResize = () => cb(getDisplayDpr());
  window.addEventListener("resize", onResize, { passive: true });
  return () => {
    listeners.delete(cb);
    window.removeEventListener("resize", onResize);
  };
}
