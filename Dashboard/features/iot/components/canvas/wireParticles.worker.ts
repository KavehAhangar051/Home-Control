import {
  buildWireParticleTracksFromPackedGeometry,
  WIRE_PARTICLE_DURATION_MS,
  type WireParticleTrack,
} from "./wireParticleGeometry";
import type { WireParticlesWorkerRequest, WireParticlesWorkerResponse } from "./wireParticles.protocol";
import {
  getWireParticleCanvasMetrics,
  renderWireParticleFrame,
  type WireParticleCanvasMetrics,
} from "./wireParticlesRenderer";

let canvas: OffscreenCanvas | null = null;
let context: OffscreenCanvasRenderingContext2D | null = null;
let metrics: WireParticleCanvasMetrics | null = null;
let tracks: WireParticleTrack[] = [];
let accentColor = "#22d3ee";
let running = false;
let frameId = 0;
let timeOrigin = 0;
let pausedAt = 0;

function applyCanvasPixelSize(target: OffscreenCanvas, next: WireParticleCanvasMetrics): void {
  const width = Math.max(1, Math.ceil(next.width * next.dpr));
  const height = Math.max(1, Math.ceil(next.height * next.dpr));
  if (target.width !== width) target.width = width;
  if (target.height !== height) target.height = height;
}

function stopLoop(): void {
  if (frameId !== 0 && globalThis.cancelAnimationFrame) {
    globalThis.cancelAnimationFrame(frameId);
    frameId = 0;
  }
}

function scheduleNextFrame(): void {
  if (running && frameId === 0 && globalThis.requestAnimationFrame) {
    frameId = globalThis.requestAnimationFrame(renderTick);
  }
}

function renderTick(timestamp: number): void {
  frameId = 0;
  if (!running || !context || !metrics || tracks.length === 0) return;
  renderWireParticleFrame(context, tracks, (timestamp - timeOrigin) / WIRE_PARTICLE_DURATION_MS, metrics, accentColor);
  scheduleNextFrame();
}

function setRunningState(nextRunning: boolean): void {
  if (nextRunning === running) return;
  running = nextRunning;
  if (!running) {
    pausedAt = performance.now();
    stopLoop();
    return;
  }
  const resumedAt = performance.now();
  if (pausedAt > 0) timeOrigin += resumedAt - pausedAt;
  else timeOrigin = resumedAt;
  scheduleNextFrame();
}

function rebuildTracks(geometries: Float64Array, dpr: number): WireParticleCanvasMetrics {
  tracks = buildWireParticleTracksFromPackedGeometry(geometries);
  const next = getWireParticleCanvasMetrics(tracks, dpr);
  if (!next) throw new Error("Wire particle geometry did not produce valid canvas bounds.");
  metrics = next;
  if (canvas) applyCanvasPixelSize(canvas, next);
  return next;
}

self.onmessage = (event: MessageEvent<WireParticlesWorkerRequest>) => {
  const message = event.data;
  try {
    switch (message.kind) {
      case "init": {
        stopLoop();
        canvas = message.canvas;
        context = canvas.getContext("2d", { alpha: true });
        if (!context) {
          self.postMessage({ kind: "error", message: "OffscreenCanvas 2D context unavailable." } satisfies WireParticlesWorkerResponse);
          return;
        }
        accentColor = message.accentColor;
        const next = rebuildTracks(message.geometries, message.metricsDpr);
        timeOrigin = performance.now();
        pausedAt = message.running ? 0 : timeOrigin;
        running = false;
        setRunningState(message.running);
        self.postMessage({ kind: "ready", metrics: next } satisfies WireParticlesWorkerResponse);
        break;
      }
      case "update": {
        accentColor = message.accentColor;
        const next = rebuildTracks(message.geometries, message.metricsDpr);
        self.postMessage({ kind: "updated", metrics: next } satisfies WireParticlesWorkerResponse);
        break;
      }
      case "visibility":
        if (message.accentColor) accentColor = message.accentColor;
        setRunningState(message.running);
        break;
      case "dispose":
        running = false;
        stopLoop();
        if (context && canvas) context.clearRect(0, 0, canvas.width, canvas.height);
        tracks = [];
        context = null;
        canvas = null;
        metrics = null;
        self.close();
        break;
    }
  } catch (error) {
    self.postMessage({
      kind: "error",
      message: error instanceof Error ? error.message : String(error),
    } satisfies WireParticlesWorkerResponse);
  }
};
