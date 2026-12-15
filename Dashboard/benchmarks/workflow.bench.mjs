import {
  createWorkflowConnectionValidator,
  createWorkflowGraphEvaluator,
  evaluateWorkflowGraph,
} from "../features/iot/components/workflows/workflowGraphEvaluator.ts";
import { scheduleUnlatchedTimers } from "../features/iot/components/workflows/workflowRuntimeHelpers.ts";
import { buildPinsState, buildSegments } from "./fixtures.mjs";

const node = (id, kind, extra = {}) => ({
  id,
  kind,
  x: 0,
  y: 0,
  width: 160,
  height: 80,
  zIndex: 0,
  label: id,
  ...extra,
});

function scheduleTimersWithPerCallNodeMap(
  triggeredTimerIds,
  nodes,
  latchedTimerInputs,
  scheduleTimeout,
  startTimerNode,
) {
  if (triggeredTimerIds.length === 0) return;

  const nodeById = new Map();

  for (let i = 0; i < nodes.length; i++) {
    nodeById.set(nodes[i].id, nodes[i]);
  }

  for (let i = 0; i < triggeredTimerIds.length; i++) {
    const timerNodeId = triggeredTimerIds[i];

    if (latchedTimerInputs.has(timerNodeId)) continue;

    const timerNode = nodeById.get(timerNodeId);

    if (timerNode) {
      latchedTimerInputs.add(timerNodeId);
      scheduleTimeout(() => startTimerNode(timerNode), 0);
    }
  }
}

/**
 * Layered automation graph: triggers -> AND/OR/NOT gates -> timers -> segment and group actions,
 * plus input segments feeding the gates as conditions. Roughly 90 nodes and 120 wires.
 */
function buildWorkflow(segments) {
  const nodes = [];
  const edges = [];
  let edgeId = 0;
  const wire = (sourceId, targetId, targetPortIndex = 0) => {
    edges.push({ id: `e-${edgeId++}`, sourceId, targetId, targetPortIndex });
  };

  const conditionSegments = segments.filter((s) => s.type === "input" || s.type === "analog_input");
  const actionSegments = segments.filter((s) => s.type !== "input" && s.type !== "analog_input");

  for (let i = 0; i < 8; i++) {
    nodes.push(
      i % 2 === 0
        ? node(`trig-${i}`, "trigger_manual")
        : node(`trig-${i}`, "trigger_schedule", {
            scheduleTime: "07:30",
            scheduleDays: [0, 1, 2, 3, 4],
          }),
    );
  }

  for (let i = 0; i < conditionSegments.length; i++) {
    nodes.push(
      node(`cond-${i}`, "segment", {
        segmentId: conditionSegments[i].id,
        actionMode: "condition_only",
      }),
    );
  }

  const gateKinds = ["logic_and", "logic_or", "logic_not"];

  for (let i = 0; i < 24; i++) {
    const id = `gate-${i}`;
    const kind = gateKinds[i % gateKinds.length];
    nodes.push(node(id, kind, { inputCount: kind === "logic_not" ? 1 : 2 }));
    wire(`trig-${i % 8}`, id, 0);

    if (kind !== "logic_not") {
      wire(i < 12 ? `cond-${i % conditionSegments.length}` : `gate-${i - 12}`, id, 1);
    }
  }

  for (let i = 0; i < 8; i++) {
    const id = `timer-${i}`;
    nodes.push(node(id, "timer", { timerSeconds: 30, timerMode: i % 2 === 0 ? "delay" : "hold" }));
    wire(`gate-${16 + i}`, id);
  }

  const actionModes = ["turn_on", "turn_off", "toggle"];

  for (let i = 0; i < actionSegments.length; i++) {
    const id = `act-${i}`;
    nodes.push(
      node(id, "segment", { segmentId: actionSegments[i].id, actionMode: actionModes[i % 3] }),
    );
    wire(i % 2 === 0 ? `gate-${i % 24}` : `timer-${i % 8}`, id);
  }

  const groups = new Map();

  for (const segment of segments) {
    const members = groups.get(segment.group) ?? [];
    members.push(segment.id);
    groups.set(segment.group, members);
  }

  let groupIndex = 0;

  for (const [groupName, memberSegmentIds] of groups) {
    const id = `group-${groupIndex}`;
    nodes.push(
      node(id, "group", {
        groupName,
        memberSegmentIds,
        actionMode: groupIndex % 2 === 0 ? "turn_on" : "condition_only",
        groupEvalMode: groupIndex % 2 === 0 ? "any_on" : "all_on",
      }),
    );
    wire(`gate-${groupIndex * 2}`, id);
    wire(`timer-${groupIndex}`, id);
    groupIndex++;
  }

  return { nodes, edges };
}

export function registerWorkflowBenchmarks(bench) {
  const segments = buildSegments();
  const pinsState = buildPinsState(segments);
  const { nodes, edges } = buildWorkflow(segments);
  const workflow = {
    id: "wf",
    name: "bench",
    enabled: true,
    nodes,
    edges,
    viewport: { x: 0, y: 0, zoom: 1 },
    updatedAt: 0,
  };
  const manualPulseNodeIds = new Set(["trig-0", "trig-2"]);
  const timerOutputs = new Map([
    ["timer-1", true],
    ["timer-4", true],
  ]);
  const nowDate = new Date(2026, 0, 5, 7, 30);
  const evaluate = createWorkflowGraphEvaluator(nodes, edges, segments);
  const input = { pinsState, manualPulseNodeIds, timerOutputs, nowDate };
  const triggeredTimerIds = ["timer-0", "timer-1", "timer-2", "timer-3"];
  const latchedTimers = new Set(triggeredTimerIds);
  const newlyTriggeredTimers = new Set();
  let timerCallbacksRun = 0;
  const scheduleTimer = (callback) => {
    callback();
  };
  const startTimer = () => {
    timerCallbacksRun += 1;
  };

  bench
    .add("workflow timers: build node map for latched inputs (baseline)", () => {
      scheduleTimersWithPerCallNodeMap(
        triggeredTimerIds,
        nodes,
        latchedTimers,
        scheduleTimer,
        startTimer,
      );
      return timerCallbacksRun;
    })
    .add("workflow timers: skip map for latched inputs", () => {
      scheduleUnlatchedTimers(triggeredTimerIds, nodes, latchedTimers, scheduleTimer, startTimer);
      return timerCallbacksRun;
    })
    .add("workflow timers: schedule new inputs (baseline)", () => {
      newlyTriggeredTimers.clear();
      scheduleTimersWithPerCallNodeMap(
        triggeredTimerIds,
        nodes,
        newlyTriggeredTimers,
        scheduleTimer,
        startTimer,
      );
      return timerCallbacksRun;
    })
    .add("workflow timers: schedule new inputs", () => {
      newlyTriggeredTimers.clear();
      scheduleUnlatchedTimers(
        triggeredTimerIds,
        nodes,
        newlyTriggeredTimers,
        scheduleTimer,
        startTimer,
      );
      return timerCallbacksRun;
    })
    .add("workflow: evaluate live tick (precompiled graph)", () => evaluate(input))
    .add("workflow: compile and evaluate graph", () =>
      evaluateWorkflowGraph({ workflow, segments, ...input }),
    )
    .add("workflow: validate wire drag against every node", () => {
      const canConnect = createWorkflowConnectionValidator(edges, nodes, "trig-0");
      let validTargets = 0;

      for (let i = 0; i < nodes.length; i++) {
        if (canConnect(nodes[i].id)) validTargets++;
      }

      return validTargets;
    });
}
