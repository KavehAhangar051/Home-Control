export interface WebVitalsSnapshot {
  lcp: number | null;
  cls: number | null;
  inp: number | null;
  fcp: number | null;
  ttfb: number | null;
  updatedAt: number;
}

let snapshot: WebVitalsSnapshot = {
  lcp: null,
  cls: null,
  inp: null,
  fcp: null,
  ttfb: null,
  updatedAt: Date.now(),
};

export function startWebVitalsMonitor(): void {
  // Handled by PerformanceObserver inside usePerfObserver.
}

export function getWebVitalsSnapshot(): WebVitalsSnapshot {
  return { ...snapshot };
}

export function resetWebVitalsSnapshot(): void {
  snapshot = {
    lcp: null,
    cls: null,
    inp: null,
    fcp: null,
    ttfb: null,
    updatedAt: Date.now(),
  };
}
