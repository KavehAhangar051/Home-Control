export type CubicBezierCurve = readonly [number, number, number, number];

export function byteToHex(b: number): string {
  const clamped = Math.max(0, Math.min(255, Math.round(b)));
  return clamped.toString(16).padStart(2, "0");
}

function cubicCoord(p1: number, p2: number, t: number): number {
  const inv = 1 - t;
  return 3 * inv * inv * t * p1 + 3 * inv * t * t * p2 + t * t * t;
}

export function createBezierLut(curve: CubicBezierCurve, samples = 256): Float32Array {
  const lut = new Float32Array(samples);
  const [x1, y1, x2, y2] = curve;
  for (let i = 0; i < samples; i++) {
    const targetX = i / (samples - 1);
    let lo = 0;
    let hi = 1;
    for (let j = 0; j < 10; j++) {
      const mid = (lo + hi) * 0.5;
      if (cubicCoord(x1, x2, mid) < targetX) lo = mid;
      else hi = mid;
    }
    lut[i] = cubicCoord(y1, y2, (lo + hi) * 0.5);
  }
  return lut;
}

export function sampleEqualArcCubicBezier(
  curve: CubicBezierCurve,
  t: number,
): number {
  const x = Math.max(0, Math.min(1, t));
  const [x1, y1, x2, y2] = curve;
  let lo = 0;
  let hi = 1;
  for (let j = 0; j < 10; j++) {
    const mid = (lo + hi) * 0.5;
    if (cubicCoord(x1, x2, mid) < x) lo = mid;
    else hi = mid;
  }
  return cubicCoord(y1, y2, (lo + hi) * 0.5);
}

export function lookupSin(radians: number): number {
  return Math.sin(radians);
}
export function lookupCos(radians: number): number {
  return Math.cos(radians);
}
export function lookupSinPi(t: number): number {
  return Math.sin(t * Math.PI);
}
export function lookupWaveCrest(t: number): number {
  return Math.max(0, Math.sin(t * Math.PI));
}
export function lookupRulerWake(distance: number, radius = 48): number {
  const d = Math.abs(distance) / Math.max(1, radius);
  if (d >= 1) return 0;
  return Math.cos(d * Math.PI * 0.5) ** 2;
}
export function lookupRulerVelocityDecay(speed: number): number {
  return Math.exp(-Math.abs(speed) * 0.002);
}
export function lookupCursorLerpAlpha(dtMs: number): number {
  return 1 - Math.exp(-Math.max(0, dtMs) / 16);
}
export function lookupHsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const hh = ((h % 360) + 360) % 360;
  const c = v * s;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = v - c;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hh < 60) [r, g, b] = [c, x, 0];
  else if (hh < 120) [r, g, b] = [x, c, 0];
  else if (hh < 180) [r, g, b] = [0, c, x];
  else if (hh < 240) [r, g, b] = [0, x, c];
  else if (hh < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}
