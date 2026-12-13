import {
  sampleWireParticleTrackInto,
  WIRE_PARTICLE_PHASE_OFFSETS,
  type WireParticleSample,
  type WireParticleTrack,
} from "./wireParticleGeometry";

export interface WireParticleCanvasMetrics {
  left: number;
  top: number;
  width: number;
  height: number;
  dpr: number;
}

export const WIRE_PARTICLE_MAX_DPR = 2;

export interface WireParticleBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Recompute one track's bounds only when its Bezier geometry changes. */
export function updateWireParticleTrackBounds(
  track: WireParticleTrack,
  bounds: WireParticleBounds,
): void {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (let index = 0; index < track.points.length; index += 2) {
    const x = track.points[index];
    const y = track.points[index + 1];

    if (x < minX) minX = x;

    if (y < minY) minY = y;

    if (x > maxX) maxX = x;

    if (y > maxY) maxY = y;
  }

  bounds.minX = minX;
  bounds.minY = minY;
  bounds.maxX = maxX;
  bounds.maxY = maxY;
}

/** Build canvas bounds from cached per-track extents without rescanning every sample. */
export function getWireParticleCanvasMetricsFromBounds(
  boundsList: readonly WireParticleBounds[],
  devicePixelRatio: number,
): WireParticleCanvasMetrics | null {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const bounds of boundsList) {
    if (bounds.minX < minX) minX = bounds.minX;

    if (bounds.minY < minY) minY = bounds.minY;

    if (bounds.maxX > maxX) maxX = bounds.maxX;

    if (bounds.maxY > maxY) maxY = bounds.maxY;
  }

  if (![minX, minY, maxX, maxY].every(Number.isFinite)) return null;

  const padding = WIRE_PARTICLE_OUTER_RADIUS + 2;
  const left = Math.floor(minX - padding);
  const top = Math.floor(minY - padding);
  const width = Math.max(1, Math.ceil(maxX - minX + padding * 2));
  const height = Math.max(1, Math.ceil(maxY - minY + padding * 2));
  const dpr = Math.min(WIRE_PARTICLE_MAX_DPR, Math.max(1, devicePixelRatio || 1));

  return { left, top, width, height, dpr };
}

/** Calculate the minimal particle canvas bounds from sampled tracks. */
export function getWireParticleCanvasMetrics(
  tracks: readonly WireParticleTrack[],
  devicePixelRatio: number,
): WireParticleCanvasMetrics | null {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const track of tracks) {
    const points = track.points;

    for (let index = 0; index < points.length; index += 2) {
      const x = points[index];
      const y = points[index + 1];

      if (x < minX) minX = x;

      if (y < minY) minY = y;

      if (x > maxX) maxX = x;

      if (y > maxY) maxY = y;
    }
  }

  if (![minX, minY, maxX, maxY].every(Number.isFinite)) return null;
  const padding = WIRE_PARTICLE_OUTER_RADIUS + 2;
  const left = Math.floor(minX - padding);
  const top = Math.floor(minY - padding);
  const width = Math.max(1, Math.ceil(maxX - minX + padding * 2));
  const height = Math.max(1, Math.ceil(maxY - minY + padding * 2));
  const dpr = Math.min(WIRE_PARTICLE_MAX_DPR, Math.max(1, devicePixelRatio || 1));

  return { left, top, width, height, dpr };
}

interface WireParticleDrawContext {
  globalAlpha: number;
  fillStyle: string | CanvasGradient | CanvasPattern;
  setTransform: (a: number, b: number, c: number, d: number, e: number, f: number) => void;
  clearRect: (x: number, y: number, w: number, h: number) => void;
  beginPath: () => void;
  moveTo: (x: number, y: number) => void;
  arc: (x: number, y: number, radius: number, startAngle: number, endAngle: number) => void;
  fill: () => void;
}

export const WIRE_PARTICLE_OUTER_RADIUS = 7;
const WIRE_PARTICLE_INNER_RADIUS = 3;

const sharedSample: WireParticleSample = { x: 0, y: 0, opacity: 0 };
const sampledPositions = new WeakMap<readonly WireParticleTrack[], Float64Array>();

function getSamplePositionBuffer(tracks: readonly WireParticleTrack[]): Float64Array {
  const requiredLength = tracks.length * 2;
  const cached = sampledPositions.get(tracks);

  if (cached && cached.length >= requiredLength) return cached;

  const next = new Float64Array(requiredLength);
  sampledPositions.set(tracks, next);

  return next;
}

function appendParticleArc(
  context: WireParticleDrawContext,
  x: number,
  y: number,
  metrics: WireParticleCanvasMetrics,
  radius: number,
): void {
  context.moveTo(x - metrics.left + radius, y - metrics.top);
  context.arc(x - metrics.left, y - metrics.top, radius, 0, Math.PI * 2);
}

/**
 * Draws one signal phase across all active wire tracks using two batched fills
 * (outer glow + bright core) on either a main-thread Canvas2D context or a
 * worker-owned OffscreenCanvas2D context.
 */
export function drawWireParticlePhase(
  context: WireParticleDrawContext,
  tracks: readonly WireParticleTrack[],
  progress: number,
  metrics: WireParticleCanvasMetrics,
  accentColor: string,
): void {
  const positions = getSamplePositionBuffer(tracks);
  let opacity = 1;

  context.beginPath();

  for (let index = 0; index < tracks.length; index++) {
    const sample = sampleWireParticleTrackInto(tracks[index], progress, sharedSample);
    const offset = index * 2;
    positions[offset] = sample.x;
    positions[offset + 1] = sample.y;
    opacity = sample.opacity;
    appendParticleArc(context, sample.x, sample.y, metrics, WIRE_PARTICLE_OUTER_RADIUS);
  }

  context.globalAlpha = opacity * 0.3;
  context.fillStyle = accentColor;
  context.fill();

  context.beginPath();

  for (let index = 0; index < tracks.length; index++) {
    const offset = index * 2;
    appendParticleArc(
      context,
      positions[offset],
      positions[offset + 1],
      metrics,
      WIRE_PARTICLE_INNER_RADIUS,
    );
  }

  context.globalAlpha = opacity;
  context.fill();
}

/**
 * Renders both signal phases (`WIRE_PARTICLE_PHASE_OFFSETS`) for a given normalized progress
 * inside one cleared frame.
 */
export function renderWireParticleFrame(
  context: WireParticleDrawContext,
  tracks: readonly WireParticleTrack[],
  baseProgress: number,
  metrics: WireParticleCanvasMetrics,
  accentColor: string,
): void {
  context.setTransform(metrics.dpr, 0, 0, metrics.dpr, 0, 0);
  context.clearRect(0, 0, metrics.width, metrics.height);

  for (const phase of WIRE_PARTICLE_PHASE_OFFSETS) {
    drawWireParticlePhase(context, tracks, baseProgress + phase, metrics, accentColor);
  }

  context.globalAlpha = 1;
}
