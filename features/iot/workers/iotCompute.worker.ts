import { parseStoredSensorHistory } from "../components/analytics/sensorAnalytics";
import { computeSensorAnalyticsSummary } from "../components/analytics/sensorAnalyticsCompute";
import { createSensorCsv, createSensorCsvRows } from "../components/analytics/sensorCsv";
import { generateSpatialNodeTextures } from "../components/spatial/spatialTextureGenerator";
import {
  type ParsedMqttStateMessage,
  type ParsedMqttStatusMessage,
  parseMqttStateMessage,
  parseMqttStatusMessage,
} from "../services/mqtt/messageParser";
import { evaluateMacroExecution } from "../utils/macroEngine.execution";
import type { IotComputeWorkerRequest, IotComputeWorkerResponse } from "./iotCompute.protocol";
import { createSensorStatsCalculator } from "./sensorStatsWasm";

function toCloneSafeStatusResult(result: ParsedMqttStatusMessage): ParsedMqttStatusMessage {
  if (result.kind !== "error") return result;

  return {
    kind: "error",
    error: result.error instanceof Error ? result.error.message : String(result.error),
  };
}

function toCloneSafeStateResult(result: ParsedMqttStateMessage): ParsedMqttStateMessage {
  if (result.kind !== "error") return result;

  return {
    kind: "error",
    error: result.error instanceof Error ? result.error.message : String(result.error),
  };
}

function handleSyncRequest(
  req: Exclude<
    IotComputeWorkerRequest,
    { kind: "generate_spatial_textures" } | { kind: "compute_sensor_analytics" }
  >,
): IotComputeWorkerResponse {
  switch (req.kind) {
    case "parse_mqtt_status": {
      return {
        id: req.id,
        kind: "parse_mqtt_status",
        result: toCloneSafeStatusResult(parseMqttStatusMessage(req.payload)),
      };
    }

    case "parse_mqtt_state": {
      return {
        id: req.id,
        kind: "parse_mqtt_state",
        result: toCloneSafeStateResult(parseMqttStateMessage(req.payload)),
      };
    }

    case "evaluate_macro": {
      const { input } = req;

      return {
        id: req.id,
        kind: "evaluate_macro",
        result: evaluateMacroExecution(input.macro, {
          segments: input.segments,
          pinsState: input.pinsState,
          pinsAnalogValue: input.pinsAnalogValue,
          ...(input.pinsPwmResolution !== undefined
            ? { pinsPwmResolution: input.pinsPwmResolution }
            : {}),
          now: new Date(input.nowMs),
        }),
      };
    }

    case "parse_stored_sensor_history": {
      return {
        id: req.id,
        kind: "parse_stored_sensor_history",
        result: parseStoredSensorHistory(req.serialized),
      };
    }

    case "build_sensor_csv": {
      const rows = createSensorCsvRows(req.input);

      return {
        id: req.id,
        kind: "build_sensor_csv",
        result: createSensorCsv(rows),
      };
    }
  }
}

async function handleSpatialTexturesRequest(id: number): Promise<void> {
  try {
    const textures = await generateSpatialNodeTextures();

    const response: IotComputeWorkerResponse = {
      id,
      kind: "generate_spatial_textures",
      result: textures,
    };

    const transferables: Transferable[] =
      textures.kind === "bitmaps"
        ? [textures.contactShadow, textures.microRoughness, textures.anodizedBump]
        : [textures.shadowRgba.buffer, textures.roughnessRgba.buffer, textures.bumpRgba.buffer];

    self.postMessage(response, { transfer: transferables });
  } catch (error) {
    const errorResponse: IotComputeWorkerResponse = {
      id,
      kind: "error",
      message: error instanceof Error ? error.message : String(error),
    };

    self.postMessage(errorResponse);
  }
}

async function handleSensorAnalyticsRequest(
  req: Extract<IotComputeWorkerRequest, { kind: "compute_sensor_analytics" }>,
): Promise<void> {
  try {
    const summarize = await createSensorStatsCalculator();
    self.postMessage({
      id: req.id,
      kind: "compute_sensor_analytics",
      result: computeSensorAnalyticsSummary(req.input, summarize ?? undefined),
    } satisfies IotComputeWorkerResponse);
  } catch {
    self.postMessage({
      id: req.id,
      kind: "compute_sensor_analytics",
      result: computeSensorAnalyticsSummary(req.input),
    } satisfies IotComputeWorkerResponse);
  }
}

self.onmessage = (event: MessageEvent<IotComputeWorkerRequest>) => {
  const req = event.data;

  try {
    if (req.kind === "generate_spatial_textures") {
      void handleSpatialTexturesRequest(req.id);

      return;
    }

    if (req.kind === "compute_sensor_analytics") {
      void handleSensorAnalyticsRequest(req);

      return;
    }

    const response = handleSyncRequest(req);
    self.postMessage(response);
  } catch (error) {
    const errorResponse: IotComputeWorkerResponse = {
      id: req.id,
      kind: "error",
      message: error instanceof Error ? error.message : String(error),
    };

    self.postMessage(errorResponse);
  }
};
