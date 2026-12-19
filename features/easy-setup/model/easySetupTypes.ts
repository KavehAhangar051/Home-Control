import type {
  Automation,
  AuxNodeConfig,
  CompositeDevice,
  HwModuleConfig,
  Macro,
  Segment,
  VoiceCommand,
} from "@/features/iot";
import type { LightingEngineSnapshot } from "@/features/lighting";

export type EasySetupCanvasLens =
  | "all"
  | "segments"
  | "macros"
  | "voice"
  | "lighting"
  | "system";

export type EasySetupNodeKind =
  | "voice"
  | "macro"
  | "automation"
  | "lighting"
  | "segment_input"
  | "segment_output"
  | "composite_device"
  | "aux_node"
  | "hw_module"
  | "system_settings";

export type EasySetupTone = "accent" | "success" | "warning" | "danger" | "neutral";

export interface EasySetupNodePosition {
  x: number;
  y: number;
}

export interface EasySetupNode {
  id: string;
  kind: EasySetupNodeKind;
  entityId: string;
  title: string;
  subtitle: string;
  code: string;
  tone: EasySetupTone;
  active: boolean;
  hasInPort: boolean;
  hasOutPort: boolean;
  inPortLabel?: string;
  outPortLabel?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  pin?: string;
  isAnalog?: boolean;
  isLighting?: boolean;
  actionCount?: number;
}

export type EasySetupEdgeBindingKind =
  | "macro_segment"
  | "voice_segment"
  | "voice_macro"
  | "lighting_segment"
  | "automation_segment"
  | "automation_macro"
  | "aux_segment"
  | "hw_segment"
  | "composite_segment"
  | "board_rule";

export interface EasySetupEdge {
  id: string;
  sourceNodeId: string;
  targetNodeId: string;
  bindingKind: EasySetupEdgeBindingKind;
  label?: string;
  active: boolean;
  deletable: boolean;
  sourceEntityId: string;
  targetEntityId: string;
  actionIndex?: number;
}

export interface EasySetupGraph {
  nodes: EasySetupNode[];
  edges: EasySetupEdge[];
}

export interface BuildEasySetupGraphInput {
  lens: EasySetupCanvasLens;
  segments: readonly Segment[];
  auxNodes: readonly AuxNodeConfig[];
  hwModules: readonly HwModuleConfig[];
  compositeDevices: readonly CompositeDevice[];
  macros: readonly Macro[];
  voiceCommands: readonly VoiceCommand[];
  automations: readonly Automation[];
  flasher: LightingEngineSnapshot;
  pinsState: ReadonlyMap<string, boolean>;
  pinsAnalog: ReadonlyMap<string, number>;
  savedPositions: ReadonlyMap<string, EasySetupNodePosition>;
  searchQuery?: string;
}

export interface ConnectPortsDecision {
  ok: boolean;
  reason?: string;
}

