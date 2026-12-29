/**
 * @file features/iot/components/workflows/workflowGraphEvaluator.ts
 * @description Public entry point for workflow connection validation and graph evaluation.
 */

import type { Segment } from "@/features/iot/hooks/store/types";
import { compileWorkflowGraph } from "./workflowGraphEvaluator/workflowGraphCompiler";
import { runWorkflowEvaluation } from "./workflowGraphEvaluator/workflowGraphRunner";
import type {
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
 * Computes all ancestors of `sourceId` once via reverse BFS so every `canConnect(targetId)`
 * query runs in O(1) with zero per-call allocations or graph traversals.
 */
export function createWorkflowConnectionValidator(
  edges: WorkflowEdge[],
  nodes: WorkflowNode[],
  sourceId: string,
): (targetId: string) => boolean {
  if (!sourceId) {
    return () => false;
  }

  const incomingByNode = new Map<string, string[]>();
  const blockedTargets = new Set<string>();
  blockedTargets.add(sourceId);

  for (let i = 0; i < edges.length; i++) {
    const edge = edges[i];
    if (!edge) continue;
    const incoming = incomingByNode.get(edge.targetId);

    if (incoming) incoming.push(edge.sourceId);
    else incomingByNode.set(edge.targetId, [edge.sourceId]);

    if (edge.sourceId === sourceId) {
      blockedTargets.add(edge.targetId);
    }
  }

  // Reverse BFS from sourceId marks every node that already has a directed path to sourceId.
  const queue: string[] = [sourceId];
  const visitedAncestors = new Set<string>();
  visitedAncestors.add(sourceId);
  let head = 0;

  while (head < queue.length) {
    const currentId = queue[head++];
    if (currentId === undefined) continue;
    const incoming = incomingByNode.get(currentId);

    if (!incoming) continue;

    for (let i = 0; i < incoming.length; i++) {
      const prevId = incoming[i];

      if (prevId === undefined || visitedAncestors.has(prevId)) continue;
      visitedAncestors.add(prevId);
      blockedTargets.add(prevId);
      queue.push(prevId);
    }
  }

  const validTargets = new Set<string>();

  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];

    if (!node || !node.id || isTriggerWorkflowNodeKind(node.kind) || blockedTargets.has(node.id)) {
      continue;
    }

    validTargets.add(node.id);
  }

  return (targetId: string): boolean => {
    return targetId.length > 0 && validTargets.has(targetId);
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
  analogInputPercent?: Record<string, number>;
  analogInputRaw?: Record<string, number>;
  previousConditionMatches?: ReadonlyMap<string, boolean>;
  manualPulseNodeIds?: Set<string>;
  timerOutputs?: Map<string, boolean>;
  nowDate?: Date;
}

export interface EvaluateWorkflowOptions extends WorkflowGraphEvaluationInput {
  workflow: WorkflowDefinition;
  segments: Segment[];
}

/**
 * Compiles the immutable graph and segment indexes once for repeated live evaluations.
 * Recreate this evaluator only when workflow topology or segment metadata changes.
 */
export function createWorkflowGraphEvaluator(
  nodes: WorkflowNode[],
  edges: WorkflowEdge[],
  segments: Segment[],
): (input: WorkflowGraphEvaluationInput) => WorkflowEvaluationSummary {
  const compiledGraph = compileWorkflowGraph(nodes, edges, segments);
  // Reusable per-evaluator traversal buffer (zero GC per tick).
  const nodeState = new Int8Array(compiledGraph.nodeCount);

  return (input) => runWorkflowEvaluation(compiledGraph, nodeState, input);
}

export function evaluateWorkflowGraph(options: EvaluateWorkflowOptions): WorkflowEvaluationSummary {
  return createWorkflowGraphEvaluator(
    options.workflow.nodes,
    options.workflow.edges,
    options.segments,
  )(options);
}
