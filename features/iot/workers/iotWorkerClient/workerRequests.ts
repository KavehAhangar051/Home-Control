/**
 * @file features/iot/workers/iotWorkerClient/workerRequests.ts
 * @description Public async APIs that offload MQTT parsing, macro, analytics and texture work to the worker.
 */

import {
  computeSensorAnalyticsSummary,
  type SensorAnalyticsComputeInput,
  type SensorAnalyticsComputeResult,
} from "../../components/analytics/sensorAnalyticsCompute";
import { parseStoredSensorHistory, type SensorHistory } from "../../components/analytics/sensorAnalytics";
import { createSensorCsv, createSensorCsvRows } from "../../components/analytics/sensorCsv";
import {
  generateSpatialNodeTextures,
  type SpatialGeneratedTextures,
} from "../../components/spatial/spatialTextureGenerator";
import type { Macro } from "../../services/config/types";
import {
  type ParsedMqttStateMessage,
  type ParsedMqttStatusMessage,
  parseMqttStateMessage,
  parseMqttStatusMessage,
} from "../../services/mqtt/messageParser";
import { evaluateMacroExecution } from "../../utils/macroEngine.execution";
import type { MacroEvaluationContext, MacroExecutionPlan } from "../../utils/macroEngine.types";
import type { SensorCsvWorkerInput } from "../iotCompute.protocol";
import { dispatchWorkerRequest } from "./workerDispatcher";
import { clonePayloadSafely, toSegmentSnapshots } from "./workerPayload";

/**
 * Parses an ESP32 MQTT LWT/Status frame inside the dedicated IoT Web Worker
 * using a transferable payload copy, falling back synchronously if Workers are unavailable.
 */
export function parseMqttStatusInWorker(payload: Uint8Array): Promise<ParsedMqttStatusMessage> {
  const safeCopy = clonePayloadSafely(payload);
  if (!safeCopy) {
    return Promise.resolve({ kind: "ignored" });
  }

  return dispatchWorkerRequest({
    kind: "parse_mqtt_status",
    fallback: () => parseMqttStatusMessage(safeCopy),
    createMessage: (id) => {
      const workerPayload = safeCopy.slice();
      return { id, kind: "parse_mqtt_status", payload: workerPayload };
    },
    transfer: (message) =>
      message.kind === "parse_mqtt_status" ? [message.payload.buffer] : [],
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

  return dispatchWorkerRequest({
    kind: "parse_mqtt_state",
    fallback: () => parseMqttStateMessage(safeCopy),
    createMessage: (id) => {
      const workerPayload = safeCopy.slice();
      return { id, kind: "parse_mqtt_state", payload: workerPayload };
    },
    transfer: (message) =>
      message.kind === "parse_mqtt_state" ? [message.payload.buffer] : [],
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
  return dispatchWorkerRequest({
    kind: "evaluate_macro",
    fallback: () => evaluateMacroExecution(macro, context),
    createMessage: (id) => {
      const nowMs = context.now ? context.now.getTime() : Date.now();
      const snapshots = toSegmentSnapshots(context.segments);
      return {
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
    },
  });
}

/**
 * Synthesizes 3D spatial contact-shadow and anodized PBR grain textures off the main thread
 * via OffscreenCanvas (`ImageBitmap` zero-copy transfer) or pixel buffers fallback.
 */
export function generateSpatialTexturesInWorker(): Promise<SpatialGeneratedTextures> {
  return dispatchWorkerRequest({
    kind: "generate_spatial_textures",
    fallback: () => generateSpatialNodeTextures(),
    createMessage: (id) => ({ id, kind: "generate_spatial_textures" }),
  });
}

/**
 * Parses and validates legacy serialized sensor history JSON off the main thread.
 */
export function parseStoredSensorHistoryInWorker(serialized: string): Promise<SensorHistory> {
  const fallback = (): SensorHistory => {
    try {
      return parseStoredSensorHistory(serialized);
    } catch {
      return {};
    }
  };

  if (serialized.length < 2048) {
    return Promise.resolve(fallback());
  }

  return dispatchWorkerRequest({
    kind: "parse_stored_sensor_history",
    fallback,
    createMessage: (id) => ({ id, kind: "parse_stored_sensor_history", serialized }),
  });
}

/**
 * Aggregates sensor range points, 24h metrics, freshness, trend and per-sensor latest values
 * inside the IoT compute worker when history size warrants off-thread execution.
 */
export function computeSensorAnalyticsInWorker(
  input: SensorAnalyticsComputeInput,
): Promise<SensorAnalyticsComputeResult> {
  return dispatchWorkerRequest({
    kind: "compute_sensor_analytics",
    fallback: () => computeSensorAnalyticsSummary(input),
    createMessage: (id) => ({ id, kind: "compute_sensor_analytics", input }),
  });
}

/**
 * Formats and escapes sensor history samples into a downloadable CSV string inside the IoT worker.
 */
export function buildSensorCsvInWorker(input: SensorCsvWorkerInput): Promise<string> {
  return dispatchWorkerRequest({
    kind: "build_sensor_csv",
    fallback: () => createSensorCsv(createSensorCsvRows(input)),
    createMessage: (id) => ({ id, kind: "build_sensor_csv", input }),
  });
}
