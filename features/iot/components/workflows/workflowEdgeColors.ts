import type { Segment } from "@/features/iot/hooks/store/types";
import type { WorkflowNode } from "./workflowTypes";

export type WorkflowSignalFamily =
  | "trigger"
  | "input"
  | "output"
  | "group"
  | "logic"
  | "timer"
  | "unknown";

export const WORKFLOW_SIGNAL_COLORS: Record<WorkflowSignalFamily, string> = {
  trigger: "#f59e0b",
  input: "#38bdf8",
  output: "#34d399",
  group: "#22d3ee",
  logic: "#a78bfa",
  timer: "#fb923c",
  unknown: "#94a3b8",
};

export const WORKFLOW_SIGNAL_LEGEND = [
  { family: "trigger", label: "محرک" },
  { family: "input", label: "ورودی" },
  { family: "output", label: "خروجی" },
  { family: "group", label: "گروه" },
  { family: "logic", label: "منطق" },
  { family: "timer", label: "تایمر" },
] as const satisfies readonly { family: WorkflowSignalFamily; label: string }[];

export function resolveWorkflowNodeSignalFamily(
  node: WorkflowNode,
  segments: readonly Segment[],
): WorkflowSignalFamily {
  switch (node.kind) {
    case "trigger_manual":
    case "trigger_schedule":
      return "trigger";
    case "group":
      return "group";
    case "logic_and":
    case "logic_or":
    case "logic_not":
      return "logic";
    case "timer":
      return "timer";
    case "segment": {
      const segment = segments.find((candidate) => candidate.id === node.segmentId);
      const type = segment?.type.trim().toLowerCase() ?? "";

      if (
        type.includes("input") ||
        type.includes("sensor") ||
        type === "pir" ||
        type === "ldr" ||
        type === "optical"
      ) {
        return "input";
      }

      if (
        type.includes("output") ||
        type === "gpio_toggle" ||
        type === "relay" ||
        type === "pwm"
      ) {
        return "output";
      }

      return "unknown";
    }
  }
}

export function resolveWorkflowNodeSignalColor(
  node: WorkflowNode,
  segments: readonly Segment[],
): string {
  return WORKFLOW_SIGNAL_COLORS[resolveWorkflowNodeSignalFamily(node, segments)];
}

export function getWorkflowEdgeGradientId(index: number): string {
  return `workflow-edge-gradient-${Math.max(0, Math.trunc(index))}`;
}
