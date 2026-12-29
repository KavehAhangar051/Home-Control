/**
 * @file features/settings/components/conditions-section/conditionFlowGraph/flowGraphAnalysis.ts
 * @description Flow graph diagnostics and port connection rules.
 */

import type {
  Segment,
} from "@/features/iot";

import {
  isAnalogInputSegment,
  isAnalogOutputSegment,
  isReadOnlyInputSegment,
} from "@/features/iot";

import type {
  ConditionFlowGraph,
  FlowEdge,
  FlowGraphDiagnostics,
  FlowOutputData,
} from "./flowGraphTypes";

export function analyzeFlowGraph(
  segment: Segment,
  graph: ConditionFlowGraph,
): FlowGraphDiagnostics {
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  const edgesBySource = new Map<string, FlowEdge[]>();
  for (const edge of graph.edges) {
    const list = edgesBySource.get(edge.sourceNodeId) ?? [];
    list.push(edge);
    edgesBySource.set(edge.sourceNodeId, list);
  }

  const inputNode = graph.nodes.find((n) => n.kind === "input");
  const reachableFromInputIds = new Set<string>();
  const completeNodeIds = new Set<string>();
  const edgeBranchById = new Map<
    string,
    {
      side?: "high" | "low";
      analogEdge?: "enter" | "exit" | "proportional";
      rangeNodeId?: string;
    }
  >();

  if (inputNode) {
    reachableFromInputIds.add(inputNode.id);
    const walk = (
      nodeId: string,
      pathNodes: string[],
      pathEdges: string[],
      branchCtx: {
        side?: "high" | "low";
        analogEdge?: "enter" | "exit" | "proportional";
        rangeNodeId?: string;
      },
    ) => {
      const node = nodeMap.get(nodeId);
      if (!node) return;
      const nextCtx =
        node.kind === "analog_range" ? { ...branchCtx, rangeNodeId: node.id } : branchCtx;

      if (node.kind === "output" || node.kind === "analog_range") {
        if (node.kind === "output") {
          for (const id of pathNodes) completeNodeIds.add(id);
        }
      }

      const outEdges = edgesBySource.get(nodeId) ?? [];
      for (const edge of outEdges) {
        let edgeCtx = nextCtx;
        if (node.kind === "input") {
          if (edge.sourcePortId === "out-high") edgeCtx = { ...nextCtx, side: "high" };
          else if (edge.sourcePortId === "out-low") edgeCtx = { ...nextCtx, side: "low" };
        } else if (node.kind === "analog_range") {
          if (edge.sourcePortId === "out-enter") edgeCtx = { ...nextCtx, analogEdge: "enter" };
          else if (edge.sourcePortId === "out-exit") edgeCtx = { ...nextCtx, analogEdge: "exit" };
          else if (edge.sourcePortId === "out-prop")
            edgeCtx = { ...nextCtx, analogEdge: "proportional" };
        }

        edgeBranchById.set(edge.id, edgeCtx);
        if (!pathNodes.includes(edge.targetNodeId)) {
          reachableFromInputIds.add(edge.targetNodeId);
          walk(
            edge.targetNodeId,
            [...pathNodes, edge.targetNodeId],
            [...pathEdges, edge.id],
            edgeCtx,
          );
        }
      }
    };

    walk(inputNode.id, [inputNode.id], [], {});
    if (completeNodeIds.size > 0) completeNodeIds.add(inputNode.id);
  }

  const unwiredNodeIds = new Set<string>();
  const danglingNodeIds = new Set<string>();
  for (const node of graph.nodes) {
    if (node.kind === "input") continue;
    if (!reachableFromInputIds.has(node.id)) {
      unwiredNodeIds.add(node.id);
    } else if (!completeNodeIds.has(node.id)) {
      danglingNodeIds.add(node.id);
    }
  }

  void segment;
  return {
    reachableFromInputIds,
    completeNodeIds,
    unwiredNodeIds,
    danglingNodeIds,
    edgeBranchById,
  };
}

export function canConnectFlowPorts(
  graph: ConditionFlowGraph,
  segment: Segment,
  sourceNodeId: string,
  sourcePortId: string,
  targetNodeId: string,
  targetPortId: string,
  allSegments: readonly Segment[] = [],
): { ok: boolean; reason?: string } {
  if (sourceNodeId === targetNodeId) {
    return { ok: false, reason: "یک گره را نمی‌توان به خودش وصل کرد." };
  }

  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  const sourceNode = nodeMap.get(sourceNodeId);
  const targetNode = nodeMap.get(targetNodeId);
  if (!sourceNode || !targetNode) {
    return { ok: false, reason: "گره مبدا یا مقصد پیدا نشد." };
  }

  if (targetNode.kind === "input") {
    return { ok: false, reason: "گره ورودی پایه در ابتدای مدار قرار دارد." };
  }

  const duplicate = graph.edges.some(
    (e) =>
      e.sourceNodeId === sourceNodeId &&
      e.sourcePortId === sourcePortId &&
      e.targetNodeId === targetNodeId &&
      e.targetPortId === targetPortId,
  );
  if (duplicate) {
    return { ok: false, reason: "این دو پورت قبلاً به هم متصل شده‌اند." };
  }

  // Cycle check: ensure source is not already reachable from target
  const adj = new Map<string, string[]>();
  for (const e of graph.edges) {
    const list = adj.get(e.sourceNodeId) ?? [];
    list.push(e.targetNodeId);
    adj.set(e.sourceNodeId, list);
  }
  const stack = [targetNodeId];
  const visited = new Set<string>();
  while (stack.length > 0) {
    const cur = stack.pop();
    if (!cur || visited.has(cur)) continue;
    if (cur === sourceNodeId) {
      return { ok: false, reason: "اتصال باعث ایجاد حلقه در مدار می‌شود." };
    }
    visited.add(cur);
    for (const nxt of adj.get(cur) ?? []) stack.push(nxt);
  }

  const isAnalog = isAnalogInputSegment(segment);

  if (sourceNode.kind === "input") {
    if (isAnalog) {
      if (targetNode.kind !== "analog_range") {
        return {
          ok: false,
          reason: "خروجی سنسور آنالوگ ابتدا باید به یک گره «بازه آستانه» متصل شود.",
        };
      }
      return { ok: true };
    }

    if (
      targetNode.kind !== "digital_state" &&
      targetNode.kind !== "timer" &&
      targetNode.kind !== "guard" &&
      targetNode.kind !== "output"
    ) {
      return { ok: false, reason: "این پورت به گره بازه آنالوگ متصل نمی‌شود." };
    }
    return { ok: true };
  }

  if (sourceNode.kind === "digital_state") {
    if (
      targetNode.kind !== "timer" &&
      targetNode.kind !== "guard" &&
      targetNode.kind !== "output"
    ) {
      return { ok: false, reason: "بعد از گره حالت محرک، تایمر، شرط کمکی یا خروجی وصل کن." };
    }
    return { ok: true };
  }

  if (sourceNode.kind === "analog_range") {
    if (sourcePortId === "out-prop") {
      if (targetNode.kind !== "output" && targetNode.kind !== "guard") {
        return { ok: false, reason: "پورت تناسب مستقیم به خروجی PWM (یا شرط کمکی) متصل می‌شود." };
      }
      if (targetNode.kind === "output") {
        const outData = targetNode.data as FlowOutputData;
        const targetSeg = allSegments.find(
          (s) =>
            s.type !== "placeholder" &&
            !isReadOnlyInputSegment(s) &&
            s.pin.trim() === outData.targetPin.trim(),
        );
        if (outData.actionKind === "http" || (targetSeg && !isAnalogOutputSegment(targetSeg))) {
          return { ok: false, reason: "پورت تناسب فقط به قطعه خروجی آنالوگ (PWM) وصل می‌شود." };
        }
      }
      return { ok: true };
    }

    if (
      targetNode.kind !== "timer" &&
      targetNode.kind !== "guard" &&
      targetNode.kind !== "output"
    ) {
      return { ok: false, reason: "خروجی بازه آستانه به تایمر، شرط کمکی یا عملیات خروجی می‌رود." };
    }
    return { ok: true };
  }

  if (sourceNode.kind === "timer" || sourceNode.kind === "guard") {
    if (
      targetNode.kind !== "timer" &&
      targetNode.kind !== "guard" &&
      targetNode.kind !== "output"
    ) {
      return { ok: false, reason: "این پورت باید به تایمر، شرط کمکی یا قطعه خروجی وصل شود." };
    }
    return { ok: true };
  }

  return { ok: false, reason: "امکان سیم‌کشی از این خروجی وجود ندارد." };
}
