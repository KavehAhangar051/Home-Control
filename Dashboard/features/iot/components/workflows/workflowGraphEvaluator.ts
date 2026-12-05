import type { Segment } from "@/features/iot/hooks/store/types";
import { isReadOnlyInputSegment } from "@/features/iot/utils/analogInput";
import type {
  WorkflowActionDispatch,
  WorkflowDefinition,
  WorkflowEdge,
  WorkflowEvaluationSummary,
  WorkflowNode,
} from "./workflowTypes";

export function isTriggerWorkflowNodeKind(kind: WorkflowNode["kind"]): boolean {
  return kind === "trigger_manual" || kind === "trigger_schedule";
}

/**
 * Creates a validator for repeated candidate checks against one unchanged workflow graph.
 * Adjacency and target lookups are built once; the traversal buffers are reused per candidate.
 */
export function createWorkflowConnectionValidator(
  edges: WorkflowEdge[],
  nodes: WorkflowNode[],
  sourceId: string,
): (targetId: string) => boolean {
  const nodeById = new Map<string, WorkflowNode>();

  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    nodeById.set(node.id, node);
  }

  const outgoingByNode = new Map<string, string[]>();
  const sourceTargets = new Set<string>();

  for (let i = 0; i < edges.length; i++) {
    const edge = edges[i];
    const outgoing = outgoingByNode.get(edge.sourceId);

    if (outgoing) outgoing.push(edge.targetId);
    else outgoingByNode.set(edge.sourceId, [edge.targetId]);

    if (edge.sourceId === sourceId) sourceTargets.add(edge.targetId);
  }

  const visited = new Set<string>();
  const queue: string[] = [];

  return (targetId: string): boolean => {
    if (!sourceId || !targetId || sourceId === targetId) return false;

    const targetNode = nodeById.get(targetId);

    if (!targetNode || isTriggerWorkflowNodeKind(targetNode.kind)) return false;

    if (sourceTargets.has(targetId)) return false;

    visited.clear();
    queue.length = 0;
    visited.add(targetId);
    queue.push(targetId);

    let head = 0;

    while (head < queue.length) {
      const currentId = queue[head++];

      if (currentId === sourceId) return false;

      const outgoing = outgoingByNode.get(currentId);

      if (!outgoing) continue;

      for (let i = 0; i < outgoing.length; i++) {
        const nextId = outgoing[i];

        if (visited.has(nextId)) continue;
        visited.add(nextId);
        queue.push(nextId);
      }
    }

    return true;
  };
}

/**
 * Checks whether wiring sourceId -> targetId is valid (blocks self-loops, duplicates, and directed cycles).
 */
export function canConnectWorkflowPorts(
  edges: WorkflowEdge[],
  nodes: WorkflowNode[],
  sourceId: string,
  targetId: string,
): boolean {
  return createWorkflowConnectionValidator(edges, nodes, sourceId)(targetId);
}

export interface WorkflowGraphEvaluationInput {
  pinsState: Record<string, boolean>;
  manualPulseNodeIds?: Set<string>;
  timerOutputs?: Map<string, boolean>;
  nowDate?: Date;
}

export interface EvaluateWorkflowOptions extends WorkflowGraphEvaluationInput {
  workflow: WorkflowDefinition;
  segments: Segment[];
}

function isScheduleTriggerActive(node: WorkflowNode, nowDate: Date): boolean {
  const scheduleTime = node.scheduleTime;

  if (!scheduleTime) return false;

  const colonIdx = scheduleTime.indexOf(":");

  if (
    colonIdx <= 0 ||
    colonIdx === scheduleTime.length - 1 ||
    scheduleTime.indexOf(":", colonIdx + 1) !== -1
  ) {
    return false;
  }

  const targetHour = Number(scheduleTime.slice(0, colonIdx));
  const targetMinute = Number(scheduleTime.slice(colonIdx + 1));

  if (!Number.isFinite(targetHour) || !Number.isFinite(targetMinute)) return false;

  const scheduleDays = node.scheduleDays;

  const dayMatch =
    !scheduleDays || scheduleDays.length === 0 || scheduleDays.includes(nowDate.getDay());

  return dayMatch && nowDate.getHours() === targetHour && nowDate.getMinutes() === targetMinute;
}

function buildNodeLookupMap(nodes: WorkflowNode[]): Map<string, WorkflowNode> {
  const nodeMap = new Map<string, WorkflowNode>();

  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    nodeMap.set(node.id, node);
  }

  return nodeMap;
}

function buildSegmentLookupMap(segments: Segment[]): Map<string, Segment> {
  const segmentMap = new Map<string, Segment>();

  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];
    segmentMap.set(segment.id, segment);
  }

  return segmentMap;
}

function buildIncomingEdgesMap(edges: WorkflowEdge[]): Map<string, WorkflowEdge[]> {
  const incomingEdgesByNode = new Map<string, WorkflowEdge[]>();

  for (let i = 0; i < edges.length; i++) {
    const edge = edges[i];
    const list = incomingEdgesByNode.get(edge.targetId);

    if (list) {
      list.push(edge);
    } else {
      incomingEdgesByNode.set(edge.targetId, [edge]);
    }
  }

  return incomingEdgesByNode;
}

const SIGNAL_HAS_INCOMING = 1 << 0;
const SIGNAL_ANY_INCOMING_TRUE = 1 << 1;
const SIGNAL_ALL_INCOMING_TRUE = 1 << 2;
const SIGNAL_FIRST_INCOMING_TRUE = 1 << 3;

function evaluateIncomingSignals(
  incomingEdges: WorkflowEdge[] | undefined,
  evalNode: (nodeId: string) => boolean,
): number {
  const incomingLen = incomingEdges ? incomingEdges.length : 0;
  let flags = incomingLen > 0 ? SIGNAL_HAS_INCOMING | SIGNAL_ALL_INCOMING_TRUE : 0;

  if (incomingEdges) {
    for (let i = 0; i < incomingLen; i++) {
      const value = evalNode(incomingEdges[i].sourceId);

      if (i === 0 && value) flags |= SIGNAL_FIRST_INCOMING_TRUE;

      if (value) {
        flags |= SIGNAL_ANY_INCOMING_TRUE;
      } else {
        flags &= ~SIGNAL_ALL_INCOMING_TRUE;
      }
    }
  }

  return flags;
}

function evaluateSegmentNode(
  node: WorkflowNode,
  hasIncoming: boolean,
  anyIncomingTrue: boolean,
  segmentMap: Map<string, Segment>,
  pinsState: Record<string, boolean>,
  pendingActionMap: Map<string, WorkflowActionDispatch>,
): boolean {
  const segment = node.segmentId ? segmentMap.get(node.segmentId) : undefined;
  const currentPinState = Boolean(segment?.pin && pinsState[segment.pin]);
  const mode = node.actionMode ?? "turn_on";

  if (
    hasIncoming &&
    anyIncomingTrue &&
    mode !== "condition_only" &&
    segment?.pin &&
    !isReadOnlyInputSegment(segment)
  ) {
    const desired = mode === "turn_off" ? false : mode === "toggle" ? !currentPinState : true;

    pendingActionMap.set(`${node.id}:${segment.pin}`, {
      nodeId: node.id,
      targetPin: segment.pin,
      actionMode: mode,
      actionOn: desired,
    });

    return mode === "toggle" ? currentPinState : desired;
  }

  return currentPinState;
}

function evaluateGroupNode(
  node: WorkflowNode,
  hasIncoming: boolean,
  anyIncomingTrue: boolean,
  segmentMap: Map<string, Segment>,
  pinsState: Record<string, boolean>,
  pendingActionMap: Map<string, WorkflowActionDispatch>,
): boolean {
  const memberIds = node.memberSegmentIds;
  const memberLen = memberIds ? memberIds.length : 0;
  const mode = node.actionMode ?? "turn_on";

  const shouldDispatch =
    hasIncoming && anyIncomingTrue && mode !== "condition_only";

  const desired = mode !== "turn_off";
  let validMemberCount = 0;
  let anyMemberOn = false;
  let allMembersOn = true;

  if (memberIds) {
    for (let i = 0; i < memberLen; i++) {
      const matched = segmentMap.get(memberIds[i]);

      if (!matched || matched.type === "placeholder") continue;

      validMemberCount++;

      if (shouldDispatch) {
        if (matched.pin && !isReadOnlyInputSegment(matched)) {
          pendingActionMap.set(`${node.id}:${matched.pin}`, {
            nodeId: node.id,
            targetPin: matched.pin,
            actionMode: mode,
            actionOn: desired,
          });
        }
      } else {
        const isPinOn = Boolean(matched.pin && pinsState[matched.pin]);

        if (isPinOn) {
          anyMemberOn = true;
        } else {
          allMembersOn = false;
        }
      }
    }
  }

  if (shouldDispatch) {
    return validMemberCount > 0 ? desired : false;
  }

  if (validMemberCount === 0) {
    return false;
  }

  return node.groupEvalMode === "all_on" ? allMembersOn : anyMemberOn;
}

function collectActiveEdgeIds(
  edges: WorkflowEdge[],
  nodeOutputs: Map<string, boolean>,
): Set<string> {
  const activeEdgeIds = new Set<string>();

  for (let i = 0; i < edges.length; i++) {
    const edge = edges[i];

    if (nodeOutputs.get(edge.sourceId)) {
      activeEdgeIds.add(edge.id);
    }
  }

  return activeEdgeIds;
}

/**
 * Deterministically evaluates the directed workflow graph with cycle protection,
 * computing live output signals for every node, active wires, timers to trigger, and pin actions.
 */
/**
 * Compiles the immutable graph and segment indexes once for repeated live evaluations.
 * Recreate this evaluator only when workflow topology or segment metadata changes.
 */
export function createWorkflowGraphEvaluator(
  nodes: WorkflowNode[],
  edges: WorkflowEdge[],
  segments: Segment[],
): (input: WorkflowGraphEvaluationInput) => WorkflowEvaluationSummary {
  const nodeMap = buildNodeLookupMap(nodes);
  const segmentMap = buildSegmentLookupMap(segments);
  const incomingEdgesByNode = buildIncomingEdgesMap(edges);

  return ({
    pinsState,
    manualPulseNodeIds,
    timerOutputs,
    nowDate = new Date(),
  }: WorkflowGraphEvaluationInput): WorkflowEvaluationSummary => {
    const nodeOutputs = new Map<string, boolean>();
    const visiting = new Set<string>();
    const triggeredTimerIds: string[] = [];
    const pendingActionMap = new Map<string, WorkflowActionDispatch>();

    const evalNode = (nodeId: string): boolean => {
      const cached = nodeOutputs.get(nodeId);

      if (cached !== undefined) return cached;

      if (visiting.has(nodeId)) return false;

      const node = nodeMap.get(nodeId);

      if (!node) return false;

      visiting.add(nodeId);
      const signals = evaluateIncomingSignals(incomingEdgesByNode.get(nodeId), evalNode);
      const hasIncoming = (signals & SIGNAL_HAS_INCOMING) !== 0;
      const anyIncomingTrue = (signals & SIGNAL_ANY_INCOMING_TRUE) !== 0;
      let output = false;

      switch (node.kind) {
        case "trigger_manual":
          output = Boolean(manualPulseNodeIds?.has(node.id));
          break;
        case "trigger_schedule":
          output =
            Boolean(manualPulseNodeIds?.has(node.id)) || isScheduleTriggerActive(node, nowDate);
          break;
        case "logic_and":
          output = (signals & SIGNAL_ALL_INCOMING_TRUE) !== 0;
          break;
        case "logic_or":
          output = anyIncomingTrue;
          break;
        case "logic_not":
          output = hasIncoming && (signals & SIGNAL_FIRST_INCOMING_TRUE) === 0;
          break;
        case "timer":
          if (anyIncomingTrue) {
            triggeredTimerIds.push(node.id);
          }

          output = Boolean(timerOutputs?.get(node.id));
          break;
        case "segment":
          output = evaluateSegmentNode(
            node,
            hasIncoming,
            anyIncomingTrue,
            segmentMap,
            pinsState,
            pendingActionMap,
          );
          break;
        case "group":
          output = evaluateGroupNode(
            node,
            hasIncoming,
            anyIncomingTrue,
            segmentMap,
            pinsState,
            pendingActionMap,
          );
          break;
      }

      visiting.delete(nodeId);
      nodeOutputs.set(nodeId, output);

      return output;
    };

    for (let i = 0; i < nodes.length; i++) {
      evalNode(nodes[i].id);
    }

    return {
      nodeOutputs,
      activeEdgeIds: collectActiveEdgeIds(edges, nodeOutputs),
      pendingActions: Array.from(pendingActionMap.values()),
      triggeredTimerIds,
    };
  };
}

export function evaluateWorkflowGraph(options: EvaluateWorkflowOptions): WorkflowEvaluationSummary {
  return createWorkflowGraphEvaluator(
    options.workflow.nodes,
    options.workflow.edges,
    options.segments,
  )(options);
}
