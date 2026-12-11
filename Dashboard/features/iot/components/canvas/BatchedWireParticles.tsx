"use client";

import React from "react";
import type { BezierWireGeometry } from "./canvasGeometry";
import {
  buildWireParticleTrack,
  WIRE_PARTICLE_DURATION_MS,
  WIRE_PARTICLE_PHASE_OFFSETS,
  type WireParticleTrack,
} from "./wireParticleGeometry";
import type {
  WireParticlesWorkerRequest,
  WireParticlesWorkerResponse,
} from "./wireParticles.protocol";
import {
  drawWireParticlePhase,
  WIRE_PARTICLE_OUTER_RADIUS,
  type WireParticleCanvasMetrics,
} from "./wireParticlesRenderer";

interface BatchedWireParticlesProps {
  geometries: readonly BezierWireGeometry[];
}

const MAX_DPR = 2;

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

function getCanvasMetrics(tracks: readonly WireParticleTrack[]): WireParticleCanvasMetrics | null {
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

  const padding = WIRE_PARTICLE_OUTER_RADIUS + 2;
  const left = Math.floor(minX - padding);
  const top = Math.floor(minY - padding);
  const width = Math.max(1, Math.ceil(maxX - minX + padding * 2));
  const height = Math.max(1, Math.ceil(maxY - minY + padding * 2));
  const dpr = Math.min(MAX_DPR, Math.max(1, window.devicePixelRatio || 1));

  return { left, top, width, height, dpr };
}

function createCanvasElement(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.className = "pointer-events-none absolute top-0 left-0 overflow-visible";
  canvas.style.contain = "strict";
  canvas.style.transformOrigin = "top left";

  return canvas;
}

function applyCanvasCssGeometry(
  canvas: HTMLCanvasElement,
  metrics: WireParticleCanvasMetrics,
): void {
  canvas.style.transform = `translate3d(${metrics.left}px, ${metrics.top}px, 0)`;
  canvas.style.width = `${metrics.width}px`;
  canvas.style.height = `${metrics.height}px`;
}

function configureMainThreadCanvas(
  canvas: HTMLCanvasElement,
  metrics: WireParticleCanvasMetrics,
): void {
  const pixelWidth = Math.max(1, Math.ceil(metrics.width * metrics.dpr));
  const pixelHeight = Math.max(1, Math.ceil(metrics.height * metrics.dpr));

  if (canvas.width !== pixelWidth) canvas.width = pixelWidth;

  if (canvas.height !== pixelHeight) canvas.height = pixelHeight;

  applyCanvasCssGeometry(canvas, metrics);
}

interface ClonedTrackBuffers {
  buffers: Float32Array[];
  transferables: ArrayBuffer[];
}

function cloneTrackBuffers(tracks: readonly WireParticleTrack[]): ClonedTrackBuffers {
  const buffers: Float32Array[] = [];
  const transferables: ArrayBuffer[] = [];

  for (let i = 0; i < tracks.length; i += 1) {
    const copy = tracks[i].points.slice();
    buffers.push(copy);
    transferables.push(copy.buffer);
  }

  return { buffers, transferables };
}

function canAttemptOffscreenWorker(canvas: HTMLCanvasElement): boolean {
  return (
    globalThis.Worker !== undefined &&
    "transferControlToOffscreen" in canvas &&
    canvas.transferControlToOffscreen instanceof Function
  );
}

/**
 * Draws all active wire signals in one canvas offloaded to a Web Worker via OffscreenCanvas
 * when supported, with automatic fallback to a main-thread requestAnimationFrame 2D loop.
 * Particle circles are submitted as four batched fills per frame, independent of wire count.
 */
export default React.memo(function BatchedWireParticles({ geometries }: BatchedWireParticlesProps) {
  const hostRef = React.useRef<HTMLDivElement | null>(null);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const workerRef = React.useRef<Worker | null>(null);
  const offscreenOwnedRef = React.useRef(false);
  const tracks = React.useMemo(() => buildTracks(geometries), [geometries]);
  const tracksRef = React.useRef<readonly WireParticleTrack[]>(tracks);
  const metricsRef = React.useRef<WireParticleCanvasMetrics | null>(null);
  const accentColorRef = React.useRef("#22d3ee");

  // Update only the geometry/tracks consumed by the active renderer (worker or main-thread RAF).
  React.useLayoutEffect(() => {
    tracksRef.current = tracks;

    const canvas = canvasRef.current;

    if (!canvas) return;

    const metrics = getCanvasMetrics(tracks);
    metricsRef.current = metrics;

    if (!metrics) return;

    accentColorRef.current = readAccentColor(canvas);

    if (offscreenOwnedRef.current) {
      applyCanvasCssGeometry(canvas, metrics);

      if (workerRef.current) {
        const { buffers, transferables } = cloneTrackBuffers(tracks);

        const updateMsg: WireParticlesWorkerRequest = {
          kind: "update",
          metrics,
          accentColor: accentColorRef.current,
          tracks: buffers,
        };

        try {
          workerRef.current.postMessage(updateMsg, transferables);
        } catch {
          // Ignore transient closed-worker errors during teardown.
        }
      }

      return;
    }

    configureMainThreadCanvas(canvas, metrics);
  }, [tracks]);

  const hasTracks = tracks.length > 0;

  React.useEffect(() => {
    if (!hasTracks) return;

    const host = hostRef.current;

    if (!host) return;

    let disposed = false;
    let fallbackCleanup: (() => void) | null = null;
    let activeWorker: Worker | null = null;

    const startMainThreadLoop = (targetCanvas: HTMLCanvasElement) => {
      const context = targetCanvas.getContext("2d", { alpha: true });

      if (!context) return () => {};

      const initialMetrics = metricsRef.current ?? getCanvasMetrics(tracksRef.current);
      metricsRef.current = initialMetrics;

      if (initialMetrics) {
        configureMainThreadCanvas(targetCanvas, initialMetrics);
      }

      accentColorRef.current = readAccentColor(targetCanvas);

      let frameId = 0;
      let running = !isDashboardHidden();
      let timeOrigin = performance.now();
      let pausedAt = running ? 0 : timeOrigin;

      const render = (timestamp: number) => {
        if (!running || disposed) return;

        const metrics = metricsRef.current;
        const currentTracks = tracksRef.current;

        if (!metrics || currentTracks.length === 0) {
          return;
        }

        context.setTransform(metrics.dpr, 0, 0, metrics.dpr, 0, 0);
        context.clearRect(0, 0, metrics.width, metrics.height);

        const baseProgress = (timestamp - timeOrigin) / WIRE_PARTICLE_DURATION_MS;

        for (const phase of WIRE_PARTICLE_PHASE_OFFSETS) {
          drawWireParticlePhase(
            context,
            currentTracks,
            baseProgress + phase,
            metrics,
            accentColorRef.current,
          );
        }

        context.globalAlpha = 1;
        frameId = requestAnimationFrame(render);
      };

      const setRunning = (nextRunning: boolean) => {
        if (nextRunning === running) return;

        running = nextRunning;

        if (!running) {
          pausedAt = performance.now();
          cancelAnimationFrame(frameId);

          return;
        }

        const resumedAt = performance.now();
        timeOrigin += resumedAt - pausedAt;
        accentColorRef.current = readAccentColor(targetCanvas);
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
        context.clearRect(0, 0, targetCanvas.width, targetCanvas.height);
      };
    };

    // Mount a fresh canvas per lifecycle so StrictMode double-mounts never call
    // transferControlToOffscreen() twice on the same HTMLCanvasElement.
    const initialCanvas = createCanvasElement();
    host.replaceChildren(initialCanvas);
    canvasRef.current = initialCanvas;
    offscreenOwnedRef.current = false;

    const initialMetrics = getCanvasMetrics(tracksRef.current);
    metricsRef.current = initialMetrics;

    if (initialMetrics) {
      applyCanvasCssGeometry(initialCanvas, initialMetrics);
    }

    accentColorRef.current = readAccentColor(initialCanvas);

    const startOffscreenWorker = () => {
      if (!canAttemptOffscreenWorker(initialCanvas)) {
        return false;
      }

      try {
        const offscreen = initialCanvas.transferControlToOffscreen();

        const worker = new Worker(new URL("./wireParticles.worker.ts", import.meta.url), {
          type: "module",
        });

        offscreenOwnedRef.current = true;
        activeWorker = worker;
        workerRef.current = worker;

        const switchToFallback = () => {
          if (disposed || workerRef.current !== worker) return;

          workerRef.current = null;
          activeWorker = null;
          offscreenOwnedRef.current = false;
          worker.terminate();

          const replacementCanvas = createCanvasElement();
          host.replaceChildren(replacementCanvas);
          canvasRef.current = replacementCanvas;
          fallbackCleanup = startMainThreadLoop(replacementCanvas);
        };

        worker.onmessage = (event: MessageEvent<WireParticlesWorkerResponse>) => {
          if (event.data.kind === "error") {
            switchToFallback();
          }
        };

        worker.onerror = switchToFallback;
        worker.onmessageerror = switchToFallback;

        const { buffers, transferables } = cloneTrackBuffers(tracksRef.current);

        const initMetrics = initialMetrics ?? {
          left: 0,
          top: 0,
          width: 1,
          height: 1,
          dpr: 1,
        };

        const initMsg: WireParticlesWorkerRequest = {
          kind: "init",
          canvas: offscreen,
          metrics: initMetrics,
          accentColor: accentColorRef.current,
          running: !isDashboardHidden(),
          tracks: buffers,
        };

        worker.postMessage(initMsg, [offscreen, ...transferables]);

        const sendVisibility = (nextRunning: boolean) => {
          if (disposed || workerRef.current !== worker) return;

          if (nextRunning) {
            accentColorRef.current = readAccentColor(initialCanvas);
          }

          const msg: WireParticlesWorkerRequest = {
            kind: "visibility",
            running: nextRunning,
            accentColor: nextRunning ? accentColorRef.current : undefined,
          };

          try {
            worker.postMessage(msg);
          } catch {
            // Ignore closed-worker errors during teardown.
          }
        };

        const handleVisibility = () => sendVisibility(!isDashboardHidden());

        const handleDashboardVisibility = (event: Event) => {
          if (event instanceof CustomEvent && (event.detail === true || event.detail === false)) {
            sendVisibility(event.detail);
          } else {
            handleVisibility();
          }
        };

        document.addEventListener("visibilitychange", handleVisibility);
        document.addEventListener("dashboard:pagevisibilitychange", handleDashboardVisibility);

        fallbackCleanup = () => {
          document.removeEventListener("visibilitychange", handleVisibility);
          document.removeEventListener("dashboard:pagevisibilitychange", handleDashboardVisibility);
        };

        return true;
      } catch {
        offscreenOwnedRef.current = false;

        if (activeWorker) {
          activeWorker.terminate();
          activeWorker = null;
        }

        workerRef.current = null;

        return false;
      }
    };

    if (!startOffscreenWorker()) {
      const freshCanvas = offscreenOwnedRef.current ? createCanvasElement() : initialCanvas;

      if (freshCanvas !== initialCanvas) {
        host.replaceChildren(freshCanvas);
        canvasRef.current = freshCanvas;
      }

      offscreenOwnedRef.current = false;
      fallbackCleanup = startMainThreadLoop(freshCanvas);
    }

    return () => {
      disposed = true;
      fallbackCleanup?.();
      fallbackCleanup = null;

      if (activeWorker) {
        try {
          const disposeMsg: WireParticlesWorkerRequest = { kind: "dispose" };
          activeWorker.postMessage(disposeMsg);
        } catch {
          // Ignore teardown postMessage failure.
        }

        activeWorker.terminate();
        activeWorker = null;
      }

      workerRef.current = null;
      offscreenOwnedRef.current = false;
      canvasRef.current = null;
      host.replaceChildren();
    };
  }, [hasTracks]);

  if (!hasTracks) return null;

  return <div ref={hostRef} aria-hidden="true" className="contents" />;
});
