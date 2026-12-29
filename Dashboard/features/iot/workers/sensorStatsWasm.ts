import { createTimeoutSignal } from "@/lib/resilience";
import type { SensorHistoryPoint, SensorStatistics } from "../components/analytics/sensorAnalytics";

const SENSOR_STATS_WASM_FETCH_TIMEOUT_MS = 15_000;
const WASM_PAGE_BYTES = 65_536;
const OUTPUT_SLOTS = 5;
const OUTPUT_BYTES = OUTPUT_SLOTS * Float64Array.BYTES_PER_ELEMENT;

interface SensorStatsExports extends WebAssembly.Exports {
  memory: WebAssembly.Memory;
  summarize(valuesPointer: number, length: number, outputPointer: number): void;
}

interface ScratchState {
  buffer: ArrayBufferLike | null;
  inputPointer: number;
  outputPointer: number;
  inputCapacity: number;
  inputView: Float64Array;
  outputView: Float64Array;
}

/** Narrows a WebAssembly export value to a callable export. */
function isWasmFunction(
  value: WebAssembly.ExportValue,
): value is (...args: number[]) => number | undefined {
  return typeof value === "function";
}

/**
 * Reads the sensor-stats module's contract out of a raw WebAssembly export map.
 *
 * Every required export is checked once here; a module that is missing the memory or the
 * `summarize` entry point is rejected as a whole instead of being called partially.
 */
function readSensorStatsExports(exports: WebAssembly.Exports): SensorStatsExports | null {
  const memory = exports["memory"];
  const summarize = exports["summarize"];

  if (!(memory instanceof WebAssembly.Memory) || !summarize || !isWasmFunction(summarize)) return null;

  return {
    memory,
    summarize: (valuesPointer, length, outputPointer) => {
      summarize(valuesPointer, length, outputPointer);
    },
  };
}

/**
 * Ensures linear memory has room for `requiredLength` input f64 values plus the 5-slot output
 * tail, and refreshes cached typed-array views whenever `memory.buffer` changes reference
 * (for example after `memory.grow()` detaches the previous ArrayBuffer) or capacity grows.
 */
function ensureScratchViews(
  memory: WebAssembly.Memory,
  scratch: ScratchState,
  requiredLength: number,
): void {
  const targetCapacity = Math.max(scratch.inputCapacity, requiredLength);
  const requiredBytes = targetCapacity * Float64Array.BYTES_PER_ELEMENT + OUTPUT_BYTES;
  const currentBytes = memory.buffer.byteLength;

  if (requiredBytes > currentBytes) {
    memory.grow(Math.ceil((requiredBytes - currentBytes) / WASM_PAGE_BYTES));
  }

  const buffer = memory.buffer;
  const outputPointer = buffer.byteLength - OUTPUT_BYTES;
  const inputPointer = outputPointer - targetCapacity * Float64Array.BYTES_PER_ELEMENT;

  if (
    scratch.buffer !== buffer ||
    scratch.inputPointer !== inputPointer ||
    scratch.outputPointer !== outputPointer ||
    scratch.inputCapacity !== targetCapacity
  ) {
    scratch.buffer = buffer;
    scratch.inputPointer = inputPointer;
    scratch.outputPointer = outputPointer;
    scratch.inputCapacity = targetCapacity;
    scratch.inputView = new Float64Array(buffer, inputPointer, targetCapacity);
    scratch.outputView = new Float64Array(buffer, outputPointer, OUTPUT_SLOTS);
  }
}

export type SensorStatsCalculator = (
  points: readonly SensorHistoryPoint[],
) => SensorStatistics | null;

let enginePromise: Promise<SensorStatsExports | null> | null = null;

async function loadEngine(): Promise<SensorStatsExports | null> {
  if (typeof WebAssembly === "undefined") return null;
  const wasmUrl = new URL(self.location.href).searchParams.get("sensorStatsWasm");

  if (!wasmUrl) return null;

  const { signal, cleanup } = createTimeoutSignal(SENSOR_STATS_WASM_FETCH_TIMEOUT_MS);
  let bytes: ArrayBuffer | null = null;

  try {
    const response = await fetch(wasmUrl, { signal });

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
    const { instance } = await WebAssembly.instantiate(bytes);

    return readSensorStatsExports(instance.exports);
  } catch {
    return null;
  }
}

export async function createSensorStatsCalculator(): Promise<SensorStatsCalculator | null> {
  if (!enginePromise) enginePromise = loadEngine();
  const engine = await enginePromise;

  if (!engine) return null;

  const scratch: ScratchState = {
    buffer: null,
    inputPointer: 0,
    outputPointer: 0,
    inputCapacity: 0,
    inputView: new Float64Array(0),
    outputView: new Float64Array(0),
  };

  return (points) => {
    let validCount = 0;

    for (let i = 0; i < points.length; i++) {
      const point = points[i];

      if (point && Number.isFinite(point.at) && Number.isFinite(point.value)) {
        validCount++;
      }
    }

    if (validCount === 0) return null;

    ensureScratchViews(engine.memory, scratch, validCount);

    let writeIndex = 0;
    const inputView = scratch.inputView;

    for (let i = 0; i < points.length; i++) {
      const point = points[i];

      if (point && Number.isFinite(point.at) && Number.isFinite(point.value)) {
        inputView[writeIndex++] = point.value;
      }
    }

    engine.summarize(scratch.inputPointer, validCount, scratch.outputPointer);

    const outputView = scratch.outputView;

    return {
      count: outputView[0] ?? 0,
      min: outputView[1] ?? 0,
      max: outputView[2] ?? 0,
      average: outputView[3] ?? 0,
      latest: outputView[4] ?? 0,
    };
  };
}
