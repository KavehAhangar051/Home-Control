"use client";

import React from "react";
import { hasInstanceOf } from "@/lib/capabilityProbe";
import { DASHBOARD_EVENTS } from "@/lib/contracts/dashboardEvents";
import { dashboardFrames } from "@/lib/dashboardFrames";
import type { BezierWireGeometry } from "./canvasGeometry";
import { SHEET_INTERACTING_EVENT } from "./sheetViewportAnimator";
import {
  buildWireParticleTrack,
  packWireParticleGeometriesInto,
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
  getWireParticleCanvasMetrics,
  WIRE_PARTICLE_MAX_DPR,
  type WireParticleCanvasMetrics,
} from "./wireParticlesRenderer";

interface BatchedWireParticlesProps {
  geometries: readonly BezierWireGeometry[];
}

/**
 * Reads the sheet-interaction flag a viewport gesture broadcasts.
 *
 * The event is app-owned but arrives through the DOM's untyped `CustomEvent.detail` channel, so
 * the flag is decoded once here: anything other than a boolean detail is not this event.
 */
function readSheetInteractingFlag(event: Event): boolean | null {
  if (!(event instanceof CustomEvent) || !("detail" in event)) return null;

  return isBooleanDetail(event.detail) ? event.detail : null;
}

/** Whether a DOM event's untyped `detail` payload is the boolean flag this event carries. */
function isBooleanDetail(detail: unknown): detail is boolean {
  return typeof detail === "boolean";
}

/**
 * The `ArrayBuffer` behind a geometry view the worker transferred back.
 *
 * `.buffer` is typed `ArrayBufferLike`, which also admits `SharedArrayBuffer`; a transferred
 * geometry buffer is a plain `ArrayBuffer`, and anything else is simply not reusable scratch.
 */
function readTransferredBuffer(view: Float64Array): ArrayBuffer | null {
  return hasInstanceOf(view.buffer, ArrayBuffer) ? view.buffer : null;
}

function isDashboardHidden(): boolean {
  const state = document.documentElement.dataset["pageHidden"];

  return state === undefined ? document.hidden : state === "true";
}

function isSheetInteracting(host: HTMLElement | null): boolean {
  return Boolean(host?.closest("[data-sheet-interacting='true']"));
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
  const basePath = marker > 0 ? (scriptPath?.slice(0, marker) ?? "") : "";

  return new URL(`${basePath}/wasm/canvas_engine.wasm`, window.location.origin).href;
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
  const transform = `translate3d(${metrics.left}px, ${metrics.top}px, 0)`;
  const width = `${metrics.width}px`;
  const height = `${metrics.height}px`;

  if (canvas.style.transform !== transform) canvas.style.transform = transform;

  if (canvas.style.width !== width) canvas.style.width = width;

  if (canvas.style.height !== height) canvas.style.height = height;
}

function configureMainThreadCanvas(
  canvas: HTMLCanvasElement,
  metrics: WireParticleCanvasMetrics,
): void {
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
  const geometryVersionRef = React.useRef(0);
  const sentGeometryVersionRef = React.useRef(0);
  const workerReadyRef = React.useRef(false);
  const workerUpdateInFlightRef = React.useRef(false);
  const geometryTransferBufferRef = React.useRef<ArrayBuffer | null>(null);
  const sendWorkerUpdateRef = React.useRef<() => void>(() => {});
  const tracksRef = React.useRef<readonly WireParticleTrack[]>([]);
  const metricsRef = React.useRef<WireParticleCanvasMetrics | null>(null);
  const accentColorRef = React.useRef("#22d3ee");

  React.useEffect(() => {
    geometriesRef.current = geometries;
    geometryVersionRef.current++;

    if (geometries.length === 0) return;

    const canvas = canvasRef.current;

    if (offscreenOwnedRef.current && workerRef.current && workerReadyRef.current) {
      sendWorkerUpdateRef.current();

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
      let pageVisible = !isDashboardHidden();
      let sheetInteracting = isSheetInteracting(host);
      let running = pageVisible && !sheetInteracting;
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
          drawWireParticlePhase(
            context,
            currentTracks,
            baseProgress + phase,
            metrics,
            accentColorRef.current,
          );
        }

        context.globalAlpha = 1;
        frameId = dashboardFrames.request(render);
      };

      const syncRunning = () => {
        const nextRunning = pageVisible && !sheetInteracting;

        if (nextRunning === running) return;
        running = nextRunning;

        if (!running) {
          pausedAt = performance.now();
          dashboardFrames.cancel(frameId);

          return;
        }

        timeOrigin += performance.now() - pausedAt;
        accentColorRef.current = readAccentColor(targetCanvas);
        frameId = dashboardFrames.request(render);
      };

      const handleVisibility = () => {
        pageVisible = !isDashboardHidden();
        syncRunning();
      };

      const handleDashboardVisibility = (event: Event) => {
        if (event instanceof CustomEvent && (event.detail === true || event.detail === false)) {
          pageVisible = event.detail;
          syncRunning();
        } else {
          handleVisibility();
        }
      };

      const handleSheetInteracting = (event: Event) => {
        const interacting = readSheetInteractingFlag(event);

        if (interacting !== null && event.target instanceof Node && event.target.contains(host)) {
          sheetInteracting = interacting;
          syncRunning();
        }
      };

      document.addEventListener("visibilitychange", handleVisibility);
      document.addEventListener(DASHBOARD_EVENTS.PAGE_VISIBILITY_CHANGE, handleDashboardVisibility);
      document.addEventListener(SHEET_INTERACTING_EVENT, handleSheetInteracting);

      if (running) frameId = dashboardFrames.request(render);

      return () => {
        running = false;
        dashboardFrames.cancel(frameId);
        document.removeEventListener("visibilitychange", handleVisibility);
        document.removeEventListener(
          DASHBOARD_EVENTS.PAGE_VISIBILITY_CHANGE,
          handleDashboardVisibility,
        );
        document.removeEventListener(SHEET_INTERACTING_EVENT, handleSheetInteracting);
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
      )
        return false;

      try {
        const offscreen = initialCanvas.transferControlToOffscreen();
        offscreenOwnedRef.current = true;

        const worker = new Worker(new URL("./wireParticles.worker.ts", import.meta.url), {
          type: "module",
        });

        activeWorker = worker;
        workerRef.current = worker;

        const switchToFallback = () => {
          if (disposed || workerRef.current !== worker) return;
          fallbackCleanup?.();
          workerRef.current = null;
          activeWorker = null;
          workerReadyRef.current = false;
          workerUpdateInFlightRef.current = false;
          geometryTransferBufferRef.current = null;
          sendWorkerUpdateRef.current = () => {};

          offscreenOwnedRef.current = false;
          worker.terminate();
          const replacementCanvas = createCanvasElement();
          host.replaceChildren(replacementCanvas);
          canvasRef.current = replacementCanvas;
          fallbackCleanup = startMainThreadLoop(replacementCanvas);
        };

        const sendWorkerUpdate = () => {
          if (
            disposed ||
            !workerReadyRef.current ||
            workerUpdateInFlightRef.current ||
            workerRef.current !== worker
          ) {
            return;
          }

          const latestGeometries = geometriesRef.current;

          if (latestGeometries.length === 0) return;

          const requiredBytes = latestGeometries.length * 8 * Float64Array.BYTES_PER_ELEMENT;
          let buffer = geometryTransferBufferRef.current;

          if (!buffer || buffer.byteLength < requiredBytes) {
            buffer = new ArrayBuffer(requiredBytes);
          }

          geometryTransferBufferRef.current = null;

          const packed = new Float64Array(buffer, 0, latestGeometries.length * 8);
          packWireParticleGeometriesInto(latestGeometries, packed);

          const message: WireParticlesWorkerRequest = {
            kind: "update",
            metricsDpr: getDevicePixelRatio(),
            accentColor: accentColorRef.current,
            geometries: packed,
          };

          workerUpdateInFlightRef.current = true;
          sentGeometryVersionRef.current = geometryVersionRef.current;

          try {
            worker.postMessage(message, [packed.buffer]);
          } catch {
            workerUpdateInFlightRef.current = false;
            geometryTransferBufferRef.current = buffer;
            switchToFallback();
          }
        };

        sendWorkerUpdateRef.current = sendWorkerUpdate;

        worker.onmessage = (event: MessageEvent<WireParticlesWorkerResponse>) => {
          if (event.data.kind === "error") {
            switchToFallback();

            return;
          }

          geometryTransferBufferRef.current = readTransferredBuffer(event.data.recycledGeometries);
          metricsRef.current = event.data.metrics;
          applyCanvasCssGeometry(initialCanvas, event.data.metrics);
          workerUpdateInFlightRef.current = false;

          if (event.data.kind === "ready") workerReadyRef.current = true;

          if (sentGeometryVersionRef.current !== geometryVersionRef.current) {
            sendWorkerUpdateRef.current();
          }
        };

        worker.onerror = switchToFallback;
        worker.onmessageerror = switchToFallback;

        const initialGeometries = geometriesRef.current;
        const initialVersion = geometryVersionRef.current;
        const packed = new Float64Array(initialGeometries.length * 8);
        packWireParticleGeometriesInto(initialGeometries, packed);
        sentGeometryVersionRef.current = initialVersion;

        let workerPageVisible = !isDashboardHidden();
        let workerSheetInteracting = isSheetInteracting(host);

        const message: WireParticlesWorkerRequest = {
          kind: "init",
          canvas: offscreen,
          wasmUrl: resolveCanvasWasmUrl(),
          metricsDpr: getDevicePixelRatio(),
          accentColor: accentColorRef.current,
          running: workerPageVisible && !workerSheetInteracting,
          geometries: packed,
        };

        worker.postMessage(message, [offscreen, packed.buffer]);

        const sendVisibility = () => {
          if (disposed || workerRef.current !== worker) return;
          const nextRunning = workerPageVisible && !workerSheetInteracting;

          if (nextRunning) accentColorRef.current = readAccentColor(initialCanvas);

          const visibilityMessage: WireParticlesWorkerRequest = {
            kind: "visibility",
            running: nextRunning,
            ...(nextRunning ? { accentColor: accentColorRef.current } : {}),
          };

          try {
            worker.postMessage(visibilityMessage);
          } catch {
            // Ignore closed-worker errors during teardown.
          }
        };

        const handleVisibility = () => {
          workerPageVisible = !isDashboardHidden();
          sendVisibility();
        };

        const handleDashboardVisibility = (event: Event) => {
          if (event instanceof CustomEvent && (event.detail === true || event.detail === false)) {
            workerPageVisible = event.detail;
            sendVisibility();
          } else {
            handleVisibility();
          }
        };

        const handleSheetInteracting = (event: Event) => {
          const interacting = readSheetInteractingFlag(event);

          if (interacting !== null && event.target instanceof Node && event.target.contains(host)) {
            workerSheetInteracting = interacting;
            sendVisibility();
          }
        };

        document.addEventListener("visibilitychange", handleVisibility);
        document.addEventListener(
          DASHBOARD_EVENTS.PAGE_VISIBILITY_CHANGE,
          handleDashboardVisibility,
        );
        document.addEventListener(SHEET_INTERACTING_EVENT, handleSheetInteracting);
        fallbackCleanup = () => {
          document.removeEventListener("visibilitychange", handleVisibility);
          document.removeEventListener(
            DASHBOARD_EVENTS.PAGE_VISIBILITY_CHANGE,
            handleDashboardVisibility,
          );
          document.removeEventListener(SHEET_INTERACTING_EVENT, handleSheetInteracting);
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
      workerReadyRef.current = false;
      workerUpdateInFlightRef.current = false;
      geometryTransferBufferRef.current = null;
      sendWorkerUpdateRef.current = () => {};

      offscreenOwnedRef.current = false;
      canvasRef.current = null;
      host.replaceChildren();
    };
  }, [hasTracks]);

  if (!hasTracks) return null;

  return <div ref={hostRef} aria-hidden="true" className="contents" />;
});
