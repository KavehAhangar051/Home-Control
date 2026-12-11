import { WIRE_PARTICLE_DURATION_MS, type WireParticleTrack } from "./wireParticleGeometry";
import type {
  WireParticlesWorkerRequest,
  WireParticlesWorkerResponse,
} from "./wireParticles.protocol";
import { renderWireParticleFrame, type WireParticleCanvasMetrics } from "./wireParticlesRenderer";

let canvas: OffscreenCanvas | null = null;
let context: OffscreenCanvasRenderingContext2D | null = null;
let metrics: WireParticleCanvasMetrics | null = null;
let tracks: WireParticleTrack[] = [];
let accentColor = "#22d3ee";
let running = false;
let frameId = 0;
let timeOrigin = 0;
let pausedAt = 0;

function applyCanvasPixelSize(
  targetCanvas: OffscreenCanvas,
  nextMetrics: WireParticleCanvasMetrics,
): void {
  const pixelWidth = Math.max(1, Math.ceil(nextMetrics.width * nextMetrics.dpr));
  const pixelHeight = Math.max(1, Math.ceil(nextMetrics.height * nextMetrics.dpr));

  if (targetCanvas.width !== pixelWidth) {
    targetCanvas.width = pixelWidth;
  }

  if (targetCanvas.height !== pixelHeight) {
    targetCanvas.height = pixelHeight;
  }
}

function stopLoop(): void {
  if (frameId !== 0 && globalThis.cancelAnimationFrame) {
    globalThis.cancelAnimationFrame(frameId);
    frameId = 0;
  }
}

function scheduleNextFrame(): void {
  if (!running || frameId !== 0 || !globalThis.requestAnimationFrame) return;

  frameId = globalThis.requestAnimationFrame(renderTick);
}

function renderTick(timestamp: number): void {
  frameId = 0;

  if (!running || !context || !metrics || tracks.length === 0) return;

  const baseProgress = (timestamp - timeOrigin) / WIRE_PARTICLE_DURATION_MS;
  renderWireParticleFrame(context, tracks, baseProgress, metrics, accentColor);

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

  if (pausedAt > 0) {
    timeOrigin += resumedAt - pausedAt;
  } else {
    timeOrigin = resumedAt;
  }

  scheduleNextFrame();
}

function wrapTracks(pointBuffers: readonly Float32Array[]): WireParticleTrack[] {
  const wrapped: WireParticleTrack[] = [];

  for (let i = 0; i < pointBuffers.length; i += 1) {
    wrapped.push({ points: pointBuffers[i] });
  }

  return wrapped;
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
          const errorResponse: WireParticlesWorkerResponse = {
            kind: "error",
            message: "OffscreenCanvas 2D context unavailable inside wire particle worker.",
          };

          self.postMessage(errorResponse);

          return;
        }

        metrics = message.metrics;
        accentColor = message.accentColor;
        tracks = wrapTracks(message.tracks);
        applyCanvasPixelSize(canvas, metrics);

        timeOrigin = performance.now();
        pausedAt = message.running ? 0 : timeOrigin;
        running = false;
        setRunningState(message.running);

        const readyResponse: WireParticlesWorkerResponse = { kind: "ready" };
        self.postMessage(readyResponse);
        break;
      }

      case "update": {
        metrics = message.metrics;
        accentColor = message.accentColor;
        tracks = wrapTracks(message.tracks);

        if (canvas) {
          applyCanvasPixelSize(canvas, metrics);
        }

        break;
      }

      case "visibility": {
        if (message.accentColor) {
          accentColor = message.accentColor;
        }

        setRunningState(message.running);
        break;
      }

      case "dispose": {
        running = false;
        stopLoop();

        if (context && canvas) {
          context.clearRect(0, 0, canvas.width, canvas.height);
        }

        tracks = [];
        context = null;
        canvas = null;
        metrics = null;
        self.close();
        break;
      }
    }
  } catch (error) {
    const errorResponse: WireParticlesWorkerResponse = {
      kind: "error",
      message: error instanceof Error ? error.message : String(error),
    };

    self.postMessage(errorResponse);
  }
};
