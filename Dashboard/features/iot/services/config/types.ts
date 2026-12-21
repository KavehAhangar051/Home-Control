import type { AnalogInputInterpretationConfig } from "@/features/iot/utils/analogInput";
import type { OutputDeviceCategory, RuleEffectConfig } from "@/features/iot/utils/outputDevice";
import { GENERATED_AUX_CHIP_CODES } from "@/features/iot/services/mqtt/protocol.generated";

export type MacroConditionParameter =
  | "time_range"
  | "digital_input"
  | "input_event"
  | "analog_input"
  | "digital_output"
  | "analog_output";

export type SegmentConditionParameter = Exclude<MacroConditionParameter, "time_range">;

export type ConditionLogic = "and" | "or";

export type MacroNumericOperator = "gt" | "gte" | "lt" | "lte" | "eq" | "between" | "outside";

export type MacroAnalogOutputOperator = "is_on" | "is_off" | MacroNumericOperator;

export type MacroValueUnit = "raw" | "percent" | "interpreted";

export interface RuleGuardCondition {
  enabled: boolean;
  parameter: MacroConditionParameter;
  /** Source segment GPIO pin (`0..127`, local or virtual); not used by time-range conditions. */
  sourcePin?: string;
  /** Start time (`HH:MM`) for a Worker-evaluated time range. */
  startTime?: string;
  /** End time (`HH:MM`), including overnight windows. */
  endTime?: string;
  timeMode?: "inside" | "outside";
  days?: number[];
  timeZone?: string;
  /** Expected boolean state for `digital_input` / `digital_output` / `input_event`. */
  expectedState?: boolean;
  /** Digital input trigger hold time (`-1` double-click, `0` single-click, `3|5|10` hold seconds) for `input_event`. */
  eventHoldTime?: number;
  /** Lookback window in seconds (`1..3600`) for `input_event`. */
  windowSec?: number;
  /** Comparison operator for `analog_input` / `analog_output`. */
  operator?: MacroAnalogOutputOperator;
  /** Threshold unit (`"percent"` or `"raw"`) for analog numeric comparisons. */
  unit?: MacroValueUnit;
  /** Primary numeric threshold or lower range bound. */
  value?: number;
  /** Upper range bound for `"between"` / `"outside"` operators. */
  maxValue?: number;
}

export interface MacroActionCondition {
  enabled: boolean;
  parameter: MacroConditionParameter;
  /** Custom user message shown in the dashboard when this condition is not met. */
  failureMessage: string;
  /** Start time ("HH:MM") when `parameter === "time_range"`. */
  startTime?: string;
  /** End time ("HH:MM") when `parameter === "time_range"` (supports overnight windows). */
  endTime?: string;
  /** Match inside or outside the configured time window. */
  timeMode?: "inside" | "outside";
  /** Optional JS weekday numbers (0=Sun..6=Sat); empty or omitted matches every day. */
  days?: number[];
  /** IANA timezone used by the Worker (defaults to Asia/Tehran). */
  timeZone?: string;
  /** Source segment GPIO pin for segment-based condition parameters. */
  sourcePin?: string;
  /** Expected boolean state for `digital_input` / `digital_output` / `input_event`. */
  expectedState?: boolean;
  /** Digital input trigger hold time (`-1` double-click, `0` single-click, `3|5|10` hold seconds) for `input_event`. */
  eventHoldTime?: number;
  /** Lookback window in seconds (`1..3600`) for `input_event`. */
  windowSec?: number;
  /** Comparison operator for `analog_input` / `analog_output`. */
  operator?: MacroAnalogOutputOperator;
  /** Threshold unit (`"percent"` or `"raw"`) for analog numeric comparisons. */
  unit?: MacroValueUnit;
  /** Primary numeric threshold or lower range bound. */
  value?: number;
  /** Upper range bound for `"between"` / `"outside"` operators. */
  maxValue?: number;
}

export type MacroActionKind = "segment" | "http" | "notify";

export type MacroAnalogMode = "set" | "step" | "power" | "effect";

export type MacroAnalogStepUnit = "percent" | "raw";

export type MacroHttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface MacroHttpHeader {
  id?: string;
  key: string;
  value: string;
}

export interface MacroHttpRequestConfig {
  label?: string;
  method: MacroHttpMethod;
  url: string;
  contentType?: string;
  headers?: MacroHttpHeader[];
  body?: string;
  timeoutMs?: number;
}

export interface MacroAction {
  /** Action discriminator; omitted or `"segment"` targets a dashboard GPIO segment. */
  actionKind?: MacroActionKind;
  targetPin: string;
  actionOn: boolean;
  /** Dashboard-local schedule: 0 immediate, 1 delayed, 2 temporary, 3 periodic. */
  actionType?: 0 | 1 | 2 | 3;
  /** Delay/temporary duration/periodic total duration in seconds. */
  delay?: number;
  /** Periodic interval in seconds when actionType is 3. */
  periodicIntervalSec?: number;
  /** Browser-executed blink/fade configuration when analogMode is "effect". */
  effectConfig?: RuleEffectConfig;
  /** Dashboard toast message and tone when actionKind is "notify". */
  notifyMessage?: string;
  notifyTone?: "info" | "success" | "warning" | "error";
  /** Explicit PWM duty (`0..4095`) for `analog_output` targets; omitted/null for digital ON/OFF. */
  targetValue?: number | null;
  /** Output mode: exact PWM (`"set"`), incremental PWM (`"step"`), ON/OFF/Toggle (`"power"`), or dashboard lighting effect (`"effect"`). */
  analogMode?: MacroAnalogMode;
  /** Signed step delta added/subtracted on click when `analogMode === "step"`. */
  stepDelta?: number;
  /** Unit of `stepDelta`: `"percent"` (`-100..100`) or `"raw"` PWM duty. */
  stepUnit?: MacroAnalogStepUnit;
  /** Reverses the live digital output state, or the ON/OFF state in analog power mode, at execution time. */
  powerToggle?: boolean;
  /** Side-effect HTTP/HTTPS request configuration when `actionKind === "http"`. */
  httpRequest?: MacroHttpRequestConfig;
  /** Optional client-side condition evaluated in the dashboard before sending ESP32 commands. */
  condition?: MacroActionCondition;
  /** Multiple client-side conditions evaluated in the dashboard before sending ESP32 commands. */
  conditions?: MacroActionCondition[];
  /** Logical combinator when multiple conditions are configured (`"and"` default or `"or"`). */
  conditionLogic?: ConditionLogic;
}

export interface Macro {
  id: string;
  title: string;
  /** Dashboard workspace group; omitted macros remain in the custom-button footer. */
  group?: string;
  icon?: string;
  actions: MacroAction[];
}

export type AuxChipType =
  | "unknown"
  | "esp8266_01"
  | "esp8266_12"
  | "esp32"
  | "esp32_c3"
  | "esp32_s3";

export const AUX_CHIP_CODE_MAP: Record<AuxChipType, number> = GENERATED_AUX_CHIP_CODES;

export interface AuxNodeConfig {
  /** شناسه ۱ تا ۱۶ تخصیص‌یافته به برد کمکی */
  nodeId: number;
  /** نام نمایشی برد کمکی (مثلاً «پارکینگ ESP-01») — حداکثر ۳۱ بایت UTF-8 */
  name: string;
  /** آدرس MAC نرمال‌شده با حروف بزرگ (مثلاً "AA:BB:CC:DD:EE:FF") */
  mac: string;
  /** تعداد پایه‌های مجاز برای این برد کمکی (۱ تا ۳۲) */
  pinCapacity: number;
  /** نوع چیپ برای پیشنهاد پایه‌های مجاز در UI */
  chipType: AuxChipType;
  /** نام گروه متناظر در layout.groups_order (به‌طور پیش‌فرض برابر name) */
  groupName: string;
  /** وضعیت آنلاین آخرین تله‌متری از برد مرکزی (در فاز ۲ فعال می‌شود) */
  online?: boolean;
}

export type HwModuleKind = "shift_register_74hc595";

export interface HwModulePinsConfig {
  data: number;
  clock: number;
  latch: number;
}

export interface HwModuleConfig {
  /** شناسه یکتا در داشبورد */
  id: string;
  /** شناسه سخت‌افزاری ۱ تا ۸ در فریم‌ور ESP32 */
  moduleId: number;
  kind: HwModuleKind;
  title: string;
  /** گروه اختصاصی خود ماژول */
  groupName: string;
  chipCount: number;
  channelCount: number;
  pins: HwModulePinsConfig;
}

export type CompositeDeviceKind = "thermostat" | "smart_door" | "rgb_controller" | "custom_bundle";

export type ThermostatMode = "auto" | "heat" | "cool" | "off";

export type ThermostatOutputRole = "heating" | "cooling";

export interface ThermostatOutputBinding {
  segmentId: string;
  role: ThermostatOutputRole;
}

export interface ThermostatDeviceConfig {
  sensorSegmentId: string;
  outputs: ThermostatOutputBinding[];
  targetTempC: number;
  hysteresisC: number;
  mode: ThermostatMode;
  syncHardwareRules: boolean;
}

export type SmartDoorActionMode = "toggle" | "pulse";

export interface SmartDoorDeviceConfig {
  sensorSegmentId: string;
  controlSegmentId: string;
  lockSegmentId?: string;
  activeMeansOpen: boolean;
  actionMode: SmartDoorActionMode;
}

export interface RgbControllerDeviceConfig {
  redSegmentId: string;
  greenSegmentId: string;
  blueSegmentId: string;
  whiteSegmentId?: string;
  lastNonZeroHex?: string;
}

export interface CustomBundleDeviceConfig {
  memberSegmentIds: string[];
}

export interface CompositeDeviceBase {
  id: string;
  title: string;
  group: string;
  icon?: string;
  hideMemberSegments: boolean;
}

export interface ThermostatCompositeDevice extends CompositeDeviceBase {
  kind: "thermostat";
  thermostat: ThermostatDeviceConfig;
}

export interface SmartDoorCompositeDevice extends CompositeDeviceBase {
  kind: "smart_door";
  smartDoor: SmartDoorDeviceConfig;
}

export interface RgbControllerCompositeDevice extends CompositeDeviceBase {
  kind: "rgb_controller";
  rgbController: RgbControllerDeviceConfig;
}

export interface CustomBundleCompositeDevice extends CompositeDeviceBase {
  kind: "custom_bundle";
  customBundle: CustomBundleDeviceConfig;
}

export type CompositeDevice =
  | ThermostatCompositeDevice
  | SmartDoorCompositeDevice
  | RgbControllerCompositeDevice
  | CustomBundleCompositeDevice;

export interface EspConfig {
  version: string;
  device: {
    name: string;
    chip: string;
    firmware: string;
    reboot_count: number;
    last_boot: string;
  };
  preferences: {
    theme_mode: "dark" | "light";
    accent_color_3: string;
    accent_color_4: string;
    font_family: string;
    animations_enabled: boolean;
    animations_fps?: number;
    header_animation: "fade" | "chase";
    header_title: string;
    matrix_density?: number;
    matrix_size?: number;
    matrix_hover_size?: number;
    matrix_color?: string;
    matrix_moving?: boolean;
    matrix_mouse_effect?: boolean;
    matrix_twinkle_effect?: boolean;
    matrix_twinkle_speed?: number;
    cuneiform_opacity?: number;
    cuneiform_color?: "accent3" | "accent4" | "white" | "muted";
    header_position?: "top" | "left";
    manual_save_mode?: boolean;
    dashboard_width?: 1 | 2 | 3 | 4 | 5;
    dashboard_bg_color?: string;
    dark_blackness?: number;
    light_whiteness?: number;
    dashboard_bg_opacity?: number;
  };
  layout: {
    groups_order: string[];
    groups_cols: number;
    group_configs: Record<string, { maxCols: number; icon?: string }>;
  };
  auxNodes?: AuxNodeConfig[];
  hwModules?: HwModuleConfig[];
  compositeDevices?: CompositeDevice[];
  segments: Array<{
    id: string;
    type: string;
    pin: string;
    title: string;
    group: string;
    /** گروه‌های دیگری که این سگمنت به‌صورت هم‌زمان در آن‌ها نمایش داده می‌شود. */
    extraGroups?: string[];
    icon?: string;
    /** Dashboard-only labels for the boolean active/inactive states; never encoded in ESP32 MQTT frames. */
    stateLabels?: {
      active?: string;
      inactive?: string;
    };
    state?: boolean;
    mode?: "switch" | "push";
    /** Dashboard-only digital input classification; never included in ESP32 frames. */
    digitalInputSource?: "switch" | "sensor";
    digitalSensorModel?: "pir" | "generic";
    auto_off?: number;
    analogValue?: number;
    lastNonZeroValue?: number;
    pwmResolution?: number;
    pwmFrequency?: number;
    adcResolution?: number;
    adcSampleIntervalMs?: number;
    adcDeltaThreshold?: number;
    adcHighThreshold?: number;
    adcLowThreshold?: number;
    analogInputSource?: "sensor" | "resistor";
    analogInterpretation?: AnalogInputInterpretationConfig;
    isVirtual?: boolean;
    nodeId?: number;
    remotePin?: number;
    moduleId?: number;
    moduleChannel?: number;
    /** Dashboard-only output device category (`lighting` vs `other`). */
    outputCategory?: OutputDeviceCategory;
    invertOutput?: boolean;
    rule?: {
      active?: boolean;
      highActions?: Array<{
        reqHold: number;
        targetPin: string;
        actionOn: boolean;
        actionType?: number;
        delay?: number;
        periodicIntervalSec?: number;
        targetValue?: number | null;
        aval?: number;
        analogMode?: "set" | "step" | "power" | "effect";
        stepDelta?: number;
        stepUnit?: "percent" | "raw";
        powerToggle?: boolean;
        effectConfig?: RuleEffectConfig;
        actionKind?: MacroActionKind | "notify";
        httpRequest?: MacroHttpRequestConfig;
        notifyMessage?: string;
        notifyTone?: "info" | "success" | "warning" | "error";
        conditions?: RuleGuardCondition[];
        conditionLogic?: ConditionLogic;
      }>;
      lowActions?: Array<{
        reqHold: number;
        targetPin: string;
        actionOn: boolean;
        actionType?: number;
        delay?: number;
        periodicIntervalSec?: number;
        targetValue?: number | null;
        aval?: number;
        analogMode?: "set" | "step" | "power" | "effect";
        stepDelta?: number;
        stepUnit?: "percent" | "raw";
        powerToggle?: boolean;
        effectConfig?: RuleEffectConfig;
        actionKind?: MacroActionKind | "notify";
        httpRequest?: MacroHttpRequestConfig;
        notifyMessage?: string;
        notifyTone?: "info" | "success" | "warning" | "error";
        conditions?: RuleGuardCondition[];
        conditionLogic?: ConditionLogic;
      }>;
      analogRanges?: Array<{
        minValue: number;
        maxValue: number;
        hysteresis: number;
        triggerMode?: 0 | 1;
        targetPin?: string;
        actionState?: boolean;
        targetValue?: number | null;
        analogMode?: "set" | "step" | "power" | "effect";
        stepDelta?: number;
        stepUnit?: "percent" | "raw";
        powerToggle?: boolean;
        effectConfig?: RuleEffectConfig;
        actionType?: 0 | 1 | 2 | 3;
        delay?: number;
        periodicIntervalSec?: number;
        onEnterActions?: Array<{
          id?: string;
          targetPin: string;
          actionState?: boolean;
          targetValue?: number | null;
          analogMode?: "set" | "step" | "power" | "effect";
          stepDelta?: number;
          stepUnit?: "percent" | "raw";
          powerToggle?: boolean;
          effectConfig?: RuleEffectConfig;
          actionKind?: MacroActionKind | "notify";
          httpRequest?: MacroHttpRequestConfig;
          notifyMessage?: string;
          notifyTone?: "info" | "success" | "warning" | "error";
          actionType?: 0 | 1 | 2 | 3;
          delay?: number;
          periodicIntervalSec?: number;
        }>;
        onExitActions?: Array<{
          id?: string;
          targetPin: string;
          actionState?: boolean;
          targetValue?: number | null;
          analogMode?: "set" | "step" | "power" | "effect";
          stepDelta?: number;
          stepUnit?: "percent" | "raw";
          powerToggle?: boolean;
          effectConfig?: RuleEffectConfig;
          actionKind?: MacroActionKind | "notify";
          httpRequest?: MacroHttpRequestConfig;
          notifyMessage?: string;
          notifyTone?: "info" | "success" | "warning" | "error";
          actionType?: 0 | 1 | 2 | 3;
          delay?: number;
          periodicIntervalSec?: number;
        }>;
        enabled?: boolean;
        conditions?: RuleGuardCondition[];
        conditionLogic?: ConditionLogic;
      }>;
      targetPinHigh?: string;
      actionOnHigh?: boolean;
      actionTypeHigh?: number;
      delayHigh?: number;
      reqHoldHigh?: number;
      targetPinLow?: string;
      actionOnLow?: boolean;
      actionTypeLow?: number;
      delayLow?: number;
      reqHoldLow?: number;
      targetPin?: string;
      triggerState?: boolean;
      actionState?: boolean;
    };
  }>;
  automations?: Array<{
    id: string;
    title: string;
    time: string;
    days: number[];
    enabled: boolean;
    repeatCount?: number;
    targetTimestamp?: number;
    intervalMinutes?: number;
    conditionType?: "time" | "weather";
    city?: string;
    temperatureThreshold?: number;
    temperatureCondition?: "greater" | "less";
    segmentConditions?: RuleGuardCondition[];
    segmentConditionLogic?: ConditionLogic;
    actions: Array<{
      targetPin?: string;
      targetMacro?: string;
      actionOn?: boolean;
    }>;
  }>;
  macros?: Macro[];
  voiceCommands?: Array<{
    id: string;
    phrase: string;
    matchingMode?: "semantic" | "exact";
    actions: Array<{
      targetPin?: string;
      targetMacro?: string;
      actionOn?: boolean;
    }>;
  }>;
  mqtt?: {
    broker_ws_url: string;
    broker_host: string;
    broker_port: number;
    base_topic: string;
    qos: 0 | 1 | 2;
    username?: string;
    password?: string;
  };
  wifi?: {
    networks?: Array<{
      id: string;
      ssid: string;
      password?: string;
    }>;
    access_point?: { ssid: string; password: string };
  };
  worker_url?: string;
}
