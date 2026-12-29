/**
 * @file features/settings/components/conditions-section/conditionFlowGraph/flowGraphTypes.ts
 * @description Shared flow-graph types and constants for the condition editor.
 */

import type {
  ConditionLogic,
  MacroHttpRequestConfig,
  RuleEffectConfig,
  RuleGuardCondition,
} from "@/features/iot";

export const CONDITION_PALETTE_MIME = "application/x-hc-condition-node";

export type FlowNodeKind =
  "input" | "digital_state" | "analog_range" | "timer" | "guard" | "output";

export type FlowTone = "accent" | "success" | "warning" | "danger" | "neutral";

export interface FlowPort {
  id: string;
  label: string;
  offsetY: number;
  tone?: FlowTone;
}

export interface FlowInputData {
  segmentId: string;
}

export interface FlowDigitalStateData {
  reqHold: number;
}

export interface FlowAnalogRangeData {
  minValue: number;
  maxValue: number;
  hysteresis: number;
  enabled: boolean;
  triggerOnBoot?: boolean;
  gaugeTone: FlowTone;
}

export interface FlowTimerData {
  actionType: 1 | 2 | 3;
  delay: number;
  periodicIntervalSec?: number;
}

export interface FlowGuardData {
  conditionLogic: ConditionLogic;
  conditions: RuleGuardCondition[];
}

export interface FlowOutputData {
  analogActionId?: string;
  actionKind: "segment" | "http" | "notify";
  targetPin: string;
  actionOn: boolean;
  targetValue?: number | null;
  analogMode?: "set" | "step" | "power" | "effect";
  stepDelta?: number;
  stepUnit?: "percent" | "raw";
  powerToggle?: boolean;
  effectConfig?: RuleEffectConfig;
  httpRequest?: MacroHttpRequestConfig;
  notifyMessage?: string;
  notifyTone?: "info" | "success" | "warning" | "error";
  isProportional?: boolean;
  outMin?: number;
  outMax?: number;
  propUnit?: "percent" | "raw";
}

export type FlowNodeData =
  | { kind: "input"; data: FlowInputData }
  | { kind: "digital_state"; data: FlowDigitalStateData }
  | { kind: "analog_range"; data: FlowAnalogRangeData }
  | { kind: "timer"; data: FlowTimerData }
  | { kind: "guard"; data: FlowGuardData }
  | { kind: "output"; data: FlowOutputData };

export interface FlowNode {
  id: string;
  kind: FlowNodeKind;
  x: number;
  y: number;
  width: number;
  height: number;
  data: FlowNodeData["data"];
  /** Owning input segment in the shared multi-segment canvas (not persisted in a segment graph). */
  segmentId?: string;
}

export type FlowEdgeKind = "high" | "low" | "analog" | "enter" | "exit" | "proportional" | "link";

export interface FlowEdge {
  id: string;
  sourceNodeId: string;
  sourcePortId: string;
  targetNodeId: string;
  targetPortId: string;
}

export interface ConditionFlowGraph {
  nodes: FlowNode[];
  edges: FlowEdge[];
}
