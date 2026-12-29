import type { MacroNumericOperator } from "@/features/iot/services/config/types";

export type WorkflowNodeKind =
  | "trigger_manual"
  | "trigger_schedule"
  | "segment"
  | "group"
  | "logic_and"
  | "logic_or"
  | "logic_not"
  | "timer";

export type WorkflowActionMode = "condition_only" | "turn_on" | "turn_off" | "toggle";

export type WorkflowGroupEvalMode = "any_on" | "all_on";

export type WorkflowTimerMode = "delay" | "hold";

export type WorkflowConditionOutput = "level" | "enter" | "exit" | "change";

export interface WorkflowTimeWindow {
  startTime: string;
  endTime: string;
  timeZone: string;
  mode: "inside" | "outside";
  days?: number[];
}

export interface WorkflowAdcGuard {
  operator: MacroNumericOperator;
  value: number;
  maxValue?: number;
  unit: "percent" | "raw";
  resolution: number;
}

export interface WorkflowNode {
  id: string;
  kind: WorkflowNodeKind;
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
  label: string;
  segmentId?: string;
  digitalInputExpectedState?: boolean | undefined;
  digitalOutputExpectedState?: boolean | undefined;
  adcGuard?: WorkflowAdcGuard | undefined;
  conditionOutput?: WorkflowConditionOutput;
  timeWindow?: WorkflowTimeWindow;
  analogInputCondition?:
    | ({ hysteresis?: number } & (
        | { operator: "gte" | "lte"; percent: number }
        | { operator: "between"; minPercent: number; maxPercent: number }
        | { operator: "between_raw"; minValue: number; maxValue: number; resolution: number }
      ))
    | undefined;
  actionMode?: WorkflowActionMode;
  groupName?: string;
  isCustomGroup?: boolean;
  memberSegmentIds?: string[];
  groupEvalMode?: WorkflowGroupEvalMode;
  timerSeconds?: number;
  timerMode?: WorkflowTimerMode;
  scheduleTime?: string;
  scheduleDays?: number[];
  inputCount?: number;
  parentGroupId?: string;
}

export interface WorkflowEdge {
  id: string;
  sourceId: string;
  targetId: string;
  targetPortIndex?: number;
}

export interface WorkflowViewport {
  x: number;
  y: number;
  zoom: number;
}

export interface WorkflowDefinition {
  id: string;
  name: string;
  enabled: boolean;
  copiedInputRuleId?: string;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  viewport: WorkflowViewport;
  updatedAt: number;
}

export interface WorkflowActionDispatch {
  nodeId: string;
  targetPin: string;
  actionMode: WorkflowActionMode;
  actionOn: boolean;
}

export interface WorkflowEvaluationSummary {
  nodeOutputs: Map<string, boolean>;
  conditionMatches?: ReadonlyMap<string, boolean>;
  hasConditionPulse?: boolean;
  activeEdgeIds: Set<string>;
  pendingActions: WorkflowActionDispatch[];
  triggeredTimerIds: string[];
}

export interface WorkflowStudioState {
  workflows: WorkflowDefinition[];
  activeWorkflowId: string | null;
}

export interface WorkflowPaletteDragPayload {
  kind: WorkflowNodeKind;
  isTimeWindow?: boolean;
  segmentId?: string;
  groupName?: string;
  isCustomGroup?: boolean;
}

export interface WorkflowGraphEvaluationInput {
  pinsState: Record<string, boolean>;
  analogInputPercent?: Record<string, number> | undefined;
  analogInputRaw?: Record<string, number> | undefined;
  previousConditionMatches?: ReadonlyMap<string, boolean> | undefined;
  manualPulseNodeIds?: Set<string> | undefined;
  timerOutputs?: Map<string, boolean> | undefined;
  nowDate?: Date | undefined;
}
