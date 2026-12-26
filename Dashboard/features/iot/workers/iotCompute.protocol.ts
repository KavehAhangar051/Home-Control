import type { SensorHistory } from "../components/analytics/sensorAnalytics";
import type {
  SensorAnalyticsComputeInput,
  SensorAnalyticsComputeResult,
} from "../components/analytics/sensorAnalyticsCompute";
import type { SpatialGeneratedTextures } from "../components/spatial/spatialTextureGenerator";
import type { Macro } from "../services/config/types";
import type {
  ParsedMqttStateMessage,
  ParsedMqttStatusMessage,
} from "../services/mqtt/messageParser";
import type { MacroSegmentSnapshot } from "../utils/conditionValidation";
import type { MacroExecutionPlan } from "../utils/macroEngine.types";

export interface MacroWorkerEvaluationInput {
  macro: Macro;
  segments: readonly MacroSegmentSnapshot[];
  pinsState: Readonly<Record<string, boolean>>;
  pinsAnalogValue: Readonly<Record<string, number>>;
  pinsPwmResolution?: Readonly<Record<string, number>>;
  nowMs: number;
}

export interface SensorCsvWorkerInput {
  points: readonly { at: number; value: number }[];
  unit: string;
  sensorId: string;
  sensorName: string;
  gpio: number | string;
}

export type IotComputeWorkerRequest =
  | {
      id: number;
      kind: "parse_mqtt_status";
      payload: Uint8Array;
    }
  | {
      id: number;
      kind: "parse_mqtt_state";
      payload: Uint8Array;
    }
  | {
      id: number;
      kind: "evaluate_macro";
      input: MacroWorkerEvaluationInput;
    }
  | {
      id: number;
      kind: "generate_spatial_textures";
    }
  | {
      id: number;
      kind: "parse_stored_sensor_history";
      serialized: string;
    }
  | {
      id: number;
      kind: "compute_sensor_analytics";
      input: SensorAnalyticsComputeInput;
    }
  | {
      id: number;
      kind: "build_sensor_csv";
      input: SensorCsvWorkerInput;
    };

export type IotComputeWorkerResponse =
  | {
      id: number;
      kind: "parse_mqtt_status";
      result: ParsedMqttStatusMessage;
    }
  | {
      id: number;
      kind: "parse_mqtt_state";
      result: ParsedMqttStateMessage;
    }
  | {
      id: number;
      kind: "evaluate_macro";
      result: MacroExecutionPlan;
    }
  | {
      id: number;
      kind: "generate_spatial_textures";
      result: SpatialGeneratedTextures;
    }
  | {
      id: number;
      kind: "parse_stored_sensor_history";
      result: SensorHistory;
    }
  | {
      id: number;
      kind: "compute_sensor_analytics";
      result: SensorAnalyticsComputeResult;
    }
  | {
      id: number;
      kind: "build_sensor_csv";
      result: string;
    }
  | {
      id: number;
      kind: "error";
      message: string;
    };
