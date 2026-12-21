export type SegmentType =
  | "relay"
  | "switch"
  | "light"
  | "dimmer"
  | "pwm"
  | "analog_output"
  | "analog_input"
  | "sensor"
  | "temperature"
  | "humidity"
  | "door"
  | "lock"
  | "fan"
  | "button"
  | "input"
  | "virtual"
  | string;

export type OutputDeviceCategory = "light" | "switch" | "fan" | "climate" | "lock" | "plug" | "other";

export type MacroConditionParameter =
  | "state"
  | "value"
  | "analog_percent"
  | "analog_duty"
  | "temperature"
  | "humidity"
  | string;

export type SegmentConditionParameter = MacroConditionParameter;

export interface SegmentCondition {
  id?: string;
  segmentId?: string;
  pin?: number;
  parameter?: SegmentConditionParameter;
  operator?: "==" | "!=" | ">" | "<" | ">=" | "<=" | string;
  value?: string | number | boolean;
  logic?: "AND" | "OR";
}

export interface AutomationAction {
  id?: string;
  segmentId?: string;
  pin?: number;
  action?: "on" | "off" | "toggle" | "set" | "pwm" | string;
  value?: number | boolean | string;
  durationSec?: number;
  delayMs?: number;
  conditions?: SegmentCondition[];
}

export interface Automation {
  id: string;
  title: string;
  enabled: boolean;
  type: "schedule" | "timer" | "weather" | "interval" | "condition" | string;
  time?: string;
  days?: number[];
  repeatCount?: number;
  delayHours?: number;
  delayMinutes?: number;
  delaySeconds?: number;
  triggerAt?: number;
  city?: string;
  temperatureThreshold?: number;
  temperatureCondition?: "above" | "below" | string;
  intervalMinutes?: number;
  hasWeatherCondition?: boolean;
  actions: AutomationAction[];
  createdAt?: number;
  updatedAt?: number;
  [key: string]: unknown;
}

export interface Segment {
  id: string;
  name: string;
  title?: string;
  group: string;
  pin: number;
  type: SegmentType;
  state: boolean | number;
  value?: number;
  icon?: string;
  category?: OutputDeviceCategory;
  description?: string;
  unit?: string;
  min?: number;
  max?: number;
  pwmResolution?: number;
  adcResolution?: number;
  isVirtual?: boolean;
  auxNodeId?: string;
  order?: number;
  [key: string]: unknown;
}

export interface Macro {
  id: string;
  name: string;
  title?: string;
  icon?: string;
  color?: string;
  description?: string;
  actions: AutomationAction[];
  conditions?: SegmentCondition[];
  showInSidebar?: boolean;
  order?: number;
  [key: string]: unknown;
}

export interface AuxNodeConfig {
  id: string;
  name: string;
  host?: string;
  protocol?: "ws" | "mqtt" | "ble" | string;
  enabled?: boolean;
  online?: boolean;
  [key: string]: unknown;
}

export interface CompositeDevice {
  id: string;
  name: string;
  group?: string;
  icon?: string;
  memberIds: string[];
  [key: string]: unknown;
}

export interface HwModuleConfig {
  id: string;
  name: string;
  type: string;
  enabled: boolean;
  pins?: number[];
  [key: string]: unknown;
}

export interface VoiceCommand {
  id: string;
  phrase: string;
  aliases?: string[];
  action?: string;
  segmentId?: string;
  macroId?: string;
  [key: string]: unknown;
}

export interface GroupPersonalization {
  icon?: string;
  color?: string;
  order?: number;
  columns?: number;
  collapsed?: boolean;
  [key: string]: unknown;
}

export interface SegmentPersonalization {
  icon?: string;
  color?: string;
  accent?: string;
  label?: string;
  [key: string]: unknown;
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

export type WorkspaceDisplayMode = "grid" | "canvas" | "spatial" | "trellis" | "dnd" | string;

export interface DashboardStyles {
  fontFamily?: string;
  accentColor?: string;
  sliderStyle?: string;
  iconStyle?: string;
  animationsEnabled?: boolean;
  reduceMotion?: boolean;
  [key: string]: unknown;
}

export type UserProfileGender = "male" | "female" | "neutral" | "unspecified";

export interface UserProfile {
  name: string;
  displayName?: string;
  email?: string;
  avatarUrl?: string;
  gender?: UserProfileGender;
  bio?: string;
  [key: string]: unknown;
}

export type DailyIconProfileAssignments = Record<string, string>;

export interface SavedTrellisLayout {
  id: string;
  name: string;
  data?: unknown;
  [key: string]: unknown;
}
