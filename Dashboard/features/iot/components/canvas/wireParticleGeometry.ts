import { sampleEqualArcCubicBezierInto } from "@/lib/gpuLut";
import type { BezierWireGeometry } from "./canvasGeometry";

export const WIRE_PARTICLE_DURATION_MS = 1300;
export const WIRE_PARTICLE_PHASE_OFFSETS = [0, 0.5] as const;
const WIRE_PARTICLE_SAMPLE_STEPS = 24;

// Geometry snapshots are immutable and weakly keyed so stale nodes can be collected.
const wireParticleTrackCache = new WeakMap<BezierWireGeometry, WireParticleTrack>();

export interface WireParticleTrack {
  readonly points: Float32Array;
}

export interface WireParticleSample {
  x: number;
  y: number;
  opacity: number;
}

/**
 * Pre-samples one active wire into a packed x/y lookup table. Rendering then needs only
 * interpolation between adjacent points, with no Bezier math or DOM allocation per frame.
 */
export function buildWireParticleTrack(geometry: BezierWireGeometry): WireParticleTrack {
  const cached = wireParticleTrackCache.get(geometry);

  if (cached) return cached;

  const points = new Float32Array((WIRE_PARTICLE_SAMPLE_STEPS + 1) * 2);
  sampleEqualArcCubicBezierInto(geometry, WIRE_PARTICLE_SAMPLE_STEPS, points);

  const track = { points };
  wireParticleTrackCache.set(geometry, track);

  return track;
}

const INV_WIRE_FADE_EDGE = 12.5; // 1 / 0.08

/** Writes a sampled position into a reusable object so the animation loop creates no garbage. */
export function sampleWireParticleTrackInto(
  track: WireParticleTrack,
  progress: number,
  output: WireParticleSample,
): WireParticleSample {
  const points = track.points;
  const pointCount = points.length >> 1;

  if (pointCount < 2) {
    output.x = 0;
    output.y = 0;
    output.opacity = 0;

    return output;
  }

  let wrappedProgress = progress >= 0 && progress < 1 ? progress : progress - Math.floor(progress);

  if (wrappedProgress >= 1) wrappedProgress = 0;

  const lastSegment = pointCount - 1;
  const scaled = wrappedProgress * lastSegment;
  let lowerIndex = scaled | 0;

  if (lowerIndex >= lastSegment) lowerIndex = lastSegment - 1;

  const mix = scaled - lowerIndex;
  const lowerOffset = lowerIndex << 1;
  const lowerX = points[lowerOffset];
  const lowerY = points[lowerOffset + 1];

  output.x = lowerX + (points[lowerOffset + 2] - lowerX) * mix;
  output.y = lowerY + (points[lowerOffset + 3] - lowerY) * mix;
  output.opacity =
    wrappedProgress < 0.08
      ? wrappedProgress * INV_WIRE_FADE_EDGE
      : wrappedProgress > 0.92
        ? (1 - wrappedProgress) * INV_WIRE_FADE_EDGE
        : 1;

  return output;
}
