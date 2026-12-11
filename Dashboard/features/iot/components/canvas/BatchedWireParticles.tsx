"use client";

import React from "react";
import type { BezierWireGeometry } from "./canvasGeometry";
import {
  buildWireParticleTrack,
  packWireParticleGeometries,
  WIRE_PARTICLE_DURATION_MS,
  WIRE_PARTICLE_PHASE_OFFSETS,
  type WireParticleTrack,
} from "./wireParticleGeometry";
import type { WireParticlesWorkerRequest, WireParticlesWorkerResponse } from "./wireParticles.protocol";
import {
  drawWireParticlePhase,
  getWireParticleCanvasMetrics,
  WIRE_PARTICLE_MAX_DPR,
  type WireParticleCanvasMetrics,
} from "./wireParticlesRenderer";

interface BatchedWireParticlesProps { geometries: readonly BezierWireGeometry[] }

function isDashboardHidden(): boolean {
  const state = document.documentElement.dataset.pageHidden;
  return state === undefined ? document.hidden : state === "true";
}

function readAccentColor(canvas: HTMLCanvasElement): string {
  return getComputedStyle(canvas).getPropertyValue("--accent3").trim() || "#22d3ee";
}

function buildTracks(geometries: readonly BezierWireGeometry[]): WireParticleTrack[] {
  const tracks: WireParticleTrack[] = [];
  for (const geometry of geometries) tracks.push(buildWireParticleTrack(geometry));
  return tracks;
}

function getDevicePixelRatio(): number {
  return Math.min(WIRE_PARTICLE_MAX_DPR, Math.max(1, window.devicePixelRatio || 1));
}

function resolveCanvasWasmUrl(): string {
  const script = document.querySelector<HTMLScriptElement>('script[src*="/_next/"]');
  const scriptPath = script?.getAttribute("src");
  const marker = scriptPath?.indexOf("/_next/") ?? -1;
  const basePath = marker > 0 ? scriptPath?.slice(0, marker) ?? "" : "";
  return new URL(`${basePath}/wasm/canvas_engine.wasm`, window.location.origin).href;
}

function createCanvasElement(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.className = "pointer-events-none absolute top-0 left-0 overflow-visible";
  canvas.style.contain = "strict";
  canvas.style.transformOrigin = "top left";
  return canvas;
}

function applyCanvasCssGeometry(canvas: HTMLCanvasElement, metrics: WireParticleCanvasMetrics): void {
  canvas.style.transform = `translate3d(${metrics.left}px, ${metrics.top}px, 0)`;
  canvas.style.width = `${metrics.width}px`;
  canvas.style.height = `${metrics.height}px`;
}

function configureMainThreadCanvas(canvas: HTMLCanvasElement, metrics: WireParticleCanvasMetrics): void {
  const width = Math.max(1, Math.ceil(metrics.width * metrics.dpr));
  const height = Math.max(1, Math.ceil(metrics.height * metrics.dpr));
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  applyCanvasCssGeometry(canvas, metrics);
}

/** Prepare active wire tracks inside the worker; preserve the Canvas2D fallback. */
export default React.memo(function BatchedWireParticles({ geometries }: BatchedWireParticlesProps) {
  const hostRef = React.useRef<HTMLDivElement | null>(null);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const workerRef = React.useRef<Worker | null>(null);
  const offscreenOwnedRef = React.useRef(false);
  const geometriesRef = React.useRef(geometries);
  const tracksRef = React.useRef<readonly WireParticleTrack[]>([]);
  const metricsRef = React.useRef<WireParticleCanvasMetrics | null>(null);
  const accentColorRef = React.useRef("#22d3ee");

  React.useEffect(() => {
    geometriesRef.current = geometries;
    if (geometries.length === 0) return;
    const canvas = canvasRef.current;

    if (offscreenOwnedRef.current && workerRef.current) {
      const packed = packWireParticleGeometries(geometries);
      const message: WireParticlesWorkerRequest = {
        kind: "update",
        metricsDpr: getDevicePixelRatio(),
        accentColor: accentColorRef.current,
        geometries: packed,
      };
      try {
        workerRef.current.postMessage(message, [packed.buffer]);
      } catch {
        // Worker teardown can race with the final geometry update.
      }
      return;
    }

    if (canvas && !workerRef.current) {
      const nextTracks = buildTracks(geometries);
      tracksRef.current = nextTracks;
      const nextMetrics = getWireParticleCanvasMetrics(nextTracks, getDevicePixelRatio());
      metricsRef.current = nextMetrics;
      if (nextMetrics) configureMainThreadCanvas(canvas, nextMetrics);
    }
  }, [geometries]);

  const hasTracks = geometries.length > 0;

  React.useEffect(() => {
    if (!hasTracks) return;
    const host = hostRef.current;
    if (!host) return;

    let disposed = false;
    let fallbackCleanup: (() => void) | null = null;
    let activeWorker: Worker | null = null;

    const prepareMainThreadTracks = () => {
      const nextTracks = buildTracks(geometriesRef.current);
      tracksRef.current = nextTracks;
      metricsRef.current = getWireParticleCanvasMetrics(nextTracks, getDevicePixelRatio());
    };

    const startMainThreadLoop = (targetCanvas: HTMLCanvasElement) => {
      const context = targetCanvas.getContext("2d", { alpha: true });
      if (!context) return () => {};
      prepareMainThreadTracks();
      const initialMetrics = metricsRef.current;
      if (initialMetrics) configureMainThreadCanvas(targetCanvas, initialMetrics);
      accentColorRef.current = readAccentColor(targetCanvas);

      let frameId = 0;
      let running = !isDashboardHidden();
      let timeOrigin = performance.now();
      let pausedAt = running ? 0 : timeOrigin;

      const render = (timestamp: number) => {
        if (!running || disposed) return;
        const metrics = metricsRef.current;
        const currentTracks = tracksRef.current;
        if (!metrics || currentTracks.length === 0) return;
        context.setTransform(metrics.dpr, 0, 0, metrics.dpr, 0, 0);
        context.clearRect(0, 0, metrics.width, metrics.height);
        const baseProgress = (timestamp - timeOrigin) / WIRE_PARTICLE_DURATION_MS;
        for (const phase of WIRE_PARTICLE_PHASE_OFFSETS) {
          drawWireParticlePhase(context, currentTracks, baseProgress + phase, metrics, accentColorRef.current);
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
        timeOrigin += performance.now() - pausedAt;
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

    const initialCanvas = createCanvasElement();
    host.replaceChildren(initialCanvas);
    canvasRef.current = initialCanvas;
    offscreenOwnedRef.current = false;
    accentColorRef.current = readAccentColor(initialCanvas);

    const startOffscreenWorker = () => {
      if (
        globalThis.Worker === undefined ||
        !("transferControlToOffscreen" in initialCanvas) ||
        !(initialCanvas.transferControlToOffscreen instanceof Function)
      ) return false;

      try {
        const offscreen = initialCanvas.transferControlToOffscreen();
        offscreenOwnedRef.current = true;
        const worker = new Worker(new URL("./wireParticles.worker.ts", import.meta.url), { type: "module" });
        activeWorker = worker;
        workerRef.current = worker;

        const switchToFallback = () => {
          if (disposed || workerRef.current !== worker) return;
          fallbackCleanup?.();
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
            return;
          }
          metricsRef.current = event.data.metrics;
          applyCanvasCssGeometry(initialCanvas, event.data.metrics);
        };
        worker.onerror = switchToFallback;
        worker.onmessageerror = switchToFallback;

        const packed = packWireParticleGeometries(geometriesRef.current);
        const message: WireParticlesWorkerRequest = {
          kind: "init",
          canvas: offscreen,
          wasmUrl: resolveCanvasWasmUrl(),
          metricsDpr: getDevicePixelRatio(),
          accentColor: accentColorRef.current,
          running: !isDashboardHidden(),
          geometries: packed,
        };
        worker.postMessage(message, [offscreen, packed.buffer]);

        const sendVisibility = (nextRunning: boolean) => {
          if (disposed || workerRef.current !== worker) return;
          if (nextRunning) accentColorRef.current = readAccentColor(initialCanvas);
          const visibilityMessage: WireParticlesWorkerRequest = {
            kind: "visibility",
            running: nextRunning,
            accentColor: nextRunning ? accentColorRef.current : undefined,
          };
          try {
            worker.postMessage(visibilityMessage);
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
        if (activeWorker) {
          activeWorker.terminate();
          activeWorker = null;
        }
        workerRef.current = null;
        return false;
      }
    };

    if (!startOffscreenWorker()) {
      const fallbackCanvas = offscreenOwnedRef.current ? createCanvasElement() : initialCanvas;
      if (fallbackCanvas !== initialCanvas) {
        host.replaceChildren(fallbackCanvas);
        canvasRef.current = fallbackCanvas;
      }
      offscreenOwnedRef.current = false;
      fallbackCleanup = startMainThreadLoop(fallbackCanvas);
    }

    return () => {
      disposed = true;
      fallbackCleanup?.();
      fallbackCleanup = null;
      if (activeWorker) {
        try {
          activeWorker.postMessage({ kind: "dispose" } satisfies WireParticlesWorkerRequest);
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
