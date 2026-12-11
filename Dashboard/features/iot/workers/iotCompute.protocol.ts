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
      kind: "error";
      message: string;
    };
