import type { Segment } from "@/features/iot";
import {
  clampAnalogValue,
  clampPwmResolution,
  getLocalWs,
  isAnalogOutputSegment,
  isCloudflareEnabled,
  outputDuty,
  outputState,
  percentToAnalogDuty,
  publishAnalogOutputCommand,
  publishBatchPinCommand,
  updateAnalogPinOnCloudflare,
  updateBatchPinsOnCloudflare,
  useIoTStore,
} from "@/features/iot";
import { getActiveAuthBackend } from "@/lib/authSessionBridge";
import type { CommandOrigin } from "@/lib/iot/safety-boundary/types";

export interface LightingFrameEntry {
  segment: Segment;
  state: boolean;
  percent: number;
}

type LocalWsCommand =
  | { command: "batch_state"; actions: Array<{ pin: number; state: boolean }> }
  | { command: "set_state"; pin: number; value: number };

const WS_OPEN_READY_STATE = 1;

async function persistWithDiagnostics(
  operation: () => Promise<{ success: boolean; message: string }>,
  failureContext: string,
): Promise<void> {
  try {
    const result = await operation();

    if (!result.success) console.warn(failureContext, result.message);
  } catch (error) {
    console.warn(failureContext, error);
  }
}

function dispatchLocalWsJson(payload: LocalWsCommand, origin: CommandOrigin): boolean {
  void origin; // Not encoded on the existing wire protocol.
  const store = useIoTStore.getState();

  if (!store.isLocalWebSocketConnected) return false;

  const ws = getLocalWs();

  if (!ws || ws.readyState !== WS_OPEN_READY_STATE) return false;

  try {
    ws.send(JSON.stringify(payload));

    return true;
  } catch {
    // A failed local send selects the existing MQTT fallback in dispatchLightingFrame.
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
  origin: CommandOrigin,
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

      const wireDuty = outputDuty(entry.segment, targetDuty, resolution);
      if (previousAnalogDuty.get(pin) !== wireDuty) {
        previousAnalogDuty.set(pin, wireDuty);
        analogActions.push({ pin, value: wireDuty });
      }
    } else {
      stateUpdates[pin] = entry.state;

      const wireState = outputState(entry.segment, entry.state);
      if (previousDigitalState.get(pin) !== wireState) {
        previousDigitalState.set(pin, wireState);
        digitalActions.push({ pin, state: wireState });
      }
    }
  }

  store.setPinsStateAndAnalogValues(stateUpdates, analogUpdates);

  if (digitalActions.length > 0) {
    const sentViaWs = dispatchLocalWsJson(
      {
        command: "batch_state",
        actions: digitalActions.map((action) => ({
          pin: Number(action.pin) | 0,
          state: action.state,
        })),
      },
      origin,
    );

    if (!sentViaWs) {
      publishBatchPinCommand(digitalActions, origin);
    }
  }

  for (const analogAction of analogActions) {
    const sentViaWs = dispatchLocalWsJson(
      {
        command: "set_state",
        pin: Number(analogAction.pin) | 0,
        value: analogAction.value,
      },
      origin,
    );

    if (!sentViaWs) {
      publishAnalogOutputCommand(analogAction.pin, analogAction.value, origin);
    }
  }
}

/**
 * Persists final settled lighting pin states once after an effect stops so Cloudflare KV stays accurate.
 */
export async function persistSettledLightingOutputs(segments: Segment[]): Promise<void> {
  if (segments.length === 0 || !isCloudflareEnabled() || getActiveAuthBackend() !== "cloudflare") {
    return;
  }

  const store = useIoTStore.getState();
  const digitalActions: Array<{ pin: string; state: boolean }> = [];
  const analogPromises: Promise<unknown>[] = [];

  for (const segment of segments) {
    if (!segment.pin) continue;

    if (isAnalogOutputSegment(segment)) {
      const duty = store.pinsAnalogValue[segment.pin] ?? 0;
      analogPromises.push(
        persistWithDiagnostics(
          () => updateAnalogPinOnCloudflare(segment.pin, duty),
          `[Lighting] Failed to persist settled analog output for pin ${segment.pin} to Cloudflare.`,
        ),
      );
    } else {
      digitalActions.push({ pin: segment.pin, state: Boolean(store.pinsState[segment.pin]) });
    }
  }

  const tasks: Promise<unknown>[] = [...analogPromises];

  if (digitalActions.length > 0) {
    tasks.push(
      persistWithDiagnostics(
        () => updateBatchPinsOnCloudflare(digitalActions),
        `[Lighting] Failed to persist settled digital outputs to Cloudflare for pins ${digitalActions
          .map(({ pin }) => pin)
          .join(", ")}.`,
      ),
    );
  }

  if (tasks.length > 0) {
    await Promise.all(tasks);
  }
}
