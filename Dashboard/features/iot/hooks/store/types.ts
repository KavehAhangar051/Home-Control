import type {
  AuxNodeConfig,
  CompositeDevice,
  CompositeDeviceKind,
  ConditionLogic,
  CustomBundleCompositeDevice,
  EspConfig,
  HwModuleConfig,
  HwModuleKind,
  Macro,
  MacroAction,
  MacroActionCondition,
  MacroConditionParameter,
  RgbControllerCompositeDevice,
  RuleGuardCondition,
  SegmentConditionParameter,
  SmartDoorActionMode,
  SmartDoorCompositeDevice,
  ThermostatCompositeDevice,
  ThermostatMode,
  ThermostatOutputBinding,
  ThermostatOutputRole,
} from "@/features/iot/services/config/types";

export type {
  MacroActionKind,
  MacroAnalogMode,
  MacroAnalogStepUnit,
  MacroHttpHeader,
  MacroHttpMethod,
  MacroHttpRequestConfig,
} from "@/features/iot/services/config/types";

import type { AnalogInputInterpretationConfig } from "@/features/iot/utils/analogInput";
import type { OutputDeviceCategory, RuleEffectConfig } from "@/features/iot/utils/outputDevice";
import type { DashboardFontId } from "@/lib/fonts";

export type {
  AuxNodeConfig,
  CompositeDevice,
  CompositeDeviceKind,
  ConditionLogic,
  CustomBundleCompositeDevice,
  HwModuleConfig,
  HwModuleKind,
  Macro,
  MacroAction,
  MacroActionCondition,
  MacroConditionParameter,
  RgbControllerCompositeDevice,
  RuleGuardCondition,
  SegmentConditionParameter,
  SmartDoorActionMode,
  SmartDoorCompositeDevice,
  ThermostatCompositeDevice,
  ThermostatMode,
  ThermostatOutputBinding,
  ThermostatOutputRole,
};

/**
 * Allowed digital input trigger modes:
 * - `-1`: Double Click (400ms window)
 * - `0`: Single Click / Immediate
 * - `3 | 5 | 10`: Hold duration in seconds
 */

/** Action execution behavior (`0 = immediate`, `1 = after delay`, `2 = for duration`, `3 = periodic`). */
export type RuleActionType = 0 | 1 | 2 | 3;

/** Analog range trigger edge (`0 = enter range`, `1 = exit range`). */
export type AnalogRangeTriggerMode = 0 | 1;

export interface RuleAction {
  reqHold: number;
  targetPin: string;
  actionOn: boolean;
  actionType?: number;
  delay?: number;
  /** Interval in seconds between ticks when `actionType === 3` (Dashboard-only periodic timer). */
  periodicIntervalSec?: number;
  /** Explicit PWM duty (`0..4095`) for `analog_output` targets. */
  targetValue?: number | null;
  analogMode?: "set" | "step" | "power" | "effect";
  stepDelta?: number;
  stepUnit?: "percent" | "raw";
  powerToggle?: boolean;
  effectConfig?: RuleEffectConfig;
  actionKind?: "segment" | "http" | "notify";
  httpRequest?: import("@/features/iot/services/config/types").MacroHttpRequestConfig;
  /** Plain-text toast notification message shown in Dashboard when `actionKind === "notify"`. */
  notifyMessage?: string;
  /** Toast severity/style when `actionKind === "notify"`. */
  notifyTone?: UiToastType;
  conditions?: RuleGuardCondition[];
  conditionLogic?: ConditionLogic;
}

export interface AnalogRangeAction {
  id?: string;
  targetPin: string;
  actionState?: boolean;
  targetValue?: number | null;
  analogMode?: "set" | "step" | "power" | "effect";
  stepDelta?: number;
  stepUnit?: "percent" | "raw";
  powerToggle?: boolean;
  effectConfig?: RuleEffectConfig;
  actionKind?: "segment" | "http" | "notify";
  httpRequest?: import("@/features/iot/services/config/types").MacroHttpRequestConfig;
  /** Plain-text toast notification message shown in Dashboard when `actionKind === "notify"`. */
  notifyMessage?: string;
  /** Toast severity/style when `actionKind === "notify"`. */
  notifyTone?: UiToastType;
  actionType?: RuleActionType;
  delay?: number;
  /** Interval in seconds between ticks when `actionType === 3` (Dashboard-only periodic timer). */
  periodicIntervalSec?: number;
}

export interface AnalogRangeProportionalAction {
  id?: string;
  targetPin: string;
  outMin: number;
  outMax: number;
  unit?: "percent" | "raw";
}

/** One ADC range with independent ordered actions for both transition edges. */
export interface AnalogRangeRule {
  minValue: number;
  maxValue: number;
  hysteresis: number;
  gaugeTone?: "accent" | "success" | "warning" | "danger" | "neutral";
  onEnterActions?: AnalogRangeAction[];
  onExitActions?: AnalogRangeAction[];
  proportionalActions?: AnalogRangeProportionalAction[];
  enabled?: boolean;
  triggerOnBoot?: boolean;
  conditions?: RuleGuardCondition[];
  conditionLogic?: ConditionLogic;
  /** Legacy single-action fields; normalized to onEnterActions/onExitActions on edit. */
  triggerMode?: AnalogRangeTriggerMode;
  targetPin?: string;
  actionState?: boolean;
  targetValue?: number | null;
  analogMode?: "set" | "step" | "power" | "effect";
  stepDelta?: number;
  stepUnit?: "percent" | "raw";
  powerToggle?: boolean;
  effectConfig?: RuleEffectConfig;
  actionType?: RuleActionType;
  delay?: number;
}

export interface SegmentStateLabels {
  active?: string;
  inactive?: string;
}

export interface SegmentRule {
  active?: boolean;
  highActions?: RuleAction[];
  lowActions?: RuleAction[];
  analogRanges?: AnalogRangeRule[];
}

export interface Segment {
  id: string;
  type: string;
  pin: string;
  title: string;
  group: string;
  /** گروه‌های اضافی که سگمنت (مثلاً خروجی ماژول آماده) در آن‌ها نیز نمایش داده می‌شود. */
  extraGroups?: string[];
  icon?: string;
  stateLabels?: SegmentStateLabels;
  state?: boolean;
  mode?: "switch" | "push";
  /** Dashboard-only classification for digital input behavior. */
  digitalInputSource?: "switch" | "sensor";
  digitalSensorModel?: "pir" | "generic";
  auto_off?: number;
  analogValue?: number;
  lastNonZeroValue?: number;
  pwmResolution?: number;
  pwmFrequency?: number;
  adcResolution?: number;
  analogInputSource?: "sensor" | "resistor";
  analogInterpretation?: AnalogInputInterpretationConfig;
  adcSampleIntervalMs?: number;
  adcDeltaThreshold?: number;
  adcHighThreshold?: number;
  adcLowThreshold?: number;
  isVirtual?: boolean;
  nodeId?: number;
  remotePin?: number;
  moduleId?: number;
  moduleChannel?: number;
  outputCategory?: OutputDeviceCategory;
  invertOutput?: boolean;
  rule?: SegmentRule;
}

export interface AutomationAction {
  actionKind?: "segment" | "notify";
  targetPin?: string;
  targetMacro?: string;
  actionOn?: boolean;
  notifyMessage?: string;
  notifyTone?: UiToastType;
}

export interface Automation {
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
  actions: AutomationAction[];
}

export interface VoiceCommand {
  id: string;
  phrase: string;
  actions: AutomationAction[];
  matchingMode?: "semantic" | "exact";
}

export interface WifiNetwork {
  id: string;
  ssid: string;
  password?: string;
}

export interface WifiAccessPointConfig {
  ssid: string;
  password: string;
}

export interface MqttConfig {
  broker_ws_url: string;
  broker_host: string;
  broker_port: number;
  base_topic: string;
  qos: 0 | 1 | 2;
  username?: string;
  password?: string;
}

export interface SegmentsSlice {
  segments: Segment[];
  pinsState: Record<string, boolean>;
  pinsAnalogValue: Record<string, number>;
  pinsLastNonZeroValue: Record<string, number>;
  pinsPwmResolution: Record<string, number>;
  autoOffRemaining: Record<string, number>;
  setAutoOffRemaining: (timers: Record<string, number>) => void;
  setSegments: (segments: Segment[] | ((prev: Segment[]) => Segment[])) => void;
  setPinsState: (
    pins: Record<string, boolean> | ((prev: Record<string, boolean>) => Record<string, boolean>),
  ) => void;
  setPinsAnalogValue: (
    values: Record<string, number> | ((prev: Record<string, number>) => Record<string, number>),
  ) => void;
  setPinsStateAndAnalogValues: (
    pins: Record<string, boolean>,
    analogValues: Record<string, number>,
  ) => void;
  setPinsLastNonZeroValue: (
    values: Record<string, number> | ((prev: Record<string, number>) => Record<string, number>),
  ) => void;
  setPinsPwmResolution: (
    resolutions:
      | Record<string, number>
      | ((prev: Record<string, number>) => Record<string, number>),
  ) => void;
  updateSegmentMode: (id: string, mode: "switch" | "push") => void;
  updateSegmentRule: (id: string, rule: SegmentRule) => void;
}

export interface GroupsSlice {
  groupsOrder: string[];
  segmentOrderByGroup: Record<string, string[]>;
  groupConfigs: Record<string, { maxCols: number; icon?: string }>;
  groupsCols: number;
  setGroupsOrder: (order: string[] | ((prev: string[]) => string[])) => void;
  setSegmentOrderByGroup: (
    order:
      | Record<string, string[]>
      | ((prev: Record<string, string[]>) => Record<string, string[]>),
  ) => void;
  setGroupConfigs: (
    configs:
      | Record<string, { maxCols: number; icon?: string }>
      | ((
          prev: Record<string, { maxCols: number; icon?: string }>,
        ) => Record<string, { maxCols: number; icon?: string }>),
  ) => void;
  setGroupsCols: (cols: number) => void;
}

export interface SyncSlice {
  isInitialSyncLoading: boolean;
  syncProgress: number;
  syncMessage: string;
  manualSaveMode: boolean;
  unsavedChangesCount: number;
  setSyncStatus: (loading: boolean, progress: number, message: string) => void;
  setManualSaveMode: (enabled: boolean) => void;
  incrementUnsavedChanges: () => void;
  resetUnsavedChanges: () => void;
}

export interface SystemSlice {
  automations: Automation[];
  macros: Macro[];
  voiceCommands: VoiceCommand[];
  wifiNetworks: WifiNetwork[];
  wifiNetworksConfigured: boolean;
  wifiApConfig: WifiAccessPointConfig | null;
  mqttConfig: MqttConfig | null;
  setAutomations: (automations: Automation[] | ((prev: Automation[]) => Automation[])) => void;
  setMacros: (macros: Macro[] | ((prev: Macro[]) => Macro[])) => void;
  setVoiceCommands: (
    voiceCommands: VoiceCommand[] | ((prev: VoiceCommand[]) => VoiceCommand[]),
  ) => void;
  setWifiNetworks: (networks: WifiNetwork[] | ((prev: WifiNetwork[]) => WifiNetwork[])) => void;
  setWifiApConfig: (config: WifiAccessPointConfig | null) => void;
  setMqttConfig: (config: MqttConfig | null) => void;
}

export type WorkspaceDisplayMode = "grid" | "trellis" | "canvas" | "spatial";

export type UiToastType = "success" | "error" | "warning" | "info";

export interface UiToastAction {
  label: string;
  onPress: () => void;
}

export interface UiSlice {
  workspaceDisplayMode: WorkspaceDisplayMode;
  lowDataMode: boolean;
  toast: { message: string; type: UiToastType; action?: UiToastAction } | null;
  selectedGroupFilter: string | null;
  isPageVisible: boolean;
  isListening: boolean;
  voiceTranscript: string;
  activeSegmentId: string | null;
  activeGroupId: string | null;
  isLocal: boolean;
  isLocalWebSocketConnected: boolean;
  isMqttDeviceOnline: boolean;
  localIp: string | null;
  hasReceivedMqttStatus: boolean;
  setWorkspaceDisplayMode: (mode: WorkspaceDisplayMode) => void;
  setLowDataMode: (enabled: boolean) => void;
  showToast: (message: string, type: UiToastType, action?: UiToastAction) => void;
  clearToast: () => void;
  setSelectedGroupFilter: (group: string | null) => void;
  setIsPageVisible: (visible: boolean) => void;
  setIsListening: (b: boolean) => void;
  setVoiceTranscript: (t: string) => void;
  setActiveSegmentId: (id: string | null) => void;
  setActiveGroupId: (id: string | null) => void;
  setIsLocal: (local: boolean) => void;
  setIsLocalWebSocketConnected: (connected: boolean) => void;
  setIsMqttDeviceOnline: (online: boolean) => void;
  setLocalIp: (ip: string | null) => void;
  setHasReceivedMqttStatus: (received: boolean) => void;
}

export type WorkspaceView =
  | "home"
  | "easy_setup"
  | "analytics"
  | "modules"
  | "lighting"
  | "automations"
  | "settings"
  | "users"
  | "profile";

export type EasySetupSubTab =
  | "all"
  | "segments"
  | "board_rules"
  | "workflows"
  | "macros"
  | "voice"
  | "lighting"
  | "system";

export type ModulesSubTab = "add" | "hw-modules" | "buses" | "devices" | "list" | "customize";

export type LightingSubTab = "flasher" | "devices";

export type AutomationsSubTab = "create" | "manage";

export interface MenuSlice {
  activeWorkspaceView: WorkspaceView;
  setActiveWorkspaceView: (view: WorkspaceView) => void;
  isMenuOpen: boolean;
  isEspDrawerOpen: boolean;
  isAutomationsMenuOpen: boolean;
  isAuxNodeModalOpen: boolean;
  editingAuxNodeId: number | null;
  editingCompositeDeviceId: string | null;
  compositeDraftGroup: string | null;
  activeSettingsTab: string;
  activeEasySetupTab: EasySetupSubTab;
  activeModulesTab: ModulesSubTab;
  activeLightingTab: LightingSubTab;
  activeAutomationsTab: AutomationsSubTab;
  openSegmentMenuId: string | null;
  setIsMenuOpen: (o: boolean) => void;
  setIsEspDrawerOpen: (o: boolean) => void;
  setIsAutomationsMenuOpen: (o: boolean) => void;
  openAuxNodeModal: (editingNodeId?: number | null) => void;
  closeAuxNodeModal: () => void;
  openCompositeDeviceEditor: (options?: {
    deviceId?: string | null;
    group?: string | null;
  }) => void;
  clearCompositeDeviceEditor: () => void;
  setActiveSettingsTab: (t: string) => void;
  setActiveEasySetupTab: (tab: EasySetupSubTab) => void;
  setActiveModulesTab: (tab: ModulesSubTab) => void;
  setActiveLightingTab: (tab: LightingSubTab) => void;
  setActiveAutomationsTab: (tab: AutomationsSubTab) => void;
  setOpenSegmentMenuId: (id: string | null) => void;
}

export interface AestheticSlice {
  isDark: boolean;
  setIsDark: (isDark: boolean) => void;
  toggleTheme: () => void;
  accent3: string;
  setAccent3: (color: string) => void;
  accent4: string;
  setAccent4: (color: string) => void;
  darkBlackness: number;
  setDarkBlackness: (val: number) => void;
  lightWhiteness: number;
  setLightWhiteness: (val: number) => void;
  resetColors: () => void;
  animationsEnabled: boolean;
  setAnimationsEnabled: (e: boolean) => void;
  headerTitle: string;
  setHeaderTitle: (t: string) => void;
  selectedFont: DashboardFontId;
  setSelectedFont: (font: DashboardFontId) => void;
  resetFont: () => void;
  isSidebarCollapsed: boolean;
  setIsSidebarCollapsed: (c: boolean) => void;
}

export interface ConfigSlice {
  auxNodes: AuxNodeConfig[];
  hwModules: HwModuleConfig[];
  compositeDevices: CompositeDevice[];
  setAuxNodes: (nodes: AuxNodeConfig[] | ((prev: AuxNodeConfig[]) => AuxNodeConfig[])) => void;
  upsertAuxNode: (node: AuxNodeConfig) => void;
  removeAuxNode: (nodeId: number) => void;
  updateAuxNodesOnlineStatus: (nodes: ReadonlyArray<{ id: number; online?: boolean }>) => void;
  setHwModules: (
    modules: HwModuleConfig[] | ((prev: HwModuleConfig[]) => HwModuleConfig[]),
  ) => void;
  upsertHwModule: (mod: HwModuleConfig) => void;
  removeHwModule: (moduleId: number) => void;
  setCompositeDevices: (
    devices: CompositeDevice[] | ((prev: CompositeDevice[]) => CompositeDevice[]),
  ) => void;
  upsertCompositeDevice: (device: CompositeDevice) => void;
  removeCompositeDevice: (id: string) => void;
  applyEspConfig: (config: EspConfig) => void;
}

export type IoTStoreState = SegmentsSlice &
  GroupsSlice &
  SyncSlice &
  SystemSlice &
  UiSlice &
  MenuSlice &
  AestheticSlice &
  ConfigSlice;
