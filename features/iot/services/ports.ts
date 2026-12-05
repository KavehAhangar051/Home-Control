/**
 * Clean Architecture: Ports and Boundaries
 * These interfaces decouple core application use cases from concrete
 * external delivery, hardware protocols (MQTT / WebSocket), and cloud APIs.
 */

import type { ConditionLogic, RuleGuardCondition } from "@/features/iot/services/config/types";
import type { AnalogInputSegmentOptions } from "@/features/iot/utils/analogInput";
import type { AnalogSegmentOptions } from "@/features/iot/utils/analogOutput";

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

export interface AnalogRangeAction {
  id?: string;
  targetPin: string | number;
  actionState?: boolean;
  targetValue?: number | null;
  actionType?: 0 | 1 | 2 | number;
  delay?: number;
}

export interface AnalogRangeRule {
  minValue: number;
  maxValue: number;
  hysteresis?: number;
  onEnterActions?: AnalogRangeAction[];
  onExitActions?: AnalogRangeAction[];
  enabled?: boolean;
  conditions?: RuleGuardCondition[];
  conditionLogic?: ConditionLogic;
  /** Legacy single-action fields accepted while older saved configurations are migrated. */
  triggerMode?: 0 | 1 | number | "enter" | "exit";
  targetPin?: string | number;
  actionState?: boolean;
  targetValue?: number | null;
  actionType?: 0 | 1 | 2 | number;
  delay?: number;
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

export interface SinglePinSyncOptions {
  preventMqtt?: boolean;
  autoOff?: number;
  isPushMode?: boolean;
  showToast?: (message: string, type: "success" | "error") => void;
  onHardwareDispatch?: (sent: boolean) => void;
  onCloudflareResult?: (result: AckResponse | null) => void;
}

export interface AnalogPinSyncOptions {
  preventMqtt?: boolean;
  autoOff?: number;
  /** When false (e.g. during live slider drag), skips Cloudflare HTTP write until commit. */
  persistToCloud?: boolean;
  showToast?: (message: string, type: "success" | "error") => void;
  onHardwareDispatch?: (sent: boolean) => void;
  onCloudflareResult?: (result: AckResponse | null) => void;
}

export interface BatchPinSyncOptions {
  segments?: Array<{ pin: string; auto_off?: number; mode?: string }>;
  isCfEnabled?: boolean;
  showToast?: (message: string, type: "success" | "error") => void;
  onHardwareDispatch?: (sent: boolean) => void;
  onCloudflareResult?: (result: AckResponse | null) => void;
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
