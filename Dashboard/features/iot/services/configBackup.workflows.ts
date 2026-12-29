import type {
  WorkflowDefinition,
  WorkflowEdge,
  WorkflowNode,
  WorkflowStudioState,
} from "@/features/iot/components/workflows/workflowTypes";
import { isJsonBoolean, isJsonNumber, isJsonObject, isJsonString } from "@/lib/json";

const WORKFLOW_NODE_KINDS = new Set<string>([
  "trigger_manual",
  "trigger_schedule",
  "segment",
  "group",
  "logic_and",
  "logic_or",
  "logic_not",
  "timer",
]);

const WORKFLOW_ACTION_MODES = new Set<string>(["condition_only", "turn_on", "turn_off", "toggle"]);

const WORKFLOW_GROUP_EVAL_MODES = new Set<string>(["any_on", "all_on"]);
const WORKFLOW_TIMER_MODES = new Set<string>(["delay", "hold"]);

function isWorkflowNode(value: unknown): value is WorkflowNode {
  if (!isJsonObject(value)) return false;

  return (
    isJsonString(value["id"]) &&
    isJsonString(value["kind"]) &&
    WORKFLOW_NODE_KINDS.has(value["kind"]) &&
    isJsonNumber(value["x"]) &&
    isJsonNumber(value["y"]) &&
    isJsonNumber(value["width"]) &&
    isJsonNumber(value["height"]) &&
    isJsonNumber(value["zIndex"]) &&
    isJsonString(value["label"]) &&
    (!("segmentId" in value) || isJsonString(value["segmentId"])) &&
    (!("actionMode" in value) ||
      (isJsonString(value["actionMode"]) && WORKFLOW_ACTION_MODES.has(value["actionMode"]))) &&
    (!("groupName" in value) || isJsonString(value["groupName"])) &&
    (!("isCustomGroup" in value) || isJsonBoolean(value["isCustomGroup"])) &&
    (!("memberSegmentIds" in value) ||
      (Array.isArray(value["memberSegmentIds"]) &&
        value["memberSegmentIds"].every((item) => isJsonString(item)))) &&
    (!("groupEvalMode" in value) ||
      (isJsonString(value["groupEvalMode"]) && WORKFLOW_GROUP_EVAL_MODES.has(value["groupEvalMode"]))) &&
    (!("timerSeconds" in value) || isJsonNumber(value["timerSeconds"])) &&
    (!("timerMode" in value) ||
      (isJsonString(value["timerMode"]) && WORKFLOW_TIMER_MODES.has(value["timerMode"]))) &&
    (!("scheduleTime" in value) || isJsonString(value["scheduleTime"])) &&
    (!("scheduleDays" in value) ||
      (Array.isArray(value["scheduleDays"]) &&
        value["scheduleDays"].every((day) => isJsonNumber(day)))) &&
    (!("inputCount" in value) || isJsonNumber(value["inputCount"])) &&
    (!("parentGroupId" in value) || isJsonString(value["parentGroupId"]))
  );
}

function isWorkflowEdge(value: unknown): value is WorkflowEdge {
  if (!isJsonObject(value)) return false;

  return (
    isJsonString(value["id"]) &&
    isJsonString(value["sourceId"]) &&
    isJsonString(value["targetId"]) &&
    (!("targetPortIndex" in value) || isJsonNumber(value["targetPortIndex"]))
  );
}

function isWorkflowDefinition(value: unknown): value is WorkflowDefinition {
  if (!isJsonObject(value) || !isJsonObject(value["viewport"])) return false;

  return (
    isJsonString(value["id"]) &&
    isJsonString(value["name"]) &&
    isJsonBoolean(value["enabled"]) &&
    Array.isArray(value["nodes"]) &&
    value["nodes"].every(isWorkflowNode) &&
    Array.isArray(value["edges"]) &&
    value["edges"].every(isWorkflowEdge) &&
    isJsonNumber(value["viewport"]["x"]) &&
    isJsonNumber(value["viewport"]["y"]) &&
    isJsonNumber(value["viewport"]["zoom"]) &&
    isJsonNumber(value["updatedAt"])
  );
}

export function isWorkflowStudioState(value: unknown): value is WorkflowStudioState {
  if (!isJsonObject(value)) return false;

  return (
    Array.isArray(value["workflows"]) &&
    value["workflows"].every(isWorkflowDefinition) &&
    (isJsonString(value["activeWorkflowId"]) || value["activeWorkflowId"] === null)
  );
}
