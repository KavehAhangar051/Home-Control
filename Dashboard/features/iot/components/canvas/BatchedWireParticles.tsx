"use client";

import React from "react";
import type { BezierWireGeometry } from "./canvasGeometry";
import {
  buildWireParticleTrack,
  sampleWireParticleTrackInto,
  WIRE_PARTICLE_DURATION_MS,
  WIRE_PARTICLE_PHASE_OFFSETS,
  type WireParticleSample,
  type WireParticleTrack,
} from "./wireParticleGeometry";

interface BatchedWireParticlesProps {
  geometries: readonly BezierWireGeometry[];
}

interface CanvasMetrics {
  left: number;
  top: number;
  width: number;
  height: number;
  dpr: number;
}

const OUTER_RADIUS = 7;
const INNER_RADIUS = 3;
const MAX_DPR = 2;
const sharedSample: WireParticleSample = { x: 0, y: 0, opacity: 0 };

function isDashboardHidden(): boolean {
  const dashboardState = document.documentElement.dataset.pageHidden;

  return dashboardState === undefined ? document.hidden : dashboardState === "true";
}

function readAccentColor(canvas: HTMLCanvasElement): string {
  const accent = getComputedStyle(canvas).getPropertyValue("--accent3").trim();

  return accent || "#22d3ee";
}

function buildTracks(geometries: readonly BezierWireGeometry[]): WireParticleTrack[] {
  return geometries.map(buildWireParticleTrack);
}

function getCanvasMetrics(tracks: readonly WireParticleTrack[]): CanvasMetrics | null {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const track of tracks) {
    for (let index = 0; index < track.points.length; index += 2) {
      const x = track.points[index] ?? 0;
      const y = track.points[index + 1] ?? 0;

      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }

  if (![minX, minY, maxX, maxY].every(Number.isFinite)) return null;

  const padding = OUTER_RADIUS + 2;
  const left = Math.floor(minX - padding);
  const top = Math.floor(minY - padding);
  const width = Math.max(1, Math.ceil(maxX - minX + padding * 2));
  const height = Math.max(1, Math.ceil(maxY - minY + padding * 2));
  const dpr = Math.min(MAX_DPR, Math.max(1, window.devicePixelRatio || 1));

  return { left, top, width, height, dpr };
}

function configureCanvas(canvas: HTMLCanvasElement, metrics: CanvasMetrics): void {
  const pixelWidth = Math.max(1, Math.ceil(metrics.width * metrics.dpr));
  const pixelHeight = Math.max(1, Math.ceil(metrics.height * metrics.dpr));

  if (canvas.width !== pixelWidth) canvas.width = pixelWidth;

  if (canvas.height !== pixelHeight) canvas.height = pixelHeight;

  canvas.style.transform = `translate3d(${metrics.left}px, ${metrics.top}px, 0)`;
  canvas.style.width = `${metrics.width}px`;
  canvas.style.height = `${metrics.height}px`;
}

function appendParticleArc(
  context: CanvasRenderingContext2D,
  sample: WireParticleSample,
  metrics: CanvasMetrics,
  radius: number,
): void {
  context.moveTo(sample.x - metrics.left + radius, sample.y - metrics.top);
  context.arc(sample.x - metrics.left, sample.y - metrics.top, radius, 0, Math.PI * 2);
}

function drawParticlePhase(
  context: CanvasRenderingContext2D,
  tracks: readonly WireParticleTrack[],
  progress: number,
  metrics: CanvasMetrics,
  accentColor: string,
): void {
  let opacity = 1;

  context.beginPath();

  for (const track of tracks) {
    const sample = sampleWireParticleTrackInto(track, progress, sharedSample);
    opacity = sample.opacity;
    appendParticleArc(context, sample, metrics, OUTER_RADIUS);
  }

  context.globalAlpha = opacity * 0.3;
  context.fillStyle = accentColor;
  context.fill();

  context.beginPath();

  for (const track of tracks) {
    const sample = sampleWireParticleTrackInto(track, progress, sharedSample);
    appendParticleArc(context, sample, metrics, INNER_RADIUS);
  }

  context.globalAlpha = opacity;
  context.fill();
}

/**
 * Draws all active wire signals in one canvas and one requestAnimationFrame callback.
 * The two particles, glow, timing, phase and equal-arc motion remain identical to the DOM version.
 * Particle circles are submitted as four batched fills per frame, independent of wire count.
 */
export default React.memo(function BatchedWireParticles({ geometries }: BatchedWireParticlesProps) {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const tracks = React.useMemo(() => buildTracks(geometries), [geometries]);
  const animationOriginRef = React.useRef<number | null>(null);
  const pausedAtRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    const canvas = canvasRef.current;

    if (!canvas || tracks.length === 0) return;

    const context = canvas.getContext("2d", { alpha: true });
    const metrics = getCanvasMetrics(tracks);

    if (!context || !metrics) return;

    configureCanvas(canvas, metrics);

    let frameId = 0;
    let running = !isDashboardHidden();
    const now = performance.now();

    if (animationOriginRef.current === null) animationOriginRef.current = now;

    if (running && pausedAtRef.current !== null) {
      animationOriginRef.current =
        (animationOriginRef.current ?? now) + now - pausedAtRef.current;
      pausedAtRef.current = null;
    } else if (!running && pausedAtRef.current === null) {
      pausedAtRef.current = now;
    }

    let accentColor = readAccentColor(canvas);

    const render = (timestamp: number) => {
      if (!running) return;

      context.setTransform(metrics.dpr, 0, 0, metrics.dpr, 0, 0);
      context.clearRect(0, 0, metrics.width, metrics.height);

      const baseProgress =
        (timestamp - (animationOriginRef.current ?? timestamp)) / WIRE_PARTICLE_DURATION_MS;

      for (const phase of WIRE_PARTICLE_PHASE_OFFSETS) {
        drawParticlePhase(context, tracks, baseProgress + phase, metrics, accentColor);
      }

      context.globalAlpha = 1;
      frameId = requestAnimationFrame(render);
    };

    const setRunning = (nextRunning: boolean) => {
      if (nextRunning === running) return;

      running = nextRunning;

      if (!running) {
        pausedAtRef.current = performance.now();
        cancelAnimationFrame(frameId);

        return;
      }

      const resumedAt = performance.now();

      if (pausedAtRef.current !== null) {
        animationOriginRef.current =
          (animationOriginRef.current ?? resumedAt) + resumedAt - pausedAtRef.current;
        pausedAtRef.current = null;
      }

      accentColor = readAccentColor(canvas);
      frameId = requestAnimationFrame(render);
    };

    const handleVisibility = () => setRunning(!isDashboardHidden());

    const handleDashboardVisibility = (event: Event) => {
      if (event instanceof CustomEvent && (event.detail === true || event.detail === false)) {
        setRunning(event.detail);
      } else {
        handleVisibility();
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    document.addEventListener("dashboard:pagevisibilitychange", handleDashboardVisibility);

    if (running) frameId = requestAnimationFrame(render);

    return () => {
      running = false;
      cancelAnimationFrame(frameId);
      document.removeEventListener("visibilitychange", handleVisibility);
      document.removeEventListener("dashboard:pagevisibilitychange", handleDashboardVisibility);
      context.clearRect(0, 0, canvas.width, canvas.height);
    };
  }, [tracks]);

  if (tracks.length === 0) return null;

  return (
    <div aria-hidden="true" className="contents">
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute top-0 left-0 overflow-visible"
        style={{ contain: "strict", transformOrigin: "top left" }}
      />
    </div>
  );
});
