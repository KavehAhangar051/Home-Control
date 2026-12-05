import type { Bench } from "tinybench";
import {
  createWorkflowConnectionValidator,
  createWorkflowGraphEvaluator,
  evaluateWorkflowGraph,
} from "@/features/iot/components/workflows/workflowGraphEvaluator";
import type {
  WorkflowDefinition,
  WorkflowEdge,
  WorkflowNode,
  WorkflowNodeKind,
} from "@/features/iot/components/workflows/workflowTypes";
import type { Segment } from "@/features/iot/hooks/store/types";

const CHAIN_COUNT = 12;
const OUTPUT_PINS = ["2", "4", "5", "12", "13", "14", "15", "16", "17", "18", "19", "21"];
const INPUT_PINS = ["32", "33", "34", "35", "36", "39"];

function makeNode(
  id: string,
  kind: WorkflowNodeKind,
  extra: Partial<WorkflowNode> = {},
): WorkflowNode {
  return { id, kind, x: 0, y: 0, width: 160, height: 80, zIndex: 0, label: id, ...extra };
}

function makeSegment(id: string, pin: string, type: string): Segment {
  return { id, pin, type, title: id, group: "bench" };
}

/**
 * Builds a workflow with CHAIN_COUNT independent rule chains:
 * (schedule | manual) -> OR(input sensor) -> AND -> NOT -> timer -> output segment / group.
 */
function buildWorkflow(): { workflow: WorkflowDefinition; segments: Segment[] } {
  const nodes: WorkflowNode[] = [];
  const edges: WorkflowEdge[] = [];
  const segments: Segment[] = [];

  for (let i = 0; i < OUTPUT_PINS.length; i++) {
    segments.push(makeSegment(`out-${i}`, OUTPUT_PINS[i], "digital_output"));
  }

  for (let i = 0; i < INPUT_PINS.length; i++) {
    segments.push(makeSegment(`in-${i}`, INPUT_PINS[i], "digital_input"));
  }

  const connect = (sourceId: string, targetId: string) => {
    edges.push({ id: `${sourceId}->${targetId}`, sourceId, targetId });
  };

  for (let c = 0; c < CHAIN_COUNT; c++) {
    const schedule = `schedule-${c}`;
    const manual = `manual-${c}`;
    const sensor = `sensor-${c}`;
    const or = `or-${c}`;
    const and = `and-${c}`;
    const not = `not-${c}`;
    const timer = `timer-${c}`;
    const output = `output-${c}`;
    const group = `group-${c}`;

    nodes.push(
      makeNode(schedule, "trigger_schedule", {
        scheduleTime: `${c + 6}:30`,
        scheduleDays: [1, 3, 5],
      }),
      makeNode(manual, "trigger_manual"),
      makeNode(sensor, "segment", {
        segmentId: `in-${c % INPUT_PINS.length}`,
        actionMode: "condition_only",
      }),
      makeNode(or, "logic_or"),
      makeNode(and, "logic_and"),
      makeNode(not, "logic_not"),
      makeNode(timer, "timer", { timerSeconds: 30, timerMode: "delay" }),
      makeNode(output, "segment", {
        segmentId: `out-${c}`,
        actionMode: c % 3 === 0 ? "toggle" : c % 3 === 1 ? "turn_on" : "turn_off",
      }),
      makeNode(group, "group", {
        memberSegmentIds: [
          `out-${c}`,
          `out-${(c + 1) % CHAIN_COUNT}`,
          `out-${(c + 2) % CHAIN_COUNT}`,
        ],
        groupEvalMode: c % 2 === 0 ? "any_on" : "all_on",
        actionMode: "turn_on",
      }),
    );

    connect(schedule, or);
    connect(manual, or);
    connect(or, and);
    connect(sensor, and);
    connect(sensor, not);
    connect(not, timer);
    connect(and, output);
    connect(timer, group);
  }

  return {
    workflow: {
      id: "bench-workflow",
      name: "bench",
      enabled: true,
      nodes,
      edges,
      viewport: { x: 0, y: 0, zoom: 1 },
      updatedAt: 0,
    },
    segments,
  };
}

const { workflow, segments } = buildWorkflow();

const pinsState: Record<string, boolean> = {};

for (let i = 0; i < OUTPUT_PINS.length; i++) pinsState[OUTPUT_PINS[i]] = i % 2 === 0;

for (let i = 0; i < INPUT_PINS.length; i++) pinsState[INPUT_PINS[i]] = i % 3 !== 0;

const manualPulseNodeIds = new Set(["manual-0", "manual-4", "manual-8"]);
const timerOutputs = new Map([
  ["timer-1", true],
  ["timer-5", true],
]);
// Monday 08:30 matches the schedule trigger of chain 2.
const nowDate = new Date(2026, 0, 5, 8, 30);

const evaluate = createWorkflowGraphEvaluator(workflow.nodes, workflow.edges, segments);

export function registerWorkflowGraphBenchmarks(bench: Bench): void {
  bench
    .add("workflow graph: live evaluation with compiled evaluator (108 nodes)", () => {
      evaluate({ pinsState, manualPulseNodeIds, timerOutputs, nowDate });
    })
    .add("workflow graph: evaluateWorkflowGraph one-shot (108 nodes)", () => {
      evaluateWorkflowGraph({
        workflow,
        segments,
        pinsState,
        manualPulseNodeIds,
        timerOutputs,
        nowDate,
      });
    })
    .add("workflow graph: connection validation sweep from one source", () => {
      const canConnect = createWorkflowConnectionValidator(workflow.edges, workflow.nodes, "or-0");

      for (let i = 0; i < workflow.nodes.length; i++) {
        canConnect(workflow.nodes[i].id);
      }
    });
}
