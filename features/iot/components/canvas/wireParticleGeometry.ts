import { sampleEqualArcCubicBezier } from "@/lib/gpuLut";
import type { BezierWireGeometry } from "./canvasGeometry";

export const WIRE_PARTICLE_DURATION_MS = 1300;
export const WIRE_PARTICLE_PHASE_OFFSETS = [0, 0.5] as const;
export const WIRE_PARTICLE_SAMPLE_STEPS = 24;

export interface WireParticleTrack {
  readonly points: Float32Array;
}

/**
 * Pre-samples one active wire into a packed x/y lookup table. Rendering then needs only
 * interpolation between adjacent points, with no Bezier math or DOM allocation per frame.
 */
export function buildWireParticleTrack(geometry: BezierWireGeometry): WireParticleTrack {
  const samples = sampleEqualArcCubicBezier(geometry, WIRE_PARTICLE_SAMPLE_STEPS);
  const points = new Float32Array(samples.length * 2);

  for (let index = 0; index < samples.length; index += 1) {
    const sample = samples[index];
    const offset = index * 2;

    points[offset] = sample?.x ?? 0;
    points[offset + 1] = sample?.y ?? 0;
  }

  return { points };
}

export function sampleWireParticleTrack(
  track: WireParticleTrack,
  progress: number,
): { x: number; y: number; opacity: number } {
  const pointCount = track.points.length / 2;

  if (pointCount < 2) return { x: 0, y: 0, opacity: 0 };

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
  const opacity =
    wrappedProgress < 0.08
      ? wrappedProgress / 0.08
      : wrappedProgress > 0.92
        ? (1 - wrappedProgress) / 0.08
        : 1;

  return {
    x: lowerX + (upperX - lowerX) * mix,
    y: lowerY + (upperY - lowerY) * mix,
    opacity,
  };
}
