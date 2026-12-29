import { createTimeoutSignal } from "@/lib/resilience";
import type { SensorHistoryPoint, SensorStatistics } from "../components/analytics/sensorAnalytics";

const SENSOR_STATS_WASM_FETCH_TIMEOUT_MS = 15_000;

interface SensorStatsExports extends WebAssembly.Exports {
  memory: WebAssembly.Memory;
  summarize(valuesPointer: number, length: number, outputPointer: number): void;
}

/** Narrows a WebAssembly export value to a callable export. */
function isWasmFunction(
  value: WebAssembly.ExportValue,
): value is (...args: number[]) => number | void {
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

  return (points) => {
    const validValues: number[] = [];

    for (let i = 0; i < points.length; i++) {
      const point = points[i];

      if (point && Number.isFinite(point.at) && Number.isFinite(point.value)) {
        validValues.push(point.value);
      }
    }

    if (validValues.length === 0) return null;

    const outputBytes = 5 * Float64Array.BYTES_PER_ELEMENT;
    const requiredBytes = validValues.length * Float64Array.BYTES_PER_ELEMENT + outputBytes;
    const pageBytes = 65_536;
    const currentBytes = engine.memory.buffer.byteLength;

    if (requiredBytes > currentBytes)
      engine.memory.grow(Math.ceil((requiredBytes - currentBytes) / pageBytes));

    const memory = engine.memory.buffer;
    const outputPointer = memory.byteLength - outputBytes;
    const valuesPointer = outputPointer - validValues.length * Float64Array.BYTES_PER_ELEMENT;
    new Float64Array(memory, valuesPointer, validValues.length).set(validValues);
    engine.summarize(valuesPointer, validValues.length, outputPointer);

    const result = new Float64Array(memory, outputPointer, 5);

    return {
      count: result[0]!,
      min: result[1]!,
      max: result[2]!,
      average: result[3]!,
      latest: result[4]!,
    };
  };
}
