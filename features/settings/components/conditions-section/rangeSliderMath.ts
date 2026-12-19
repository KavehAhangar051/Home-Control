export interface NormalizedRangeDomain {
  min: number;
  max: number;
  span: number;
  step: number;
}

export interface RangeTrackGeometry {
  minPct: number;
  maxPct: number;
  bandWidthPct: number;
  leftHystPct: number;
  leftHystWidthPct: number;
  rightHystStartPct: number;
  rightHystWidthPct: number;
  livePct: number | null;
  isLiveInside: boolean;
}

export function normalizeSliderDomain(
  domainMin: number,
  domainMax: number,
  precision = 0,
): NormalizedRangeDomain {
  const safeMin = Number.isFinite(domainMin) ? domainMin : 0;
  const safeMax = Number.isFinite(domainMax) && domainMax > safeMin ? domainMax : safeMin + 1;
  const safePrecision = Math.max(0, Math.min(4, Math.floor(precision)));
  const step = safePrecision > 0 ? Number((1 / 10 ** safePrecision).toFixed(safePrecision)) : 1;

  return {
    min: safeMin,
    max: safeMax,
    span: safeMax - safeMin,
    step,
  };
}

export function roundToPrecision(value: number, precision = 0): number {
  const safePrecision = Math.max(0, Math.min(4, Math.floor(precision)));

  if (safePrecision === 0) {
    return Math.round(value);
  }

  const factor = 10 ** safePrecision;

  return Math.round(value * factor) / factor;
}

export function clampSliderValue(
  value: number,
  domainMin: number,
  domainMax: number,
  precision = 0,
): number {
  const domain = normalizeSliderDomain(domainMin, domainMax, precision);

  if (!Number.isFinite(value)) {
    return roundToPrecision(domain.min, precision);
  }

  const clamped = Math.min(domain.max, Math.max(domain.min, value));

  return Math.min(domain.max, Math.max(domain.min, roundToPrecision(clamped, precision)));
}

export function valueToTrackPercent(value: number, domainMin: number, domainMax: number): number {
  const domain = normalizeSliderDomain(domainMin, domainMax, 0);

  if (!Number.isFinite(value) || domain.span <= 0) {
    return 0;
  }

  const pct = ((value - domain.min) / domain.span) * 100;

  return Math.min(100, Math.max(0, pct));
}

export function trackRatioToValue(
  ratio: number,
  domainMin: number,
  domainMax: number,
  precision = 0,
): number {
  const domain = normalizeSliderDomain(domainMin, domainMax, precision);
  const clampedRatio = Number.isFinite(ratio) ? Math.min(1, Math.max(0, ratio)) : 0;
  const raw = domain.min + clampedRatio * domain.span;

  return clampSliderValue(raw, domain.min, domain.max, precision);
}

export function panRangeWindow(
  curMin: number,
  curMax: number,
  deltaValue: number,
  domainMin: number,
  domainMax: number,
  precision = 0,
): [number, number] {
  const domain = normalizeSliderDomain(domainMin, domainMax, precision);
  const lo = clampSliderValue(Math.min(curMin, curMax), domain.min, domain.max, precision);
  const hi = clampSliderValue(Math.max(curMin, curMax), domain.min, domain.max, precision);
  const width = Math.max(0, hi - lo);

  if (!Number.isFinite(deltaValue)) {
    return [lo, hi];
  }

  const maxStart = Math.max(domain.min, domain.max - width);

  const nextLo = clampSliderValue(
    Math.min(maxStart, Math.max(domain.min, lo + deltaValue)),
    domain.min,
    domain.max,
    precision,
  );

  const nextHi = clampSliderValue(nextLo + width, domain.min, domain.max, precision);

  return [Math.min(nextLo, nextHi), Math.max(nextLo, nextHi)];
}

export function computeRangeTrackGeometry(params: {
  domainMin: number;
  domainMax: number;
  minValue: number;
  maxValue: number;
  hysteresis?: number;
  liveValue?: number;
}): RangeTrackGeometry {
  const lo = Math.min(params.minValue, params.maxValue);
  const hi = Math.max(params.minValue, params.maxValue);
  const hyst = Math.max(0, Number.isFinite(params.hysteresis) ? (params.hysteresis ?? 0) : 0);

  const minPct = valueToTrackPercent(lo, params.domainMin, params.domainMax);
  const maxPct = valueToTrackPercent(hi, params.domainMin, params.domainMax);
  const bandWidthPct = Math.max(0, maxPct - minPct);

  const leftHystPct = valueToTrackPercent(lo - hyst, params.domainMin, params.domainMax);
  const leftHystWidthPct = Math.max(0, minPct - leftHystPct);

  const rightHystEndPct = valueToTrackPercent(hi + hyst, params.domainMin, params.domainMax);
  const rightHystWidthPct = Math.max(0, rightHystEndPct - maxPct);

  const liveVal = params.liveValue;
  const hasLive = liveVal !== undefined && Number.isFinite(liveVal);

  const livePct = hasLive
    ? valueToTrackPercent(liveVal, params.domainMin, params.domainMax)
    : null;

  const isLiveInside = hasLive && liveVal >= lo && liveVal <= hi;

  return {
    minPct,
    maxPct,
    bandWidthPct,
    leftHystPct,
    leftHystWidthPct,
    rightHystStartPct: maxPct,
    rightHystWidthPct,
    livePct,
    isLiveInside,
  };
}
