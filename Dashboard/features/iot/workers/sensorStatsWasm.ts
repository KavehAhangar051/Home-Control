import type { SensorHistoryPoint, SensorStatistics } from "../components/analytics/sensorAnalytics";

interface SensorStatsExports extends WebAssembly.Exports {
  memory: WebAssembly.Memory;
  summarize(valuesPointer: number, length: number, outputPointer: number): void;
}

export type SensorStatsCalculator = (
  points: readonly SensorHistoryPoint[],
) => SensorStatistics | null;

let enginePromise: Promise<SensorStatsExports | null> | null = null;

async function loadEngine(): Promise<SensorStatsExports | null> {
  if (typeof WebAssembly === "undefined") return null;
  const wasmUrl = new URL(self.location.href).searchParams.get("sensorStatsWasm");
  if (!wasmUrl) return null;

  try {
    const response = await fetch(wasmUrl);
    if (!response.ok) return null;
    const { instance } = await WebAssembly.instantiate(await response.arrayBuffer());
    const exports = instance.exports as Partial<SensorStatsExports>;
    return exports.memory && typeof exports.summarize === "function"
      ? (exports as SensorStatsExports)
      : null;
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
      if (Number.isFinite(point.at) && Number.isFinite(point.value)) validValues.push(point.value);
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
      count: result[0],
      min: result[1],
      max: result[2],
      average: result[3],
      latest: result[4],
    };
  };
}
