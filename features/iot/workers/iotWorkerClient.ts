import { isJsonNumber, isJsonString } from "@/lib/json";
import {
  parseStoredSensorHistory,
  type SensorHistory,
} from "../components/analytics/sensorAnalytics";
import {
  computeSensorAnalyticsSummary,
  type SensorAnalyticsComputeInput,
  type SensorAnalyticsComputeResult,
} from "../components/analytics/sensorAnalyticsCompute";
import { createSensorCsv, createSensorCsvRows } from "../components/analytics/sensorCsv";
import {
  generateSpatialNodeTextures,
  type SpatialGeneratedTextures,
} from "../components/spatial/spatialTextureGenerator";
import type { Macro } from "../services/config/types";
import {
  type ParsedMqttStateMessage,
  type ParsedMqttStatusMessage,
  parseMqttStateMessage,
  parseMqttStatusMessage,
} from "../services/mqtt/messageParser";
import type { MacroSegmentSnapshot } from "../utils/conditionValidation";
import { evaluateMacroExecution } from "../utils/macroEngine.execution";
import type { MacroEvaluationContext, MacroExecutionPlan } from "../utils/macroEngine.types";
import type {
  IotComputeWorkerRequest,
  IotComputeWorkerResponse,
  SensorCsvWorkerInput,
} from "./iotCompute.protocol";

type PendingResolver =
  | {
      kind: "parse_mqtt_status";
      resolve: (result: ParsedMqttStatusMessage) => void;
      fallback: () => ParsedMqttStatusMessage;
    }
  | {
      kind: "parse_mqtt_state";
      resolve: (result: ParsedMqttStateMessage) => void;
      fallback: () => ParsedMqttStateMessage;
    }
  | {
      kind: "evaluate_macro";
      resolve: (result: MacroExecutionPlan) => void;
      fallback: () => MacroExecutionPlan;
    }
  | {
      kind: "generate_spatial_textures";
      resolve: (result: SpatialGeneratedTextures) => void;
      fallback: () => Promise<SpatialGeneratedTextures>;
    }
  | {
      kind: "parse_stored_sensor_history";
      resolve: (result: SensorHistory) => void;
      fallback: () => SensorHistory;
    }
  | {
      kind: "compute_sensor_analytics";
      resolve: (result: SensorAnalyticsComputeResult) => void;
      fallback: () => SensorAnalyticsComputeResult;
    }
  | {
      kind: "build_sensor_csv";
      resolve: (result: string) => void;
      fallback: () => string;
    };

let sharedWorker: Worker | null = null;
let workerDisabled = false;
let nextRequestId = 1;
const pendingRequests = new Map<number, PendingResolver>();

function resolvePendingFallback(entry: PendingResolver): void {
  switch (entry.kind) {
    case "parse_mqtt_status":
      entry.resolve(entry.fallback());
      break;
    case "parse_mqtt_state":
      entry.resolve(entry.fallback());
      break;
    case "evaluate_macro":
      entry.resolve(entry.fallback());
      break;
    case "generate_spatial_textures":
      void entry.fallback().then(entry.resolve);
      break;
    case "parse_stored_sensor_history":
      entry.resolve(entry.fallback());
      break;
    case "compute_sensor_analytics":
      entry.resolve(entry.fallback());
      break;
    case "build_sensor_csv":
      entry.resolve(entry.fallback());
      break;
  }
}

function resolveAllPendingWithFallback(): void {
  if (pendingRequests.size === 0) return;

  const entries = Array.from(pendingRequests.values());
  pendingRequests.clear();

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (entry) resolvePendingFallback(entry);
  }
}

function isWorkerObject(value: unknown): value is object {
  return value !== null && typeof value === "object";
}

function handleWorkerMessage(event: MessageEvent<unknown>): void {
  const rawData = event.data;
  const isRecord = isWorkerObject(rawData);
  const requestId = isRecord && "id" in rawData ? rawData.id : undefined;
  const isValidRequestId = isJsonNumber(requestId) && Number.isSafeInteger(requestId);

  if (!isRecord || !isValidRequestId || !("kind" in rawData) || !isJsonString(rawData.kind)) {
    console.warn("[IoT worker] Ignored malformed response envelope.");

    if (isValidRequestId) {
      const pending = pendingRequests.get(requestId);

      if (pending) {
        pendingRequests.delete(requestId);
        resolvePendingFallback(pending);
      }
    }

    return;
  }

  if (rawData.kind !== "error" && !("result" in rawData)) {
    console.warn(`[IoT worker] Response ${requestId} omitted its result.`);
    const pending = pendingRequests.get(requestId);

    if (pending) {
      pendingRequests.delete(requestId);
      resolvePendingFallback(pending);
    }

    return;
  }

  // SAFETY: The envelope has a safe id and string kind. Only matching pending kinds consume a result from our worker.
  const data = rawData as IotComputeWorkerResponse;
  const pending = pendingRequests.get(data.id);

  if (!pending) return;

  pendingRequests.delete(data.id);

  if (data.kind === "error") {
    resolvePendingFallback(pending);

    return;
  }

  if (data.kind !== pending.kind) {
    console.warn(`[IoT worker] Response kind mismatch for request ${data.id}.`);
    resolvePendingFallback(pending);

    return;
  }

  switch (data.kind) {
    case "parse_mqtt_status":
      if (pending.kind === data.kind) pending.resolve(data.result);
      break;
    case "parse_mqtt_state":
      if (pending.kind === data.kind) pending.resolve(data.result);
      break;
    case "evaluate_macro":
      if (pending.kind === data.kind) pending.resolve(data.result);
      break;
    case "generate_spatial_textures":
      if (pending.kind === data.kind) pending.resolve(data.result);
      break;
    case "parse_stored_sensor_history":
      if (pending.kind === data.kind) pending.resolve(data.result);
      break;
    case "compute_sensor_analytics":
      if (pending.kind === data.kind) pending.resolve(data.result);
      break;
    case "build_sensor_csv":
      if (pending.kind === data.kind) pending.resolve(data.result);
      break;
  }
}

function getIotComputeWorker(): Worker | null {
  if (workerDisabled || globalThis.window === undefined || globalThis.Worker === undefined) {
    return null;
  }

  if (sharedWorker) {
    return sharedWorker;
  }

  try {
    const workerUrl = new URL("./iotCompute.worker.ts", import.meta.url);

    const basePath = window.location.pathname.startsWith("/Home-Control-Dashboard")
      ? "/Home-Control-Dashboard"
      : "";

    workerUrl.searchParams.set(
      "sensorStatsWasm",
      new URL(`${basePath}/wasm/sensor_stats.wasm`, window.location.origin).href,
    );
    const worker = new Worker(workerUrl, { type: "module" });

    worker.onmessage = handleWorkerMessage;
    worker.onerror = () => {
      workerDisabled = true;
      sharedWorker = null;
      worker.terminate();
      resolveAllPendingWithFallback();
    };

    worker.onmessageerror = () => {
      workerDisabled = true;
      sharedWorker = null;
      worker.terminate();
      resolveAllPendingWithFallback();
    };

    sharedWorker = worker;

    return worker;
  } catch {
    workerDisabled = true;

    return null;
  }
}

function toSegmentSnapshots(segments: readonly MacroSegmentSnapshot[]): MacroSegmentSnapshot[] {
  const snapshots: MacroSegmentSnapshot[] = [];

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (!seg) continue;
    snapshots.push({
      ...(seg.id !== undefined ? { id: seg.id } : {}),
      pin: seg.pin,
      title: seg.title,
      type: seg.type,
      ...(seg.state !== undefined ? { state: seg.state } : {}),
      ...(seg.analogValue !== undefined ? { analogValue: seg.analogValue } : {}),
      ...(seg.pwmResolution !== undefined ? { pwmResolution: seg.pwmResolution } : {}),
      ...(seg.adcResolution !== undefined ? { adcResolution: seg.adcResolution } : {}),
      ...(seg.analogInputSource !== undefined ? { analogInputSource: seg.analogInputSource } : {}),
      ...(seg.analogInterpretation !== undefined
        ? { analogInterpretation: seg.analogInterpretation }
        : {}),
    });
  }

  return snapshots;
}

/**
 * Copies a potentially pooled or detached `mqtt.js` Buffer/Uint8Array into a
 * fresh standalone `Uint8Array` so worker transfer never throws `RangeError`.
 */
function clonePayloadSafely(payload: Uint8Array): Uint8Array | null {
  try {
    if (!payload || typeof payload.byteLength !== "number") return null;
    const len = payload.byteLength;
    if (len < 0) return null;
    if (len === 0) return new Uint8Array(0);

    const bufferLen = payload.buffer?.byteLength ?? 0;
    const offset = payload.byteOffset ?? 0;
    if (offset < 0 || offset + len > bufferLen) return null;

    const copy = new Uint8Array(len);
    copy.set(new Uint8Array(payload.buffer, offset, len));
    return copy;
  } catch {
    return null;
  }
}

/**
 * Parses an ESP32 MQTT LWT/Status frame inside the dedicated IoT Web Worker
 * using a transferable payload copy, falling back synchronously if Workers are unavailable.
 */
export function parseMqttStatusInWorker(payload: Uint8Array): Promise<ParsedMqttStatusMessage> {
  const safeCopy = clonePayloadSafely(payload);
  if (!safeCopy) {
    return Promise.resolve({ kind: "ignored" });
  }

  const worker = getIotComputeWorker();

  if (!worker) {
    return Promise.resolve(parseMqttStatusMessage(safeCopy));
  }

  const workerPayload = safeCopy.slice();
  const id = nextRequestId++;

  return new Promise<ParsedMqttStatusMessage>((resolve) => {
    pendingRequests.set(id, {
      kind: "parse_mqtt_status",
      resolve,
      fallback: () => parseMqttStatusMessage(safeCopy),
    });

    try {
      const message: IotComputeWorkerRequest = {
        id,
        kind: "parse_mqtt_status",
        payload: workerPayload,
      };
      worker.postMessage(message, [workerPayload.buffer]);
    } catch {
      pendingRequests.delete(id);
      resolve(parseMqttStatusMessage(safeCopy));
    }
  });
}

/**
 * Parses an ESP32 MQTT State/Sync frame inside the dedicated IoT Web Worker
 * using a transferable payload copy while preserving FIFO message order.
 */
export function parseMqttStateInWorker(payload: Uint8Array): Promise<ParsedMqttStateMessage> {
  const safeCopy = clonePayloadSafely(payload);
  if (!safeCopy) {
    return Promise.resolve({ kind: "ignored" });
  }

  const worker = getIotComputeWorker();

  if (!worker) {
    return Promise.resolve(parseMqttStateMessage(safeCopy));
  }

  const workerPayload = safeCopy.slice();
  const id = nextRequestId++;

  return new Promise<ParsedMqttStateMessage>((resolve) => {
    pendingRequests.set(id, {
      kind: "parse_mqtt_state",
      resolve,
      fallback: () => parseMqttStateMessage(safeCopy),
    });

    try {
      const message: IotComputeWorkerRequest = {
        id,
        kind: "parse_mqtt_state",
        payload: workerPayload,
      };
      worker.postMessage(message, [workerPayload.buffer]);
    } catch {
      pendingRequests.delete(id);
      resolve(parseMqttStateMessage(safeCopy));
    }
  });
}

/**
 * Evaluates a custom button (macro) execution plan inside the IoT Web Worker
 * with zero-breakage synchronous fallback when Workers are unavailable.
 */
export function evaluateMacroExecutionInWorker(
  macro: Macro,
  context: MacroEvaluationContext,
): Promise<MacroExecutionPlan> {
  const worker = getIotComputeWorker();

  if (!worker) {
    return Promise.resolve(evaluateMacroExecution(macro, context));
  }

  const id = nextRequestId++;
  const nowMs = context.now ? context.now.getTime() : Date.now();
  const snapshots = toSegmentSnapshots(context.segments);

  return new Promise<MacroExecutionPlan>((resolve) => {
    pendingRequests.set(id, {
      kind: "evaluate_macro",
      resolve,
      fallback: () => evaluateMacroExecution(macro, context),
    });

    try {
      const message: IotComputeWorkerRequest = {
        id,
        kind: "evaluate_macro",
        input: {
          macro,
          segments: snapshots,
          pinsState: context.pinsState,
          pinsAnalogValue: context.pinsAnalogValue,
          ...(context.pinsPwmResolution !== undefined
            ? { pinsPwmResolution: context.pinsPwmResolution }
            : {}),
          nowMs,
        },
      };

      worker.postMessage(message);
    } catch {
      pendingRequests.delete(id);
      resolve(evaluateMacroExecution(macro, context));
    }
  });
}

/**
 * Synthesizes 3D spatial contact-shadow and anodized PBR grain textures off the main thread
 * via OffscreenCanvas (`ImageBitmap` zero-copy transfer) or pixel buffers fallback.
 */
export function generateSpatialTexturesInWorker(): Promise<SpatialGeneratedTextures> {
  const worker = getIotComputeWorker();

  if (!worker) {
    return generateSpatialNodeTextures();
  }

  const id = nextRequestId++;

  return new Promise<SpatialGeneratedTextures>((resolve) => {
    pendingRequests.set(id, {
      kind: "generate_spatial_textures",
      resolve,
      fallback: () => generateSpatialNodeTextures(),
    });

    try {
      const message: IotComputeWorkerRequest = {
        id,
        kind: "generate_spatial_textures",
      };

      worker.postMessage(message);
    } catch {
      pendingRequests.delete(id);
      void generateSpatialNodeTextures().then(resolve);
    }
  });
}

/**
 * Parses and validates legacy serialized sensor history JSON off the main thread.
 */
export function parseStoredSensorHistoryInWorker(serialized: string): Promise<SensorHistory> {
  const worker = getIotComputeWorker();

  if (!worker || serialized.length < 2048) {
    try {
      return Promise.resolve(parseStoredSensorHistory(serialized));
    } catch {
      return Promise.resolve({});
    }
  }

  const id = nextRequestId++;

  return new Promise<SensorHistory>((resolve) => {
    pendingRequests.set(id, {
      kind: "parse_stored_sensor_history",
      resolve,
      fallback: () => {
        try {
          return parseStoredSensorHistory(serialized);
        } catch {
          return {};
        }
      },
    });

    try {
      const message: IotComputeWorkerRequest = {
        id,
        kind: "parse_stored_sensor_history",
        serialized,
      };

      worker.postMessage(message);
    } catch {
      pendingRequests.delete(id);

      try {
        resolve(parseStoredSensorHistory(serialized));
      } catch {
        resolve({});
      }
    }
  });
}

/**
 * Aggregates sensor range points, 24h metrics, freshness, trend and per-sensor latest values
 * inside the IoT compute worker when history size warrants off-thread execution.
 */
export function computeSensorAnalyticsInWorker(
  input: SensorAnalyticsComputeInput,
): Promise<SensorAnalyticsComputeResult> {
  const worker = getIotComputeWorker();

  if (!worker) {
    return Promise.resolve(computeSensorAnalyticsSummary(input));
  }

  const id = nextRequestId++;

  return new Promise<SensorAnalyticsComputeResult>((resolve) => {
    pendingRequests.set(id, {
      kind: "compute_sensor_analytics",
      resolve,
      fallback: () => computeSensorAnalyticsSummary(input),
    });

    try {
      const message: IotComputeWorkerRequest = {
        id,
        kind: "compute_sensor_analytics",
        input,
      };

      worker.postMessage(message);
    } catch {
      pendingRequests.delete(id);
      resolve(computeSensorAnalyticsSummary(input));
    }
  });
}

/**
 * Formats and escapes sensor history samples into a downloadable CSV string inside the IoT worker.
 */
export function buildSensorCsvInWorker(input: SensorCsvWorkerInput): Promise<string> {
  const worker = getIotComputeWorker();

  if (!worker) {
    return Promise.resolve(createSensorCsv(createSensorCsvRows(input)));
  }

  const id = nextRequestId++;

  return new Promise<string>((resolve) => {
    pendingRequests.set(id, {
      kind: "build_sensor_csv",
      resolve,
      fallback: () => createSensorCsv(createSensorCsvRows(input)),
    });

    try {
      const message: IotComputeWorkerRequest = {
        id,
        kind: "build_sensor_csv",
        input,
      };

      worker.postMessage(message);
    } catch {
      pendingRequests.delete(id);
      resolve(createSensorCsv(createSensorCsvRows(input)));
    }
  });
}
