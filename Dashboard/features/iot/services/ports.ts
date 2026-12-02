/**
 * Clean Architecture: Ports and Boundaries
 * These interfaces decouple core application use cases from concrete
 * external delivery, hardware protocols (MQTT / WebSocket), and cloud APIs.
 */

import type {
  AuxChipType,
  AuxNodeConfig,
  ConditionLogic,
  EspConfig,
  RuleGuardCondition,
} from "@/features/iot/services/config/types";
import type { AnalogInputSegmentOptions } from "@/features/iot/utils/analogInput";
import type { AnalogSegmentOptions } from "@/features/iot/utils/analogOutput";

export interface UpsertAuxNodeCommand {
  nodeId: number;
  mac: string;
  pinCapacity: number;
  chipType: AuxChipType;
  name: string;
}

export interface AddVirtualSegmentCommand {
  virtualPin: number;
  nodeId: number;
  remotePin: number;
  id: string;
  type: string;
  initState?: boolean;
  analogOptions?: AnalogSegmentOptions;
  analogInputOptions?: AnalogInputSegmentOptions;
}

export interface AnalogRangeRule {
  minValue: number;
  maxValue: number;
  hysteresis?: number;
  triggerMode: 0 | 1 | number;
  targetPin: string | number;
  actionState?: boolean;
  targetValue?: number | null;
  actionType?: 0 | 1 | 2 | number;
  delay?: number;
  enabled?: boolean;
  conditions?: RuleGuardCondition[];
  conditionLogic?: ConditionLogic;
}

export interface PinAction {
  pin: string;
  state: boolean;
  timer?: number;
}

export interface AckResponse {
  success: boolean;
  message: string;
}

/**
 * Output Port: Device hardware command messaging
 */
export interface IDeviceCommandPort {
  publishPinCommand(pinId: string, value: boolean, timer?: number): boolean;
  publishAnalogOutputCommand(pinId: string, value: number, timer?: number): boolean;
  publishBatchPinCommand(actions: PinAction[]): boolean;
  publishAddSegment(
    id: string,
    type: string,
    pin: number,
    value: boolean,
    analogOptions?: AnalogSegmentOptions,
    analogInputOptions?: AnalogInputSegmentOptions,
  ): void;
  publishAddVirtualSegment(input: AddVirtualSegmentCommand): boolean;
  publishUpsertAuxNode(node: UpsertAuxNodeCommand | AuxNodeConfig): boolean;
  publishDeleteAuxNode(nodeId: number, cascadeSegments?: boolean, mac?: string): boolean;
  publishUpdateAnalogInputConfig(pin: number, config: AnalogInputSegmentOptions): boolean;
  publishReadAnalogInput(pin: number): boolean;
  publishUpdateAnalogRangeRules(
    inputPin: number,
    ranges: readonly AnalogRangeRule[],
  ): boolean;
  publishDeleteSegment(id: string, pin?: number | string): void;
  publishPresence(isVisible: boolean): void;
}

/**
 * Output Port: Remote configuration persistence gateway
 */
export interface IConfigStoragePort {
  isAvailable(): boolean;
  fetchConfig(): Promise<EspConfig | null>;
  saveConfig(config: EspConfig): Promise<AckResponse>;
  updatePin(pin: string, value: boolean): Promise<AckResponse>;
  updateAnalogPin(pin: string, analogValue: number): Promise<AckResponse>;
  updateBatchPins(actions: Array<{ pin: string; state: boolean }>): Promise<AckResponse>;
}

export interface SinglePinSyncOptions {
  preventMqtt?: boolean;
  autoOff?: number;
  isPushMode?: boolean;
  showToast?: (message: string, type: "success" | "error") => void;
}

export interface AnalogPinSyncOptions {
  preventMqtt?: boolean;
  autoOff?: number;
  /** When false (e.g. during live slider drag), skips Cloudflare HTTP write until commit. */
  persistToCloud?: boolean;
  showToast?: (message: string, type: "success" | "error") => void;
}

export interface BatchPinSyncOptions {
  segments?: Array<{ pin: string; auto_off?: number; mode?: string }>;
  isCfEnabled?: boolean;
  showToast?: (message: string, type: "success" | "error") => void;
}

/**
 * Output Port: Deep multi-transport device synchronization engine.
 * Decouples callers from transport selection (Local WS vs MQTT) and
 * Cloudflare persistence orchestration.
 */
export interface IDeviceSyncPort {
  syncSinglePin(pin: string, state: boolean, options?: SinglePinSyncOptions): Promise<boolean>;
  syncAnalogPin(pin: string, value: number, options?: AnalogPinSyncOptions): Promise<boolean>;
  syncBatchPins(
    actions: Array<{ targetPin: string; actionOn: boolean }>,
    options?: BatchPinSyncOptions,
  ): Promise<boolean>;
  readAnalogInput(pin: string): boolean;
  updateAnalogInputConfig(pin: string, config: AnalogInputSegmentOptions): boolean;
}
