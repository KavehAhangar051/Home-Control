/**
 * Interface Adapters Layer (Clean Architecture)
 * Concrete adapter implementing the IDeviceSyncPort.
 * Translates application requests into concrete external services (MQTT / Cloudflare).
 */

import {
  type AnalogInputSegmentOptions,
  normalizeAnalogInputConfig,
} from "@/features/iot/utils/analogInput";
import { getActiveAuthBackend } from "@/lib/authSessionBridge";
import type { CommandOrigin } from "@/lib/iot/types";
import { outputDuty, outputState } from "../utils/outputPolarity";
import { isBleConnected, sendBleBinaryFrame, sendBleCommand } from "./ble/client";
import {
  isCloudflareEnabled,
  updateAnalogPinOnCloudflare,
  updateBatchPinsOnCloudflare,
  updatePinOnCloudflare,
} from "./cloudflare";
import { getLocalWs } from "./localWs/client";
import {
  publishAnalogOutputCommand as mqttPublishAnalog,
  publishBatchPinCommand as mqttPublishBatch,
  publishPinCommand as mqttPublishPin,
} from "./mqtt/pinPublishers";
import { MAX_BATCH_ACTIONS } from "./mqtt/protocol";
import {
  encodeV2AdcCfg,
  encodeV2AdcRead,
  encodeV2BatchSet,
  encodeV2PinSet,
  encodeV2PwmSet,
} from "./mqtt/wireV2";
import {
  publishReadAnalogInputCommand as mqttReadAnalogInput,
  publishUpdateAnalogInputConfigCommand as mqttUpdateAnalogInputConfig,
} from "./mqtt/segmentPublishers";
import type {
  AckResponse,
  AnalogPinSyncOptions,
  BatchPinSyncOptions,
  IDeviceSyncPort,
  PinAction,
  SinglePinSyncOptions,
} from "./ports";
import { getIoTStoreSnapshot } from "./storeBridge";

interface PartitionedBatchActions {
  mqttActions: PinAction[];
  cfActions: Array<{ pin: string; state: boolean }>;
}

interface AnalogPinHardwarePayload {
  command: "set_state";
  pin: number;
  value: number;
  timer?: number;
}

interface AnalogInputConfigHardwarePayload {
  command: "config_analog_input";
  pin: number;
  sint: number;
  delta: number;
  ath: number;
  atl: number;
  res?: number;
}

export interface HardwareBatchPinAction {
  pin: number;
  state: boolean;
  timer?: number;
}

/** Wire payload for every hardware command this dashboard sends (BLE, WebSocket, MQTT). */
export interface HardwareCommandPayload {
  command: string;
  pin?: number;
  state?: number;
  value?: number;
  timer?: number;
  actions?: HardwareBatchPinAction[];
  sint?: number;
  delta?: number;
  ath?: number;
  atl?: number;
  res?: number;
}

interface LocalWsSocketLike {
  readyState: number;
  send(data: string | ArrayBufferLike | ArrayBufferView): void;
}

interface LiveDeviceSyncDependencies {
  getIsLocalWebSocketConnected?: () => boolean;
  getSegments?: () => Array<{
    pin: string;
    title?: string;
    auto_off?: number;
    mode?: string;
    type?: string;
    invertOutput?: boolean;
    pwmResolution?: number;
  }>;
  getLocalWs?: () => LocalWsSocketLike | null;
  isBleConnected?: () => boolean;
  sendBleCommand?: (payload: HardwareCommandPayload, origin?: CommandOrigin) => Promise<boolean>;
  sendBleBinaryFrame?: (frame: Uint8Array) => Promise<boolean>;
  publishPinCommand?: (
    pinId: string,
    value: boolean,
    origin: CommandOrigin,
    timer?: number,
  ) => boolean;
  publishAnalogOutputCommand?: (
    pinId: string,
    value: number,
    origin: CommandOrigin,
    timer?: number,
  ) => boolean;
  publishBatchPinCommand?: (actions: PinAction[], origin: CommandOrigin) => boolean;
  publishReadAnalogInputCommand?: (pin: number) => boolean;
  publishUpdateAnalogInputConfigCommand?: (
    pin: number,
    config: AnalogInputSegmentOptions,
  ) => boolean;
  isCloudflareEnabled?: () => boolean;
  updatePinOnCloudflare?: (pin: string, value: boolean) => Promise<AckResponse>;
  updateAnalogPinOnCloudflare?: (pin: string, analogValue: number) => Promise<AckResponse>;
  updateBatchPinsOnCloudflare?: (
    actions: Array<{ pin: string; state: boolean }>,
  ) => Promise<AckResponse>;
}

const WS_OPEN_READY_STATE = 1;
const VOICE_MQTT_WAIT_TIMEOUT_MS = 800;

function isWirePin(pin: string): boolean {
  return /^(0|[1-9]\d{0,2})$/.test(pin) && Number(pin) <= 255;
}

function isWireTimer(value: number | undefined): boolean {
  return value === undefined || (Number.isSafeInteger(value) && value >= -1 && value <= 2147483647);
}

/**
 * Deep multi-transport production adapter:
 * Coordinates local WebSocket/MQTT command dispatch and Cloudflare Worker persistence.
 */
export class LiveDeviceSyncAdapter implements IDeviceSyncPort {
  private readonly deps: Required<LiveDeviceSyncDependencies>;
  private readonly canWaitForMqtt: { pin: boolean; analog: boolean; batch: boolean };
  private readonly usesDefaultBleBinary: boolean;

  constructor(dependencies: LiveDeviceSyncDependencies = {}) {
    this.canWaitForMqtt = {
      pin: dependencies.publishPinCommand === undefined,
      analog: dependencies.publishAnalogOutputCommand === undefined,
      batch: dependencies.publishBatchPinCommand === undefined,
    };
    this.usesDefaultBleBinary =
      dependencies.sendBleCommand === undefined || dependencies.sendBleBinaryFrame !== undefined;

    this.deps = {
      getIsLocalWebSocketConnected:
        dependencies.getIsLocalWebSocketConnected ??
        (() => getIoTStoreSnapshot().isLocalWebSocketConnected ?? false),
      getSegments: dependencies.getSegments ?? (() => getIoTStoreSnapshot().segments),
      getLocalWs: dependencies.getLocalWs ?? getLocalWs,
      isBleConnected: dependencies.isBleConnected ?? isBleConnected,
      sendBleCommand:
        dependencies.sendBleCommand ?? ((payload, _origin) => sendBleCommand(payload)),
      sendBleBinaryFrame: dependencies.sendBleBinaryFrame ?? ((frame) => sendBleBinaryFrame(frame)),
      publishPinCommand: dependencies.publishPinCommand ?? mqttPublishPin,
      publishAnalogOutputCommand: dependencies.publishAnalogOutputCommand ?? mqttPublishAnalog,
      publishBatchPinCommand: dependencies.publishBatchPinCommand ?? mqttPublishBatch,
      publishReadAnalogInputCommand:
        dependencies.publishReadAnalogInputCommand ?? mqttReadAnalogInput,
      publishUpdateAnalogInputConfigCommand:
        dependencies.publishUpdateAnalogInputConfigCommand ?? mqttUpdateAnalogInputConfig,
      isCloudflareEnabled:
        dependencies.isCloudflareEnabled ??
        (() => isCloudflareEnabled() && getActiveAuthBackend() === "cloudflare"),
      updatePinOnCloudflare: dependencies.updatePinOnCloudflare ?? updatePinOnCloudflare,
      updateAnalogPinOnCloudflare:
        dependencies.updateAnalogPinOnCloudflare ?? updateAnalogPinOnCloudflare,
      updateBatchPinsOnCloudflare:
        dependencies.updateBatchPinsOnCloudflare ?? updateBatchPinsOnCloudflare,
    };
  }

  private encodePayloadV2(wsPayload: HardwareCommandPayload): Uint8Array | null {
    if (wsPayload.command === "set_state" && wsPayload.pin !== undefined) {
      if (wsPayload.value !== undefined) {
        return encodeV2PwmSet(wsPayload.pin, wsPayload.value, wsPayload.timer);
      }

      if (wsPayload.state !== undefined) {
        return encodeV2PinSet(wsPayload.pin, wsPayload.state === 1, wsPayload.timer);
      }
    }

    if (wsPayload.command === "batch_state" && wsPayload.actions) {
      return encodeV2BatchSet(wsPayload.actions);
    }

    if (wsPayload.command === "read_analog" && wsPayload.pin !== undefined) {
      return encodeV2AdcRead(wsPayload.pin);
    }

    if (
      wsPayload.command === "config_analog_input" &&
      wsPayload.pin !== undefined &&
      wsPayload.sint !== undefined &&
      wsPayload.delta !== undefined &&
      wsPayload.ath !== undefined &&
      wsPayload.atl !== undefined
    ) {
      return encodeV2AdcCfg(
        wsPayload.pin,
        wsPayload.sint,
        wsPayload.delta,
        wsPayload.ath,
        wsPayload.atl,
        wsPayload.res,
      );
    }

    return null;
  }

  private dispatchLocalWebSocketCommand(
    wsPayload: HardwareCommandPayload,
    origin?: CommandOrigin,
  ): "unavailable" | "sent" | "failed" {
    void origin; // Not encoded on the existing wire protocol.
    const ws = this.deps.getLocalWs();

    if (!this.deps.getIsLocalWebSocketConnected() || ws?.readyState !== WS_OPEN_READY_STATE) {
      return "unavailable";
    }

    try {
      const binaryFrame = this.encodePayloadV2(wsPayload);
      ws.send(binaryFrame ?? JSON.stringify(wsPayload));

      return "sent";
    } catch (error) {
      console.warn("[DeviceSync] Local WebSocket send failed; no transport retry.", error);

      return "failed";
    }
  }

  private dispatchHardwareCommand(
    wsPayload: HardwareCommandPayload,
    mqttSend: () => boolean,
  ): boolean {
    if (this.deps.isBleConnected()) {
      const binaryFrame = this.usesDefaultBleBinary ? this.encodePayloadV2(wsPayload) : null;

      if (binaryFrame) {
        void this.deps.sendBleBinaryFrame(binaryFrame);
      } else {
        void this.deps.sendBleCommand(wsPayload);
      }

      return true;
    }

    const wsResult = this.dispatchLocalWebSocketCommand(wsPayload);

    if (wsResult !== "unavailable") return wsResult === "sent";

    return mqttSend();
  }

  private async dispatchHardwareCommandWhenReady(
    wsPayload: HardwareCommandPayload,
    mqttSend: () => boolean,
    waitForMqtt: boolean,
    origin: CommandOrigin,
  ): Promise<boolean> {
    // An unsuccessful write may have partially reached the device. Never retry it on
    // another transport without a protocol-level idempotency/acknowledgement guarantee.
    if (this.deps.isBleConnected()) {
      const binaryFrame = this.usesDefaultBleBinary ? this.encodePayloadV2(wsPayload) : null;

      return binaryFrame
        ? this.deps.sendBleBinaryFrame(binaryFrame)
        : this.deps.sendBleCommand(wsPayload, origin);
    }

    const wsResult = this.dispatchLocalWebSocketCommand(wsPayload, origin);

    if (wsResult !== "unavailable") return wsResult === "sent";

    if (mqttSend()) return true;

    if (!waitForMqtt) return false;

    const { waitForMqttConnection } = await import("./mqtt/client");
    const timeoutMs = origin === "voice" ? VOICE_MQTT_WAIT_TIMEOUT_MS : undefined;

    if (await waitForMqttConnection(timeoutMs)) return mqttSend();

    return false;
  }

  private async persistToCloudflare(
    persistFn: () => Promise<AckResponse>,
    logErrorLabel: string,
  ): Promise<AckResponse | null> {
    try {
      return await persistFn();
    } catch (error) {
      console.error(logErrorLabel, error);

      return null;
    }
  }

  private getSegmentTitle(pin: string): string {
    return (
      this.deps
        .getSegments()
        .find((segment) => segment.pin === pin)
        ?.title?.trim() || `پین ${pin}`
    );
  }

  private notifyCloudflarePersistenceFailed(message?: string, isBatch = false): void {
    const summary = isBatch
      ? "ذخیره کامل وضعیت گروهی در فضای ابری تأیید نشد؛ ممکن است بخشی از تغییرات ثبت شده باشد."
      : "ذخیره وضعیت در فضای ابری تأیید نشد.";

    const detail = message?.trim();

    getIoTStoreSnapshot().showToast(detail ? `${summary} ${detail}` : summary, "error");
  }

  private notifyDigitalPinSaved(pin: string, state: boolean): void {
    getIoTStoreSnapshot().showToast(
      `وضعیت «${this.getSegmentTitle(pin)}» روی «${state ? "روشن" : "خاموش"}» در پایگاه داده ذخیره شد.`,
      "success",
    );
  }

  private notifyAnalogPinSaved(pin: string): void {
    getIoTStoreSnapshot().showToast(
      `مقدار جدید «${this.getSegmentTitle(pin)}» با موفقیت در پایگاه داده ذخیره شد.`,
      "success",
    );
  }

  private notifyBatchPinsSaved(actions: Array<{ pin: string; state: boolean }>): void {
    const labels = actions
      .slice(0, 3)
      .map((action) => `«${this.getSegmentTitle(action.pin)}» ${action.state ? "روشن" : "خاموش"}`);

    const summary =
      actions.length > 3 ? `وضعیت ${actions.length} سگمنت` : `وضعیت ${labels.join("، ")}`;

    getIoTStoreSnapshot().showToast(`${summary} با موفقیت در پایگاه داده ذخیره شد.`, "success");
  }

  private resolveIsPushMode(pin: string, options?: SinglePinSyncOptions): boolean {
    if (options?.isPushMode !== undefined) {
      return options.isPushMode;
    }

    return this.deps.getSegments().find((s) => s.pin === pin)?.mode === "push";
  }

  private partitionBatchActions(
    actions: Array<{ targetPin: string; actionOn: boolean }>,
  ): PartitionedBatchActions {
    const availableSegments = this.deps.getSegments();
    const cfEnabled = this.deps.isCloudflareEnabled();
    const segmentMap = new Map(availableSegments.map((segment) => [segment.pin, segment] as const));

    const mqttActions: PinAction[] = [];
    const cfActions: Array<{ pin: string; state: boolean }> = [];

    for (let i = 0; i < actions.length; i++) {
      const action = actions[i];
      if (!action) continue;
      const segment = segmentMap.get(action.targetPin);
      mqttActions.push({
        pin: action.targetPin,
        state: outputState(segment, action.actionOn),
        ...(segment?.auto_off !== undefined ? { timer: segment.auto_off } : {}),
      });

      if (cfEnabled && segment?.mode !== "push") {
        cfActions.push({ pin: action.targetPin, state: action.actionOn });
      }
    }

    return { mqttActions, cfActions };
  }

  /** Persist only after a transport accepted the send, or for explicit persistence-only calls. */
  private async syncOutput(
    options: SinglePinSyncOptions | AnalogPinSyncOptions | undefined,
    persist: (() => Promise<AckResponse | null>) | null,
    onSaved: () => void,
    dispatch: () => Promise<boolean>,
  ): Promise<boolean> {
    if (options?.persistenceOnly) return persist ? (await persist())?.success === true : false;

    const sent = await dispatch();

    if (!sent) return false;

    if (persist) {
      const persistence = persist();

      if (options?.notifyPersistence) {
        void persistence.then((result) => {
          if (result?.success) onSaved();
          else this.notifyCloudflarePersistenceFailed(result?.message);
        });
      }
    }

    return true;
  }

  async syncSinglePin(
    pin: string,
    state: boolean,
    origin: CommandOrigin,
    options?: SinglePinSyncOptions,
  ): Promise<boolean> {
    if (!isWirePin(pin) || (state !== true && state !== false) || !isWireTimer(options?.autoOff))
      return false;

    const wireState = outputState(
      this.deps.getSegments().find((s) => s.pin === pin),
      state,
    );
    const wsPayload = {
      command: "set_state",
      pin: Number(pin) | 0,
      state: wireState ? 1 : 0,
      ...(options?.autoOff !== undefined ? { timer: options.autoOff } : {}),
    };

    const isPushMode = this.resolveIsPushMode(pin, options);
    const shouldPersist = this.deps.isCloudflareEnabled() && !isPushMode;

    const persistence = shouldPersist
      ? () =>
          this.persistToCloudflare(
            () => this.deps.updatePinOnCloudflare(pin, state),
            `Failed to sync pin ${pin} value to Cloudflare:`,
          )
      : null;

    return this.syncOutput(
      options,
      persistence,
      () => this.notifyDigitalPinSaved(pin, state),
      () =>
        this.dispatchHardwareCommandWhenReady(
          wsPayload,
          () => this.deps.publishPinCommand(pin, wireState, origin, options?.autoOff),
          this.canWaitForMqtt.pin,
          origin,
        ),
    );
  }

  async syncAnalogPin(
    pin: string,
    value: number,
    origin: CommandOrigin,
    options?: AnalogPinSyncOptions,
  ): Promise<boolean> {
    if (
      !isWirePin(pin) ||
      !Number.isFinite(value) ||
      value < 0 ||
      value > 4095 ||
      !isWireTimer(options?.autoOff)
    )
      return false;
    const clampedValue = Math.min(4095, Math.max(0, Math.round(value)));

    const wireValue = outputDuty(
      this.deps.getSegments().find((s) => s.pin === pin),
      clampedValue,
      getIoTStoreSnapshot().pinsPwmResolution[pin],
    );
    const wsPayload: AnalogPinHardwarePayload = {
      command: "set_state",
      pin: Number(pin) | 0,
      value: wireValue,
    };

    if (options?.autoOff !== undefined) wsPayload.timer = options.autoOff;

    const shouldPersist = options?.persist !== false;

    const shouldPersistToCloudflare = shouldPersist && this.deps.isCloudflareEnabled();

    const persistence = shouldPersistToCloudflare
      ? () =>
          this.persistToCloudflare(
            () => this.deps.updateAnalogPinOnCloudflare(pin, clampedValue),
            `Failed to sync analog pin ${pin} value to Cloudflare:`,
          )
      : null;

    return this.syncOutput(
      options,
      persistence,
      () => this.notifyAnalogPinSaved(pin),
      () =>
        this.dispatchHardwareCommandWhenReady(
          wsPayload,
          () => this.deps.publishAnalogOutputCommand(pin, wireValue, origin, options?.autoOff),
          shouldPersist && this.canWaitForMqtt.analog,
          origin,
        ),
    );
  }

  async syncBatchPins(
    actions: Array<{ targetPin: string; actionOn: boolean }>,
    origin: CommandOrigin,
    options?: BatchPinSyncOptions,
  ): Promise<boolean> {
    if (actions.length === 0 || actions.length > MAX_BATCH_ACTIONS) return false;
    const pins = new Set<string>();

    for (const action of actions) {
      if (
        !isWirePin(action.targetPin) ||
        pins.has(action.targetPin) ||
        (action.actionOn !== true && action.actionOn !== false)
      )
        return false;
      pins.add(action.targetPin);
    }

    const { mqttActions, cfActions } = this.partitionBatchActions(actions);

    if (mqttActions.some((action) => !isWireTimer(action.timer))) return false;

    const wsBatchActions: HardwareBatchPinAction[] = mqttActions.map((action) =>
      action.timer !== undefined
        ? { pin: Number(action.pin) | 0, state: action.state, timer: action.timer }
        : { pin: Number(action.pin) | 0, state: action.state },
    );

    const shouldPersist = options?.persist !== false;
    const sent = await this.dispatchHardwareCommandWhenReady(
      { command: "batch_state", actions: wsBatchActions },
      () => this.deps.publishBatchPinCommand(mqttActions, origin),
      shouldPersist && this.canWaitForMqtt.batch,
      origin,
    );

    if (!sent) return false;

    if (shouldPersist && cfActions.length > 0) {
      const persistence = this.persistToCloudflare(
        () => this.deps.updateBatchPinsOnCloudflare(cfActions),
        "Failed to batch sync pins to Cloudflare:",
      );

      if (options?.notifyPersistence) {
        void persistence.then((result) => {
          if (result?.success) this.notifyBatchPinsSaved(cfActions);
          else this.notifyCloudflarePersistenceFailed(result?.message, true);
        });
      }
    }

    return true;
  }

  readAnalogInput(pin: string): boolean {
    const pinNum = Number(pin) | 0;

    return this.dispatchHardwareCommand({ command: "read_analog", pin: pinNum }, () =>
      this.deps.publishReadAnalogInputCommand(pinNum),
    );
  }

  updateAnalogInputConfig(pin: string, config: AnalogInputSegmentOptions): boolean {
    const pinNum = Number(pin) | 0;

    const includeRes =
      config.adcResolution !== undefined &&
      Number.isFinite(config.adcResolution) &&
      config.adcResolution > 0;

    const normalized = normalizeAnalogInputConfig(config);

    const configPayload: AnalogInputConfigHardwarePayload = {
      command: "config_analog_input",
      pin: pinNum,
      sint: normalized.adcSampleIntervalMs,
      delta: normalized.adcDeltaThreshold,
      ath: normalized.adcHighThreshold,
      atl: normalized.adcLowThreshold,
    };

    if (includeRes) configPayload.res = normalized.adcResolution;

    const { adcResolution: _prevRes, ...normalizedWithoutRes } = normalized;
    return this.dispatchHardwareCommand(configPayload, () =>
      this.deps.publishUpdateAnalogInputConfigCommand(
        pinNum,
        includeRes ? normalized : normalizedWithoutRes,
      ),
    );
  }
}

const MAX_DISPATCH_LOG_ENTRIES = 500;

/**
 * In-memory test & simulation adapter:
 * Tracks bounded dispatches in-memory with zero network I/O for deterministic testing.
 */
export class InMemoryDeviceSyncAdapter implements IDeviceSyncPort {
  public pinsState = new Map<string, boolean>();
  public pinsAnalogValue = new Map<string, number>();
  public dispatchLog: Array<{
    type: "single" | "analog" | "batch" | "read_analog" | "config_analog_input";
    payload: unknown;
    timestamp: number;
  }> = [];

  private appendDispatchLog(entry: {
    type: "single" | "analog" | "batch" | "read_analog" | "config_analog_input";
    payload: unknown;
    timestamp: number;
  }): void {
    this.dispatchLog.push(entry);

    if (this.dispatchLog.length > MAX_DISPATCH_LOG_ENTRIES) {
      this.dispatchLog.splice(0, this.dispatchLog.length - MAX_DISPATCH_LOG_ENTRIES);
    }
  }

  async syncSinglePin(
    pin: string,
    state: boolean,
    origin: CommandOrigin,
    options?: SinglePinSyncOptions,
  ): Promise<boolean> {
    if (options?.persistenceOnly) return false;
    this.pinsState.set(pin, state);
    this.appendDispatchLog({
      type: "single",
      payload: { pin, state, origin, options },
      timestamp: Date.now(),
    });

    return true;
  }

  async syncAnalogPin(
    pin: string,
    value: number,
    origin: CommandOrigin,
    options?: AnalogPinSyncOptions,
  ): Promise<boolean> {
    if (options?.persistenceOnly) return false;
    const clamped = Math.min(4095, Math.max(0, Math.round(value)));
    this.pinsAnalogValue.set(pin, clamped);
    this.pinsState.set(pin, clamped > 0);
    this.appendDispatchLog({
      type: "analog",
      payload: { pin, value: clamped, origin, options },
      timestamp: Date.now(),
    });

    return true;
  }

  async syncBatchPins(
    actions: Array<{ targetPin: string; actionOn: boolean }>,
    origin: CommandOrigin,
    options?: BatchPinSyncOptions,
  ): Promise<boolean> {
    if (actions.length === 0) return false;

    for (const a of actions) {
      this.pinsState.set(a.targetPin, a.actionOn);
    }

    this.appendDispatchLog({
      type: "batch",
      payload: { actions, origin, options },
      timestamp: Date.now(),
    });

    return true;
  }

  readAnalogInput(pin: string): boolean {
    this.appendDispatchLog({
      type: "read_analog",
      payload: { pin },
      timestamp: Date.now(),
    });

    return true;
  }

  updateAnalogInputConfig(pin: string, config: AnalogInputSegmentOptions): boolean {
    this.appendDispatchLog({
      type: "config_analog_input",
      payload: { pin, config: normalizeAnalogInputConfig(config) },
      timestamp: Date.now(),
    });

    return true;
  }

  reset(): void {
    this.pinsState.clear();
    this.pinsAnalogValue.clear();
    this.dispatchLog = [];
  }
}

export const defaultDeviceSyncGateway: IDeviceSyncPort = new LiveDeviceSyncAdapter();
