import { sampleEqualArcCubicBezierInto } from "@/lib/gpuLut";
import type { BezierWireGeometry } from "./canvasGeometry";

export const WIRE_PARTICLE_DURATION_MS = 1300;
export const WIRE_PARTICLE_PHASE_OFFSETS = [0, 0.5] as const;
export const WIRE_PARTICLE_SAMPLE_STEPS = 24;
const GEOMETRY_COMPONENTS = 8;

const wireParticleTrackCache = new WeakMap<BezierWireGeometry, WireParticleTrack>();

export interface WireParticleTrack {
  readonly points: Float32Array;
}

export interface WireParticleSample {
  x: number;
  y: number;
  opacity: number;
}

/** Pack into a caller-owned typed array without allocating during pointer frames. */
export function packWireParticleGeometriesInto(
  geometries: readonly BezierWireGeometry[],
  packed: Float64Array,
): void {
  const requiredLength = geometries.length * GEOMETRY_COMPONENTS;

  if (packed.length !== requiredLength) {
    throw new RangeError("Wire particle geometry buffer has an unexpected length.");
  }

  for (let index = 0; index < geometries.length; index++) {
    const geometry = geometries[index]!;
    const offset = index * GEOMETRY_COMPONENTS;
    packed[offset] = geometry.startX;
    packed[offset + 1] = geometry.startY;
    packed[offset + 2] = geometry.control1X;
    packed[offset + 3] = geometry.control1Y;
    packed[offset + 4] = geometry.control2X;
    packed[offset + 5] = geometry.control2Y;
    packed[offset + 6] = geometry.endX;
    packed[offset + 7] = geometry.endY;
  }
}

/** Pack numeric Bezier coordinates into one transferable worker message. */
export function packWireParticleGeometries(
  geometries: readonly BezierWireGeometry[],
): Float64Array {
  const packed = new Float64Array(geometries.length * GEOMETRY_COMPONENTS);
  packWireParticleGeometriesInto(geometries, packed);

  return packed;
}

const packedGeometryScratch: BezierWireGeometry = {
  path: "",
  startX: 0,
  startY: 0,
  control1X: 0,
  control1Y: 0,
  control2X: 0,
  control2Y: 0,
  endX: 0,
  endY: 0,
};

/** Sample packed coordinates directly into a reusable track buffer without object churn. */
export function samplePackedWireParticleGeometryInto(
  packed: Float64Array,
  offset: number,
  output: Float32Array,
): void {
  packedGeometryScratch.startX = packed[offset]!;
  packedGeometryScratch.startY = packed[offset + 1]!;
  packedGeometryScratch.control1X = packed[offset + 2]!;
  packedGeometryScratch.control1Y = packed[offset + 3]!;
  packedGeometryScratch.control2X = packed[offset + 4]!;
  packedGeometryScratch.control2Y = packed[offset + 5]!;
  packedGeometryScratch.endX = packed[offset + 6]!;
  packedGeometryScratch.endY = packed[offset + 7]!;
  sampleEqualArcCubicBezierInto(packedGeometryScratch, WIRE_PARTICLE_SAMPLE_STEPS, output);
}

/** Pre-sample a wire so animation frames need only interpolate adjacent points. */
export function buildWireParticleTrack(geometry: BezierWireGeometry): WireParticleTrack {
  const cached = wireParticleTrackCache.get(geometry);

  if (cached) return cached;
  const points = new Float32Array((WIRE_PARTICLE_SAMPLE_STEPS + 1) * 2);
  sampleEqualArcCubicBezierInto(geometry, WIRE_PARTICLE_SAMPLE_STEPS, points);
  const track = { points };
  wireParticleTrackCache.set(geometry, track);

  return track;
}

const INV_WIRE_FADE_EDGE = 12.5;

function wrapWireParticleProgress(progress: number): number {
  let wrappedProgress = progress >= 0 && progress < 1 ? progress : progress - Math.floor(progress);

  if (wrappedProgress >= 1) wrappedProgress = 0;

  return wrappedProgress;
}

function getWireParticleOpacity(wrappedProgress: number): number {
  return wrappedProgress < 0.08
    ? wrappedProgress * INV_WIRE_FADE_EDGE
    : wrappedProgress > 0.92
      ? (1 - wrappedProgress) * INV_WIRE_FADE_EDGE
      : 1;
}

/** Write into a reusable output object so the animation loop creates no garbage. */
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

  const wrappedProgress = wrapWireParticleProgress(progress);
  const lastSegment = pointCount - 1;
  const scaled = wrappedProgress * lastSegment;
  let lowerIndex = scaled | 0;

  if (lowerIndex >= lastSegment) lowerIndex = lastSegment - 1;
  const mix = scaled - lowerIndex;
  const lowerOffset = lowerIndex << 1;
  const lowerX = points[lowerOffset]!;
  const lowerY = points[lowerOffset + 1]!;
  output.x = lowerX + (points[lowerOffset + 2]! - lowerX) * mix;
  output.y = lowerY + (points[lowerOffset + 3]! - lowerY) * mix;
  output.opacity = getWireParticleOpacity(wrappedProgress);

  return output;
}

/**
 * Sample a full phase into reusable interleaved x/y storage. Progress wrapping and
 * the shared fade envelope are evaluated once, rather than once per active track.
 */
export function sampleWireParticleTracksInto(
  tracks: readonly WireParticleTrack[],
  progress: number,
  positions: Float64Array,
): number {
  const requiredLength = tracks.length * 2;

  if (positions.length < requiredLength) {
    throw new RangeError(
      `Wire particle position buffer requires at least ${requiredLength} values.`,
    );
  }

  const wrappedProgress = wrapWireParticleProgress(progress);
  const phaseOpacity = getWireParticleOpacity(wrappedProgress);
  let opacity = 1;

  for (let index = 0; index < tracks.length; index++) {
    const points = tracks[index]!.points;
    const pointCount = points.length >> 1;
    const offset = index * 2;

    if (pointCount < 2) {
      positions[offset] = 0;
      positions[offset + 1] = 0;
      opacity = 0;
      continue;
    }

    const lastSegment = pointCount - 1;
    const scaled = wrappedProgress * lastSegment;
    let lowerIndex = scaled | 0;

    if (lowerIndex >= lastSegment) lowerIndex = lastSegment - 1;
    const mix = scaled - lowerIndex;
    const lowerOffset = lowerIndex << 1;
    const lowerX = points[lowerOffset]!;
    const lowerY = points[lowerOffset + 1]!;
    positions[offset] = lowerX + (points[lowerOffset + 2]! - lowerX) * mix;
    positions[offset + 1] = lowerY + (points[lowerOffset + 3]! - lowerY) * mix;
    opacity = phaseOpacity;
  }

  return opacity;
}
