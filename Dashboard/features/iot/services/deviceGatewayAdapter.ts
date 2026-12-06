/**
 * Interface Adapters Layer (Clean Architecture)
 * Concrete adapter implementing the IDeviceSyncPort.
 * Translates application requests into concrete external services (MQTT / Cloudflare).
 */

import {
  isCloudflareEnabled,
  updateAnalogPinOnCloudflare,
  updateBatchPinsOnCloudflare,
  updatePinOnCloudflare,
} from "./cloudflareService";
import { getLocalWs } from "./localWs/client";
import {
  publishAnalogOutputCommand as mqttPublishAnalog,
  publishBatchPinCommand as mqttPublishBatch,
  publishPinCommand as mqttPublishPin,
} from "./mqtt/pinPublishers";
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
import {
  type AnalogInputSegmentOptions,
  normalizeAnalogInputConfig,
} from "@/features/iot/utils/analogInput";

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

interface HardwareCommandPayload {
  command: string;
  pin?: number;
  state?: number;
  value?: number;
  timer?: number;
  actions?: PinAction[];
  sint?: number;
  delta?: number;
  ath?: number;
  atl?: number;
  res?: number;
}

export interface LocalWsSocketLike {
  readyState: number;
  send(data: string): void;
}

export interface LiveDeviceSyncDependencies {
  getIsLocal?: () => boolean;
  getIsLocalWebSocketConnected?: () => boolean;
  getSegments?: () => Array<{ pin: string; auto_off?: number; mode?: string }>;
  getShowToast?: () => ((message: string, type: "success" | "error") => void) | undefined;
  getLocalWs?: () => LocalWsSocketLike | null;
  publishPinCommand?: (pinId: string, value: boolean, timer?: number) => boolean;
  publishAnalogOutputCommand?: (pinId: string, value: number, timer?: number) => boolean;
  publishBatchPinCommand?: (actions: PinAction[]) => boolean;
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

/**
 * Deep multi-transport production adapter:
 * Coordinates local WebSocket, MQTT binary transmission, and Cloudflare Durable Object persistence.
 */
export class LiveDeviceSyncAdapter implements IDeviceSyncPort {
  private readonly deps: Required<LiveDeviceSyncDependencies>;
  private readonly canWaitForMqtt: { pin: boolean; analog: boolean; batch: boolean };

  constructor(dependencies: LiveDeviceSyncDependencies = {}) {
    this.canWaitForMqtt = {
      pin: dependencies.publishPinCommand === undefined,
      analog: dependencies.publishAnalogOutputCommand === undefined,
      batch: dependencies.publishBatchPinCommand === undefined,
    };

    this.deps = {
      getIsLocal: dependencies.getIsLocal ?? (() => getIoTStoreSnapshot().isLocal),
      getIsLocalWebSocketConnected:
        dependencies.getIsLocalWebSocketConnected ??
        (() => getIoTStoreSnapshot().isLocalWebSocketConnected ?? false),
      getSegments: dependencies.getSegments ?? (() => getIoTStoreSnapshot().segments),
      getShowToast: dependencies.getShowToast ?? (() => getIoTStoreSnapshot().showToast),
      getLocalWs: dependencies.getLocalWs ?? (() => getLocalWs()),
      publishPinCommand: dependencies.publishPinCommand ?? mqttPublishPin,
      publishAnalogOutputCommand: dependencies.publishAnalogOutputCommand ?? mqttPublishAnalog,
      publishBatchPinCommand: dependencies.publishBatchPinCommand ?? mqttPublishBatch,
      publishReadAnalogInputCommand:
        dependencies.publishReadAnalogInputCommand ?? mqttReadAnalogInput,
      publishUpdateAnalogInputConfigCommand:
        dependencies.publishUpdateAnalogInputConfigCommand ?? mqttUpdateAnalogInputConfig,
      isCloudflareEnabled: dependencies.isCloudflareEnabled ?? isCloudflareEnabled,
      updatePinOnCloudflare: dependencies.updatePinOnCloudflare ?? updatePinOnCloudflare,
      updateAnalogPinOnCloudflare:
        dependencies.updateAnalogPinOnCloudflare ?? updateAnalogPinOnCloudflare,
      updateBatchPinsOnCloudflare:
        dependencies.updateBatchPinsOnCloudflare ?? updateBatchPinsOnCloudflare,
    };
  }

  private dispatchLocalWebSocketCommand(wsPayload: HardwareCommandPayload): boolean {
    const ws = this.deps.getLocalWs();

    if (!this.deps.getIsLocalWebSocketConnected() || ws?.readyState !== WS_OPEN_READY_STATE) {
      return false;
    }

    try {
      ws.send(JSON.stringify(wsPayload));

      return true;
    } catch (error) {
      console.warn("[DeviceSync] Local WebSocket send failed; falling back to MQTT.", error);

      return false;
    }
  }

  private dispatchHardwareCommand(
    wsPayload: HardwareCommandPayload,
    mqttSend: () => boolean,
  ): boolean {
    return this.dispatchLocalWebSocketCommand(wsPayload) || mqttSend();
  }

  private async dispatchHardwareCommandWithRetry(
    wsPayload: HardwareCommandPayload,
    mqttSend: () => boolean,
    retryMqtt: boolean,
  ): Promise<boolean> {
    if (this.dispatchLocalWebSocketCommand(wsPayload)) return true;

    if (mqttSend()) return true;

    if (!retryMqtt) return false;

    const { waitForMqttConnection } = await import("./mqtt/client");

    if (await waitForMqttConnection()) {
      return mqttSend();
    }

    return this.dispatchLocalWebSocketCommand(wsPayload);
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

  private notifyIfOffline(
    delivered: boolean,
    toast: ((message: string, type: "success" | "error") => void) | undefined,
    offlineMessage: string,
  ): void {
    if (!delivered && toast) toast(offlineMessage, "error");
  }

  private resolveIsPushMode(pin: string, options?: SinglePinSyncOptions): boolean {
    if (options?.isPushMode !== undefined) {
      return options.isPushMode;
    }

    return this.deps.getSegments().find((s) => s.pin === pin)?.mode === "push";
  }

  private partitionBatchActions(
    actions: Array<{ targetPin: string; actionOn: boolean }>,
    availableSegments: Array<{ pin: string; auto_off?: number; mode?: string }>,
    cfEnabled: boolean,
  ): PartitionedBatchActions {
    const segmentMap = new Map<string, { auto_off?: number; mode?: string }>();

    for (let i = 0; i < availableSegments.length; i++) {
      segmentMap.set(availableSegments[i].pin, availableSegments[i]);
    }

    const mqttActions: PinAction[] = [];
    const cfActions: Array<{ pin: string; state: boolean }> = [];

    for (let i = 0; i < actions.length; i++) {
      const action = actions[i];
      const segment = segmentMap.get(action.targetPin);
      mqttActions.push({ pin: action.targetPin, state: action.actionOn, timer: segment?.auto_off });

      if (cfEnabled && segment?.mode !== "push") {
        cfActions.push({ pin: action.targetPin, state: action.actionOn });
      }
    }

    return { mqttActions, cfActions };
  }

  async syncSinglePin(
    pin: string,
    state: boolean,
    options?: SinglePinSyncOptions,
  ): Promise<boolean> {
    const wsPayload = {
      command: "set_state",
      pin: Number(pin) | 0,
      state: state ? 1 : 0,
      timer: options?.autoOff,
    };

    const hardwareSent = await this.dispatchHardwareCommandWithRetry(
      wsPayload,
      () => !options?.preventMqtt && this.deps.publishPinCommand(pin, state, options?.autoOff),
      !options?.preventMqtt && this.canWaitForMqtt.pin,
    );

    const isPushMode = this.resolveIsPushMode(pin, options);
    const toast = options?.showToast || this.deps.getShowToast();
    let cfSucceeded = false;
    let cfAttempted = false;

    if (this.deps.isCloudflareEnabled() && !isPushMode) {
      cfAttempted = true;

      const cfResult = await this.persistToCloudflare(
        () => this.deps.updatePinOnCloudflare(pin, state),
        `Failed to sync pin ${pin} value to Cloudflare:`,
      );

      cfSucceeded = cfResult?.success === true;
      options?.onCloudflareResult?.(cfResult);
    }

    options?.onHardwareDispatch?.(hardwareSent);

    if (options?.preventMqtt) {
      this.notifyIfOffline(cfSucceeded, toast, "ذخیره‌سازی تغییرات در فضای ابری انجام نشد.");

      return !cfAttempted || cfSucceeded;
    }

    this.notifyIfOffline(
      hardwareSent || cfSucceeded,
      toast,
      "ارتباط با دستگاه (MQTT/سرور) برقرار نیست؛ دستور ارسال نشد.",
    );

    return hardwareSent || cfSucceeded;
  }

  async syncAnalogPin(
    pin: string,
    value: number,
    options?: AnalogPinSyncOptions,
  ): Promise<boolean> {
    const clampedValue = Math.min(4095, Math.max(0, Math.round(value)));

    const wsPayload: AnalogPinHardwarePayload = {
      command: "set_state",
      pin: Number(pin) | 0,
      value: clampedValue,
    };

    if (options?.autoOff !== undefined) wsPayload.timer = options.autoOff;

    const shouldPersist = options?.persistToCloud !== false;

    const hardwareSent = await this.dispatchHardwareCommandWithRetry(
      wsPayload,
      () =>
        !options?.preventMqtt &&
        this.deps.publishAnalogOutputCommand(pin, clampedValue, options?.autoOff),
      shouldPersist && !options?.preventMqtt && this.canWaitForMqtt.analog,
    );

    const toast = options?.showToast || this.deps.getShowToast();
    let cfSucceeded = false;
    let cfAttempted = false;

    if (shouldPersist && this.deps.isCloudflareEnabled()) {
      cfAttempted = true;

      const cfResult = await this.persistToCloudflare(
        () => this.deps.updateAnalogPinOnCloudflare(pin, clampedValue),
        `Failed to sync analog pin ${pin} value to Cloudflare:`,
      );

      cfSucceeded = cfResult?.success === true;
      options?.onCloudflareResult?.(cfResult);
    }

    options?.onHardwareDispatch?.(hardwareSent);

    if (options?.preventMqtt) {
      this.notifyIfOffline(cfSucceeded, toast, "ذخیره‌سازی تغییرات در فضای ابری انجام نشد.");

      return !cfAttempted || cfSucceeded;
    }

    if (shouldPersist) {
      this.notifyIfOffline(
        hardwareSent || cfSucceeded,
        toast,
        "ارتباط با دستگاه (MQTT/سرور) برقرار نیست؛ مقدار PWM ارسال نشد.",
      );
    }

    return hardwareSent || cfSucceeded;
  }

  async syncBatchPins(
    actions: Array<{ targetPin: string; actionOn: boolean }>,
    options?: BatchPinSyncOptions,
  ): Promise<boolean> {
    if (actions.length === 0) return false;

    const availableSegments = options?.segments ?? this.deps.getSegments();
    const cfEnabled = options?.isCfEnabled ?? this.deps.isCloudflareEnabled();

    const { mqttActions, cfActions } = this.partitionBatchActions(
      actions,
      availableSegments,
      cfEnabled,
    );

    const hardwareSent = await this.dispatchHardwareCommandWithRetry(
      { command: "batch_state", actions: mqttActions },
      () => this.deps.publishBatchPinCommand(mqttActions),
      this.canWaitForMqtt.batch,
    );

    const toast = options?.showToast || this.deps.getShowToast();
    let cfSucceeded = false;

    if (cfActions.length > 0) {
      const cfResult = await this.persistToCloudflare(
        () => this.deps.updateBatchPinsOnCloudflare(cfActions),
        "Failed to batch sync pins to Cloudflare:",
      );

      cfSucceeded = cfResult?.success === true;
      options?.onCloudflareResult?.(cfResult);
    }

    options?.onHardwareDispatch?.(hardwareSent);
    this.notifyIfOffline(
      hardwareSent || cfSucceeded,
      toast,
      "ارتباط با دستگاه (MQTT/سرور) برقرار نیست؛ دستور گروهی ارسال نشد.",
    );

    return hardwareSent || cfSucceeded;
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

    return this.dispatchHardwareCommand(configPayload, () =>
      this.deps.publishUpdateAnalogInputConfigCommand(
        pinNum,
        includeRes ? normalized : { ...normalized, adcResolution: undefined },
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
    options?: SinglePinSyncOptions,
  ): Promise<boolean> {
    this.pinsState.set(pin, state);
    this.appendDispatchLog({
      type: "single",
      payload: { pin, state, options },
      timestamp: Date.now(),
    });

    if (options?.showToast) {
      options.showToast(`[Simulation] Pin ${pin} synced to ${state}`, "success");
    }

    return true;
  }

  async syncAnalogPin(
    pin: string,
    value: number,
    options?: AnalogPinSyncOptions,
  ): Promise<boolean> {
    const clamped = Math.min(4095, Math.max(0, Math.round(value)));
    this.pinsAnalogValue.set(pin, clamped);
    this.pinsState.set(pin, clamped > 0);
    this.appendDispatchLog({
      type: "analog",
      payload: { pin, value: clamped, options },
      timestamp: Date.now(),
    });

    if (options?.showToast && options?.persistToCloud !== false) {
      options.showToast(`[Simulation] Analog pin ${pin} synced to ${clamped}`, "success");
    }

    return true;
  }

  async syncBatchPins(
    actions: Array<{ targetPin: string; actionOn: boolean }>,
    options?: BatchPinSyncOptions,
  ): Promise<boolean> {
    for (const a of actions) {
      this.pinsState.set(a.targetPin, a.actionOn);
    }

    this.appendDispatchLog({
      type: "batch",
      payload: { actions, options },
      timestamp: Date.now(),
    });

    if (options?.showToast) {
      options.showToast(`[Simulation] ${actions.length} pins batch synced`, "success");
    }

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
