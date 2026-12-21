import type { Automation, AuxNodeConfig, CompositeDevice, HwModuleConfig, Macro, Segment, VoiceCommand } from "../../hooks/store/types";

export type { Macro };

export interface EspConfig {
  version?: number;
  deviceName?: string;
  wifiSsid?: string;
  mqttBroker?: string;
  mqttPort?: number;
  segments?: Segment[];
  macros?: Macro[];
  automations?: Automation[];
  auxNodes?: AuxNodeConfig[];
  compositeDevices?: CompositeDevice[];
  hwModules?: HwModuleConfig[];
  voiceCommands?: VoiceCommand[];
  [key: string]: unknown;
}
