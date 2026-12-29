/// <reference lib="webworker" />

import { dashboardFrames } from "@/lib/dashboardFrames";
import { createTimeoutSignal } from "@/lib/resilience";
import {
  samplePackedWireParticleGeometryInto,
  WIRE_PARTICLE_DURATION_MS,
  WIRE_PARTICLE_SAMPLE_STEPS,
  type WireParticleTrack,
} from "./wireParticleGeometry";
import type {
  WireParticlesWorkerRequest,
  WireParticlesWorkerResponse,
} from "./wireParticles.protocol";
import {
  getWireParticleCanvasMetricsFromBounds,
  renderWireParticleFrame,
  updateWireParticleTrackBounds,
  type WireParticleBounds,
  type WireParticleCanvasMetrics,
} from "./wireParticlesRenderer";

const CANVAS_WASM_FETCH_TIMEOUT_MS = 15_000;

interface CanvasWasmExports {
  memory: WebAssembly.Memory;
  alloc_f64: (length: number) => number;
  alloc_f32: (length: number) => number;
  dealloc_f64: (pointer: number, length: number) => void;
  dealloc_f32: (pointer: number, length: number) => void;
  sample_bezier_tracks: (
    inputPointer: number,
    trackCount: number,
    outputSteps: number,
    outputPointer: number,
  ) => number;
}

interface CanvasWasmScratch {
  inputPointer: number;
  inputCapacity: number;
  outputPointer: number;
  outputCapacity: number;
}

const GEOMETRY_COMPONENTS = 8;
const TRACK_POINT_STRIDE = (WIRE_PARTICLE_SAMPLE_STEPS + 1) * 2;

let canvas: OffscreenCanvas | null = null;
let context: OffscreenCanvasRenderingContext2D | null = null;
let tracks: WireParticleTrack[] = [];
let trackBounds: WireParticleBounds[] = [];
let previousPackedGeometries = new Float64Array(0);
let previousTrackCount = 0;
let changedIndicesScratch = new Uint32Array(0);
let changedGeometryScratch = new Float64Array(0);

let wasmScratch: CanvasWasmScratch = {
  inputPointer: 0,
  inputCapacity: 0,
  outputPointer: 0,
  outputCapacity: 0,
};

let wasmEngine: CanvasWasmExports | null = null;
let metrics: WireParticleCanvasMetrics | null = null;
let accentColor = "#22d3ee";
let running = false;
let frameId: number | null = null;
let timeOrigin = 0;
let pausedAt = 0;
let messageQueue: Promise<void> = Promise.resolve();

function applyCanvasPixelSize(target: OffscreenCanvas, next: WireParticleCanvasMetrics): void {
  const width = Math.max(1, Math.ceil(next.width * next.dpr));
  const height = Math.max(1, Math.ceil(next.height * next.dpr));

  if (target.width !== width) target.width = width;

  if (target.height !== height) target.height = height;
}

function stopLoop(): void {
  if (frameId !== null) {
    dashboardFrames.cancel(frameId);
    frameId = null;
  }
}

function renderFrame(timestamp: number): void {
  if (!running || !context || !metrics || tracks.length === 0) return;

  renderWireParticleFrame(
    context,
    tracks,
    (timestamp - timeOrigin) / WIRE_PARTICLE_DURATION_MS,
    metrics,
    accentColor,
  );
  frameId = dashboardFrames.request(renderFrame);
}

function setRunningState(nextRunning: boolean): void {
  if (nextRunning === running) return;
  running = nextRunning;

  if (!running) {
    pausedAt = performance.now();
    stopLoop();

    return;
  }

  timeOrigin += performance.now() - pausedAt;
  frameId = dashboardFrames.request(renderFrame);
}

/** Narrow a WebAssembly export value to a callable export. */
function isWasmFunction(
  value: WebAssembly.ExportValue | undefined,
): value is (...args: number[]) => number {
  return typeof value === "function";
}

function readCanvasWasmExports(exports: WebAssembly.Exports): CanvasWasmExports | null {
  const memory = exports["memory"];
  const allocF64 = exports["alloc_f64"];
  const allocF32 = exports["alloc_f32"];
  const deallocF64 = exports["dealloc_f64"];
  const deallocF32 = exports["dealloc_f32"];
  const sampleBezierTracks = exports["sample_bezier_tracks"];

  if (!(memory instanceof WebAssembly.Memory)) return null;

  if (
    !isWasmFunction(allocF64) ||
    !isWasmFunction(allocF32) ||
    !isWasmFunction(deallocF64) ||
    !isWasmFunction(deallocF32) ||
    !isWasmFunction(sampleBezierTracks)
  ) {
    return null;
  }

  return {
    memory,
    alloc_f64: allocF64,
    alloc_f32: allocF32,
    dealloc_f64: deallocF64,
    dealloc_f32: deallocF32,
    sample_bezier_tracks: sampleBezierTracks,
  };
}

async function loadCanvasWasm(url: string): Promise<CanvasWasmExports | null> {
  const { signal, cleanup } = createTimeoutSignal(CANVAS_WASM_FETCH_TIMEOUT_MS);
  let bytes: ArrayBuffer | null = null;

  try {
    const response = await fetch(url, { signal });

    if (response.ok) {
      bytes = await response.arrayBuffer();
    }
  } catch {
    return null;
  } finally {
    cleanup();
  }

  if (!bytes) return null;

  try {
    const result = await WebAssembly.instantiate(bytes, {});

    return readCanvasWasmExports(result.instance.exports);
  } catch {
    return null;
  }
}

function ensureChangedScratch(trackCount: number): void {
  if (changedIndicesScratch.length < trackCount) {
    changedIndicesScratch = new Uint32Array(trackCount);
  }

  const requiredGeometryLength = trackCount * GEOMETRY_COMPONENTS;

  if (changedGeometryScratch.length < requiredGeometryLength) {
    changedGeometryScratch = new Float64Array(requiredGeometryLength);
  }
}

function ensureWasmScratch(
  engine: CanvasWasmExports,
  inputLength: number,
  outputLength: number,
): void {
  if (wasmScratch.inputCapacity < inputLength) {
    if (wasmScratch.inputPointer !== 0) {
      engine.dealloc_f64(wasmScratch.inputPointer, wasmScratch.inputCapacity);
    }

    wasmScratch.inputPointer = engine.alloc_f64(inputLength);
    wasmScratch.inputCapacity = inputLength;

    if (wasmScratch.inputPointer === 0) {
      throw new Error("Rust Canvas engine could not allocate its input buffer.");
    }
  }

  if (wasmScratch.outputCapacity < outputLength) {
    if (wasmScratch.outputPointer !== 0) {
      engine.dealloc_f32(wasmScratch.outputPointer, wasmScratch.outputCapacity);
    }

    wasmScratch.outputPointer = engine.alloc_f32(outputLength);
    wasmScratch.outputCapacity = outputLength;

    if (wasmScratch.outputPointer === 0) {
      throw new Error("Rust Canvas engine could not allocate its output buffer.");
    }
  }
}

function releaseWasmScratch(engine: CanvasWasmExports | null): void {
  if (engine) {
    if (wasmScratch.inputPointer !== 0 && wasmScratch.inputCapacity > 0) {
      engine.dealloc_f64(wasmScratch.inputPointer, wasmScratch.inputCapacity);
    }

    if (wasmScratch.outputPointer !== 0 && wasmScratch.outputCapacity > 0) {
      engine.dealloc_f32(wasmScratch.outputPointer, wasmScratch.outputCapacity);
    }
  }

  wasmScratch = {
    inputPointer: 0,
    inputCapacity: 0,
    outputPointer: 0,
    outputCapacity: 0,
  };
}

function ensureTrack(index: number): WireParticleTrack {
  let track = tracks[index];

  if (!track) {
    track = { points: new Float32Array(TRACK_POINT_STRIDE) };
    tracks[index] = track;
  }

  if (!trackBounds[index]) {
    trackBounds[index] = {
      minX: Number.POSITIVE_INFINITY,
      minY: Number.POSITIVE_INFINITY,
      maxX: Number.NEGATIVE_INFINITY,
      maxY: Number.NEGATIVE_INFINITY,
    };
  }

  return track;
}

function sampleChangedTracksWithJavaScript(changedCount: number): void {
  for (let changedIndex = 0; changedIndex < changedCount; changedIndex++) {
    const trackIndex = changedIndicesScratch[changedIndex]!;
    const track = ensureTrack(trackIndex);

    samplePackedWireParticleGeometryInto(
      changedGeometryScratch,
      changedIndex * GEOMETRY_COMPONENTS,
      track.points,
    );
    updateWireParticleTrackBounds(track, trackBounds[trackIndex]!);
  }
}

function sampleChangedTracksWithRust(changedCount: number, engine: CanvasWasmExports): void {
  const inputLength = changedCount * GEOMETRY_COMPONENTS;
  const outputLength = changedCount * TRACK_POINT_STRIDE;
  ensureWasmScratch(engine, inputLength, outputLength);

  const input = new Float64Array(engine.memory.buffer, wasmScratch.inputPointer, inputLength);

  for (let index = 0; index < inputLength; index++) {
    input[index] = changedGeometryScratch[index]!;
  }

  const written = engine.sample_bezier_tracks(
    wasmScratch.inputPointer,
    changedCount,
    WIRE_PARTICLE_SAMPLE_STEPS,
    wasmScratch.outputPointer,
  );

  if (written !== outputLength) {
    throw new Error("Rust Canvas engine returned an invalid sample count.");
  }

  const output = new Float32Array(engine.memory.buffer, wasmScratch.outputPointer, outputLength);

  for (let changedIndex = 0; changedIndex < changedCount; changedIndex++) {
    const trackIndex = changedIndicesScratch[changedIndex]!;
    const track = ensureTrack(trackIndex);
    const outputOffset = changedIndex * TRACK_POINT_STRIDE;

    for (let pointIndex = 0; pointIndex < TRACK_POINT_STRIDE; pointIndex++) {
      track.points[pointIndex] = output[outputOffset + pointIndex]!;
    }

    updateWireParticleTrackBounds(track, trackBounds[trackIndex]!);
  }
}

function rebuildTracks(geometries: Float64Array, dpr: number): WireParticleCanvasMetrics {
  const trackCount = Math.floor(geometries.length / GEOMETRY_COMPONENTS);
  ensureChangedScratch(trackCount);

  let changedCount = 0;

  for (let index = 0; index < trackCount; index++) {
    const offset = index * GEOMETRY_COMPONENTS;
    let unchanged = index < previousTrackCount && index < tracks.length;

    if (unchanged) {
      for (let component = 0; component < GEOMETRY_COMPONENTS; component++) {
        if (previousPackedGeometries[offset + component] !== geometries[offset + component]) {
          unchanged = false;
          break;
        }
      }
    }

    if (unchanged) continue;

    changedIndicesScratch[changedCount] = index;
    const changedOffset = changedCount * GEOMETRY_COMPONENTS;

    for (let component = 0; component < GEOMETRY_COMPONENTS; component++) {
      changedGeometryScratch[changedOffset + component] = geometries[offset + component]!;
    }

    changedCount++;
  }

  if (changedCount > 0) {
    if (wasmEngine) {
      try {
        sampleChangedTracksWithRust(changedCount, wasmEngine);
      } catch {
        const failedEngine = wasmEngine;
        wasmEngine = null;
        releaseWasmScratch(failedEngine);
        sampleChangedTracksWithJavaScript(changedCount);
      }
    } else {
      sampleChangedTracksWithJavaScript(changedCount);
    }
  }

  tracks.length = trackCount;
  trackBounds.length = trackCount;

  if (previousPackedGeometries.length < geometries.length) {
    previousPackedGeometries = new Float64Array(geometries.length);
  }

  previousPackedGeometries.set(geometries);
  previousTrackCount = trackCount;

  const next = getWireParticleCanvasMetricsFromBounds(trackBounds, dpr);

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

      self.postMessage(
        {
          kind: "ready",
          metrics: next,
          engine: wasmEngine ? "rust" : "javascript",
          recycledGeometries: message.geometries,
        } satisfies WireParticlesWorkerResponse,
        [message.geometries.buffer],
      );
      break;
    }

    case "update": {
      accentColor = message.accentColor;
      const next = rebuildTracks(message.geometries, message.metricsDpr);

      self.postMessage(
        {
          kind: "updated",
          metrics: next,
          engine: wasmEngine ? "rust" : "javascript",
          recycledGeometries: message.geometries,
        } satisfies WireParticlesWorkerResponse,
        [message.geometries.buffer],
      );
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

      releaseWasmScratch(wasmEngine);
      tracks = [];
      trackBounds = [];
      previousPackedGeometries = new Float64Array(0);
      previousTrackCount = 0;
      changedIndicesScratch = new Uint32Array(0);
      changedGeometryScratch = new Float64Array(0);
      context = null;
      canvas = null;
      metrics = null;
      wasmEngine = null;
      self.close();
      break;
  }
}

self.onmessage = (event: MessageEvent<WireParticlesWorkerRequest>) => {
  messageQueue = messageQueue
    .then(() => handleMessage(event.data))
    .catch((error) => {
      self.postMessage({
        kind: "error",
        message: error instanceof Error ? error.message : String(error),
      } satisfies WireParticlesWorkerResponse);
    });
};
