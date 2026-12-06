import { sampleEqualArcCubicBezier } from "@/lib/gpuLut";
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

  const samples = sampleEqualArcCubicBezier(geometry, WIRE_PARTICLE_SAMPLE_STEPS);
  const points = new Float32Array(samples.length * 2);

  for (let index = 0; index < samples.length; index += 1) {
    const sample = samples[index];
    const offset = index * 2;

    points[offset] = sample?.x ?? 0;
    points[offset + 1] = sample?.y ?? 0;
  }

  const track = { points };
  wireParticleTrackCache.set(geometry, track);

  return track;
}

/** Writes a sampled position into a reusable object so the animation loop creates no garbage. */
export function sampleWireParticleTrackInto(
  track: WireParticleTrack,
  progress: number,
  output: WireParticleSample,
): WireParticleSample {
  const pointCount = track.points.length / 2;

  if (pointCount < 2) {
    output.x = 0;
    output.y = 0;
    output.opacity = 0;

    return output;
  }

  const wrappedProgress = ((progress % 1) + 1) % 1;
  const scaled = wrappedProgress * (pointCount - 1);
  const lowerIndex = Math.min(pointCount - 2, Math.floor(scaled));
  const mix = scaled - lowerIndex;
  const lowerOffset = lowerIndex * 2;
  const upperOffset = lowerOffset + 2;
  const lowerX = track.points[lowerOffset] ?? 0;
  const lowerY = track.points[lowerOffset + 1] ?? 0;
  const upperX = track.points[upperOffset] ?? lowerX;
  const upperY = track.points[upperOffset + 1] ?? lowerY;

  output.x = lowerX + (upperX - lowerX) * mix;
  output.y = lowerY + (upperY - lowerY) * mix;
  output.opacity =
    wrappedProgress < 0.08
      ? wrappedProgress / 0.08
      : wrappedProgress > 0.92
        ? (1 - wrappedProgress) / 0.08
        : 1;

  return output;
}

