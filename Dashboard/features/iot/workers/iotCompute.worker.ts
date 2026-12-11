import {
  type ParsedMqttStateMessage,
  type ParsedMqttStatusMessage,
  parseMqttStateMessage,
  parseMqttStatusMessage,
} from "../services/mqtt/messageParser";
import { evaluateMacroExecution } from "../utils/macroEngine.execution";
import type { IotComputeWorkerRequest, IotComputeWorkerResponse } from "./iotCompute.protocol";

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

function handleRequest(req: IotComputeWorkerRequest): IotComputeWorkerResponse {
  try {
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
            pinsPwmResolution: input.pinsPwmResolution,
            now: new Date(input.nowMs),
          }),
        };
      }
    }
  } catch (error) {
    return {
      id: req.id,
      kind: "error",
      message: error instanceof Error ? error.message : String(error),
    };
  }
}

self.onmessage = (event: MessageEvent<IotComputeWorkerRequest>) => {
  const response = handleRequest(event.data);
  self.postMessage(response);
};
