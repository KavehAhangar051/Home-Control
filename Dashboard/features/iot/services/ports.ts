/**
 * Clean Architecture: Ports and Boundaries
 * These interfaces decouple core application use cases from concrete
 * external delivery, hardware protocols (MQTT / WebSocket), and cloud APIs.
 */

import type { CommandOrigin } from "@/lib/iot/safety-boundary/types";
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

export interface AnalogRangeProportionalAction {
  id?: string;
  targetPin: string | number;
  outMin: number;
  outMax: number;
  unit?: "percent" | "raw";
}

export interface AnalogRangeRule {
  minValue: number;
  maxValue: number;
  hysteresis?: number;
  onEnterActions?: AnalogRangeAction[];
  onExitActions?: AnalogRangeAction[];
  proportionalActions?: AnalogRangeProportionalAction[];
  enabled?: boolean;
  triggerOnBoot?: boolean;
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

export interface BatchPinSyncOptions {
  /** Report the outcome only when persistence is attempted alongside dispatch. */
  notifyPersistence?: boolean;
  /** Skip Cloudflare persistence while still dispatching the hardware command. */
  persist?: boolean;
}

interface PinSyncOptions extends BatchPinSyncOptions {
  /** Skip all device transports. Returns false if no write applies or persistence fails. */
  persistenceOnly?: boolean;
  autoOff?: number;
}

export interface SinglePinSyncOptions extends PinSyncOptions {
  isPushMode?: boolean;
}

export interface AnalogPinSyncOptions extends PinSyncOptions {
  /** Skip persistence and reconnect waits during live slider updates. */
  persist?: boolean;
}

/**
 * Output Port: coordinates hardware-command dispatch and optional Worker persistence.
 * For normal sync calls, true means a transport accepted the send operation; it does not
 * mean MQTT PUBACK was received or the physical device applied the command. With
 * persistenceOnly, true means the requested Worker persistence was acknowledged.
 */
export interface IDeviceSyncPort {
  syncSinglePin(
    pin: string,
    state: boolean,
    origin: CommandOrigin,
    options?: SinglePinSyncOptions,
  ): Promise<boolean>;
  syncAnalogPin(
    pin: string,
    value: number,
    origin: CommandOrigin,
    options?: AnalogPinSyncOptions,
  ): Promise<boolean>;
  syncBatchPins(
    actions: Array<{ targetPin: string; actionOn: boolean }>,
    origin: CommandOrigin,
    options?: BatchPinSyncOptions,
  ): Promise<boolean>;
  /** Returns transport-send acceptance, not a device-side acknowledgement. */
  readAnalogInput(pin: string): boolean;
  /** Returns transport-send acceptance, not proof that the ESP32 applied the config. */
  updateAnalogInputConfig(pin: string, config: AnalogInputSegmentOptions): boolean;
}
