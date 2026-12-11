import {
  buildWireParticleTracksFromPackedGeometry,
  WIRE_PARTICLE_DURATION_MS,
  WIRE_PARTICLE_SAMPLE_STEPS,
  type WireParticleTrack,
} from "./wireParticleGeometry";
import type {
  WireParticlesWorkerRequest,
  WireParticlesWorkerResponse,
} from "./wireParticles.protocol";
import {
  getWireParticleCanvasMetrics,
  renderWireParticleFrame,
  type WireParticleCanvasMetrics,
} from "./wireParticlesRenderer";

interface CanvasWasmExports {
  memory: WebAssembly.Memory;
  alloc_f64: (length: number) => number;
  alloc_f32: (length: number) => number;
  dealloc_f64: (pointer: number, length: number) => void;
  dealloc_f32: (pointer: number, length: number) => void;
  sample_bezier_tracks: (input: number, count: number, steps: number, output: number) => number;
}

let canvas: OffscreenCanvas | null = null;
let context: OffscreenCanvasRenderingContext2D | null = null;
let metrics: WireParticleCanvasMetrics | null = null;
let tracks: WireParticleTrack[] = [];
let accentColor = "#22d3ee";
let running = false;
let frameId = 0;
let timeOrigin = 0;
let pausedAt = 0;
let wasmEngine: CanvasWasmExports | null = null;
let previousPackedGeometries: Float64Array | null = null;
let messageQueue: Promise<void> = Promise.resolve();

async function loadCanvasWasm(url: string): Promise<CanvasWasmExports | null> {
  try {
    const response = await fetch(url, { cache: "force-cache" });
    if (!response.ok) return null;

    let instance: WebAssembly.Instance;
    try {
      const result = await WebAssembly.instantiateStreaming(response.clone(), {});
      instance = result.instance;
    } catch {
      const result = await WebAssembly.instantiate(await response.arrayBuffer(), {});
      instance = result.instance;
    }

    const exports = instance.exports as unknown as CanvasWasmExports;
    if (
      !(exports.memory instanceof WebAssembly.Memory) ||
      typeof exports.alloc_f64 !== "function" ||
      typeof exports.alloc_f32 !== "function" ||
      typeof exports.dealloc_f64 !== "function" ||
      typeof exports.dealloc_f32 !== "function" ||
      typeof exports.sample_bezier_tracks !== "function"
    ) {
      return null;
    }

    return exports;
  } catch {
    return null;
  }
}

function buildWireParticleTracksWithRust(
  packed: Float64Array,
  engine: CanvasWasmExports,
): WireParticleTrack[] {
  const trackCount = Math.floor(packed.length / 8);
  const outputLength = trackCount * (WIRE_PARTICLE_SAMPLE_STEPS + 1) * 2;
  const inputPointer = engine.alloc_f64(packed.length);
  const outputPointer = engine.alloc_f32(outputLength);

  try {
    new Float64Array(engine.memory.buffer, inputPointer, packed.length).set(packed);
    const written = engine.sample_bezier_tracks(
      inputPointer,
      trackCount,
      WIRE_PARTICLE_SAMPLE_STEPS,
      outputPointer,
    );
    if (written !== outputLength) {
      throw new Error("Rust Canvas engine returned an invalid sample count.");
    }

    const output = new Float32Array(engine.memory.buffer, outputPointer, outputLength).slice();
    const stride = (WIRE_PARTICLE_SAMPLE_STEPS + 1) * 2;
    const result: WireParticleTrack[] = [];
    for (let index = 0; index < trackCount; index++) {
      result.push({ points: output.subarray(index * stride, (index + 1) * stride) });
    }
    return result;
  } finally {
    engine.dealloc_f64(inputPointer, packed.length);
    engine.dealloc_f32(outputPointer, outputLength);
  }
}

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
  renderWireParticleFrame(
    context,
    tracks,
    (timestamp - timeOrigin) / WIRE_PARTICLE_DURATION_MS,
    metrics,
    accentColor,
  );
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
  const trackCount = Math.floor(geometries.length / 8);
  const nextTracks = new Array<WireParticleTrack>(trackCount);
  const changedIndices: number[] = [];

  for (let index = 0; index < trackCount; index++) {
    const offset = index * 8;
    let unchanged = previousPackedGeometries !== null && index < tracks.length;

    if (unchanged && previousPackedGeometries) {
      for (let component = 0; component < 8; component++) {
        if (previousPackedGeometries[offset + component] !== geometries[offset + component]) {
          unchanged = false;
          break;
        }
      }
    }

    if (unchanged) nextTracks[index] = tracks[index];
    else changedIndices.push(index);
  }

  if (changedIndices.length > 0) {
    const changedPacked = new Float64Array(changedIndices.length * 8);
    for (let changedIndex = 0; changedIndex < changedIndices.length; changedIndex++) {
      const sourceOffset = changedIndices[changedIndex] * 8;
      changedPacked.set(geometries.subarray(sourceOffset, sourceOffset + 8), changedIndex * 8);
    }

    let changedTracks: WireParticleTrack[];
    if (wasmEngine) {
      try {
        changedTracks = buildWireParticleTracksWithRust(changedPacked, wasmEngine);
      } catch {
        // Keep the worker alive if this browser's WASM runtime rejects a compute call.
        wasmEngine = null;
        changedTracks = buildWireParticleTracksFromPackedGeometry(changedPacked);
      }
    } else {
      changedTracks = buildWireParticleTracksFromPackedGeometry(changedPacked);
    }

    for (let index = 0; index < changedIndices.length; index++) {
      nextTracks[changedIndices[index]] = changedTracks[index];
    }
  }

  tracks = nextTracks;
  previousPackedGeometries = geometries;
  const next = getWireParticleCanvasMetrics(tracks, dpr);
  if (!next) throw new Error("Wire particle geometry did not produce valid canvas bounds.");
  metrics = next;
  if (canvas) applyCanvasPixelSize(canvas, next);
  return next;
}

async function handleMessage(message: WireParticlesWorkerRequest): Promise<void> {
  switch (message.kind) {
    case "init": {
      stopLoop();
      canvas = message.canvas;
      context = canvas.getContext("2d", { alpha: true });
      if (!context) {
        self.postMessage({
          kind: "error",
          message: "OffscreenCanvas 2D context unavailable.",
        } satisfies WireParticlesWorkerResponse);
        return;
      }
      wasmEngine = await loadCanvasWasm(message.wasmUrl);
      accentColor = message.accentColor;
      const next = rebuildTracks(message.geometries, message.metricsDpr);
      timeOrigin = performance.now();
      pausedAt = message.running ? 0 : timeOrigin;
      running = false;
      setRunningState(message.running);
      self.postMessage({
        kind: "ready",
        metrics: next,
        engine: wasmEngine ? "rust" : "javascript",
      } satisfies WireParticlesWorkerResponse);
      break;
    }
    case "update": {
      accentColor = message.accentColor;
      const next = rebuildTracks(message.geometries, message.metricsDpr);
      self.postMessage({
        kind: "updated",
        metrics: next,
        engine: wasmEngine ? "rust" : "javascript",
      } satisfies WireParticlesWorkerResponse);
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
      wasmEngine = null;
      previousPackedGeometries = null;
      self.close();
      break;
  }
}

self.onmessage = (event: MessageEvent<WireParticlesWorkerRequest>) => {
  messageQueue = messageQueue
    .then(() => handleMessage(event.data))
    .catch((error: unknown) => {
      self.postMessage({
        kind: "error",
        message: error instanceof Error ? error.message : String(error),
      } satisfies WireParticlesWorkerResponse);
    });
};
