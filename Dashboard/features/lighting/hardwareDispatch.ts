import type { Segment } from "@/features/iot/hooks/store/types";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import {
  isCloudflareEnabled,
  updateAnalogPinOnCloudflare,
  updateBatchPinsOnCloudflare,
} from "@/features/iot/services/cloudflareService";
import { getLocalWs } from "@/features/iot/services/localWs/client";
import {
  publishAnalogOutputCommand,
  publishBatchPinCommand,
} from "@/features/iot/services/mqtt/pinPublishers";
import {
  clampAnalogValue,
  clampPwmResolution,
  isAnalogOutputSegment,
  percentToAnalogDuty,
} from "@/features/iot/utils/analogOutput";

export interface LightingFrameEntry {
  segment: Segment;
  state: boolean;
  percent: number;
}

type LocalWsLightingPayload =
  | { command: "batch_state"; actions: Array<{ pin: string; state: boolean }> }
  | { command: "set_state"; pin: number; value: number };

const WS_OPEN_READY_STATE = 1;

function dispatchLocalWsJson(payload: LocalWsLightingPayload): boolean {
  const store = useIoTStore.getState();

  if (!store.isLocalWebSocketConnected) return false;

  const ws = getLocalWs();

  if (!ws || ws.readyState !== WS_OPEN_READY_STATE) return false;

  try {
    ws.send(JSON.stringify(payload));

    return true;
  } catch {
    return false;
  }
}

/**
 * Dispatches real-time lighting updates directly to ESP32 (Local WebSocket or binary MQTT)
 * and synchronizes the Zustand UI store without hammering Cloudflare HTTP endpoints on every frame.
 */
export function dispatchLightingFrame(
  entries: LightingFrameEntry[],
  previousAnalogDuty: Map<string, number>,
  previousDigitalState: Map<string, boolean>,
): void {
  if (entries.length === 0) return;

  const store = useIoTStore.getState();
  const stateUpdates: Record<string, boolean> = {};
  const analogUpdates: Record<string, number> = {};
  const digitalActions: Array<{ pin: string; state: boolean }> = [];
  const analogActions: Array<{ pin: string; value: number }> = [];

  for (const entry of entries) {
    const pin = entry.segment.pin;

    if (!pin) continue;

    if (isAnalogOutputSegment(entry.segment)) {
      const resolution = clampPwmResolution(
        store.pinsPwmResolution[pin] ?? entry.segment.pwmResolution,
      );

      const targetDuty = entry.state
        ? clampAnalogValue(percentToAnalogDuty(entry.percent, resolution), resolution)
        : 0;

      stateUpdates[pin] = targetDuty > 0;
      analogUpdates[pin] = targetDuty;

      if (previousAnalogDuty.get(pin) !== targetDuty) {
        previousAnalogDuty.set(pin, targetDuty);
        analogActions.push({ pin, value: targetDuty });
      }
    } else {
      stateUpdates[pin] = entry.state;

      if (previousDigitalState.get(pin) !== entry.state) {
        previousDigitalState.set(pin, entry.state);
        digitalActions.push({ pin, state: entry.state });
      }
    }
  }

  store.setPinsStateAndAnalogValues(stateUpdates, analogUpdates);

  if (digitalActions.length > 0) {
    const sentViaWs = dispatchLocalWsJson({
      command: "batch_state",
      actions: digitalActions.map((action) => ({ pin: action.pin, state: action.state })),
    });

    if (!sentViaWs) {
      publishBatchPinCommand(digitalActions);
    }
  }

  for (const analogAction of analogActions) {
    const sentViaWs = dispatchLocalWsJson({
      command: "set_state",
      pin: Number(analogAction.pin) | 0,
      value: analogAction.value,
    });

    if (!sentViaWs) {
      publishAnalogOutputCommand(analogAction.pin, analogAction.value);
    }
  }
}

/**
 * Persists final settled lighting pin states once after an effect stops so Cloudflare KV stays accurate.
 */
export async function persistSettledLightingOutputs(segments: Segment[]): Promise<void> {
  if (segments.length === 0 || !isCloudflareEnabled()) return;

  const store = useIoTStore.getState();
  const digitalActions: Array<{ pin: string; state: boolean }> = [];
  const analogPromises: Promise<unknown>[] = [];

  for (const segment of segments) {
    if (!segment.pin) continue;

    if (isAnalogOutputSegment(segment)) {
      const duty = store.pinsAnalogValue[segment.pin] ?? 0;
      analogPromises.push(updateAnalogPinOnCloudflare(segment.pin, duty).catch(() => undefined));
    } else {
      digitalActions.push({ pin: segment.pin, state: Boolean(store.pinsState[segment.pin]) });
    }
  }

  const tasks: Promise<unknown>[] = [...analogPromises];

  if (digitalActions.length > 0) {
    tasks.push(updateBatchPinsOnCloudflare(digitalActions).catch(() => undefined));
  }

  if (tasks.length > 0) {
    await Promise.all(tasks);
  }
}

