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
import type { IotComputeWorkerRequest, IotComputeWorkerResponse } from "./iotCompute.protocol";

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
    };

let sharedWorker: Worker | null = null;
let workerDisabled = false;
let nextRequestId = 1;
const pendingRequests = new Map<number, PendingResolver>();

function resolveAllPendingWithFallback(): void {
  if (pendingRequests.size === 0) return;

  const entries = Array.from(pendingRequests.values());
  pendingRequests.clear();

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];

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
    }
  }
}

function handleWorkerMessage(event: MessageEvent<IotComputeWorkerResponse>): void {
  const data = event.data;
  const pending = pendingRequests.get(data.id);

  if (!pending) return;

  pendingRequests.delete(data.id);

  if (data.kind === "error") {
    switch (pending.kind) {
      case "parse_mqtt_status":
        pending.resolve(pending.fallback());
        break;
      case "parse_mqtt_state":
        pending.resolve(pending.fallback());
        break;
      case "evaluate_macro":
        pending.resolve(pending.fallback());
        break;
    }

    return;
  }

  if (data.kind === "parse_mqtt_status" && pending.kind === "parse_mqtt_status") {
    pending.resolve(data.result);
  } else if (data.kind === "parse_mqtt_state" && pending.kind === "parse_mqtt_state") {
    pending.resolve(data.result);
  } else if (data.kind === "evaluate_macro" && pending.kind === "evaluate_macro") {
    pending.resolve(data.result);
  }
}

function getIotComputeWorker(): Worker | null {
  if (workerDisabled || typeof window === "undefined" || typeof Worker === "undefined") {
    return null;
  }

  if (sharedWorker) {
    return sharedWorker;
  }

  try {
    const worker = new Worker(new URL("./iotCompute.worker.ts", import.meta.url), {
      type: "module",
    });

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
    snapshots.push({
      id: seg.id,
      pin: seg.pin,
      title: seg.title,
      type: seg.type,
      state: seg.state,
      analogValue: seg.analogValue,
      pwmResolution: seg.pwmResolution,
      adcResolution: seg.adcResolution,
      analogInputSource: seg.analogInputSource,
      analogInterpretation: seg.analogInterpretation,
    });
  }

  return snapshots;
}

/**
 * Parses an ESP32 MQTT LWT/Status frame inside the dedicated IoT Web Worker
 * using a transferable payload copy, falling back synchronously if Workers are unavailable.
 */
export function parseMqttStatusInWorker(payload: Uint8Array): Promise<ParsedMqttStatusMessage> {
  const worker = getIotComputeWorker();

  if (!worker) {
    return Promise.resolve(parseMqttStatusMessage(payload));
  }

  const copy = payload.slice();
  const id = nextRequestId++;

  return new Promise<ParsedMqttStatusMessage>((resolve) => {
    pendingRequests.set(id, {
      kind: "parse_mqtt_status",
      resolve,
      fallback: () => parseMqttStatusMessage(payload),
    });

    try {
      const message: IotComputeWorkerRequest = { id, kind: "parse_mqtt_status", payload: copy };
      worker.postMessage(message, [copy.buffer]);
    } catch {
      pendingRequests.delete(id);
      resolve(parseMqttStatusMessage(payload));
    }
  });
}

/**
 * Parses an ESP32 MQTT State/Sync frame inside the dedicated IoT Web Worker
 * using a transferable payload copy while preserving FIFO message order.
 */
export function parseMqttStateInWorker(payload: Uint8Array): Promise<ParsedMqttStateMessage> {
  const worker = getIotComputeWorker();

  if (!worker) {
    return Promise.resolve(parseMqttStateMessage(payload));
  }

  const copy = payload.slice();
  const id = nextRequestId++;

  return new Promise<ParsedMqttStateMessage>((resolve) => {
    pendingRequests.set(id, {
      kind: "parse_mqtt_state",
      resolve,
      fallback: () => parseMqttStateMessage(payload),
    });

    try {
      const message: IotComputeWorkerRequest = { id, kind: "parse_mqtt_state", payload: copy };
      worker.postMessage(message, [copy.buffer]);
    } catch {
      pendingRequests.delete(id);
      resolve(parseMqttStateMessage(payload));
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
          pinsPwmResolution: context.pinsPwmResolution,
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
