/**
 * @file features/settings/components/conditions-section/conditionFlowGraph/flowGraphNodes.ts
 * @description Node cloning, geometry, ports and graph composition helpers.
 */

import type {
  Segment,
  SegmentRule,
} from "@/features/iot";

import type {
  ConditionFlowGraph,
  FlowAnalogRangeData,
  FlowEdge,
  FlowNode,
  FlowNodeKind,
  FlowPort,
} from "./flowGraphTypes";

export function composeConditionFlowGraphs(
  entries: readonly { segment: Segment; graph: ConditionFlowGraph }[],
): ConditionFlowGraph {
  const nodes: FlowNode[] = [];
  const edges: FlowEdge[] = [];
  let cursorY = 36;

  for (const { segment, graph } of entries) {
    if (graph.nodes.length === 0) continue;
    const minY = Math.min(...graph.nodes.map((node) => node.y));
    const maxY = Math.max(...graph.nodes.map((node) => node.y + node.height));
    const offsetY = cursorY - minY;
    const prefix = `${segment.id}::`;

    for (const node of graph.nodes) {
      nodes.push({
        ...node,
        id: `${prefix}${node.id}`,
        segmentId: segment.id,
        y: node.y + offsetY,
      });
    }

    for (const edge of graph.edges) {
      edges.push({
        ...edge,
        id: `${prefix}${edge.id}`,
        sourceNodeId: `${prefix}${edge.sourceNodeId}`,
        targetNodeId: `${prefix}${edge.targetNodeId}`,
      });
    }

    cursorY += maxY - minY + 132;
  }

  return { nodes, edges };
}

let nodeSeqCounter = 0;

export function createFlowId(prefix: string): string {
  nodeSeqCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${nodeSeqCounter.toString(36)}`;
}

export function cloneFlowGraph(graph: ConditionFlowGraph): ConditionFlowGraph {
  return {
    nodes: graph.nodes.map((node) => ({
      ...node,
      data: structuredClone(node.data),
    })),
    edges: graph.edges.map((edge) => ({ ...edge })),
  };
}

export function cloneSegmentRule(rule: SegmentRule): SegmentRule {
  return {
    highActions: structuredClone(rule.highActions ?? []),
    lowActions: structuredClone(rule.lowActions ?? []),
    analogRanges: structuredClone(rule.analogRanges ?? []),
  };
}

export function getFlowNodeDimensions(
  kind: FlowNodeKind,
  isAnalogInput = false,
): {
  width: number;
  height: number;
} {
  switch (kind) {
    case "input":
      return { width: 224, height: isAnalogInput ? 118 : 138 };
    case "digital_state":
      return { width: 232, height: 108 };
    case "analog_range":
      return { width: 248, height: 174 };
    case "timer":
      return { width: 210, height: 106 };
    case "guard":
      return { width: 212, height: 104 };
    case "output":
      return { width: 248, height: 110 };
  }
}

export function getFlowNodePorts(
  node: FlowNode,
  isAnalogInput: boolean,
): { inPorts: FlowPort[]; outPorts: FlowPort[] } {
  const midY = Math.round(node.height / 2);

  switch (node.kind) {
    case "input":
      return {
        inPorts: [],
        outPorts: isAnalogInput
          ? [{ id: "out-analog", label: "سیگنال آنالوگ", offsetY: midY + 8, tone: "accent" }]
          : [
              { id: "out-high", label: "فعال (HIGH)", offsetY: 62, tone: "success" },
              { id: "out-low", label: "غیرفعال (LOW)", offsetY: 106, tone: "warning" },
            ],
      };

    case "digital_state":
      return {
        inPorts: [{ id: "in", label: "ورودی", offsetY: midY, tone: "accent" }],
        outPorts: [{ id: "out", label: "حالت", offsetY: midY, tone: "success" }],
      };

    case "analog_range": {
      const arData = node.data as FlowAnalogRangeData;
      return {
        inPorts: [{ id: "in", label: "AI", offsetY: midY, tone: "accent" }],
        outPorts: [
          {
            id: "out-enter",
            label: arData.triggerOnBoot ? "ورود / درون بازه" : "ورود",
            offsetY: 68,
            tone: "success",
          },
          { id: "out-exit", label: "خروج", offsetY: 94, tone: "warning" },
          { id: "out-prop", label: "تناسب", offsetY: 120, tone: "accent" },
        ],
      };
    }

    case "timer":
      return {
        inPorts: [{ id: "in", label: "TRG", offsetY: midY, tone: "warning" }],
        outPorts: [{ id: "out", label: "Q", offsetY: midY, tone: "warning" }],
      };

    case "guard":
      return {
        inPorts: [{ id: "in", label: "IN", offsetY: midY, tone: "accent" }],
        outPorts: [{ id: "out", label: "Q", offsetY: midY, tone: "accent" }],
      };

    case "output":
      return {
        inPorts: [{ id: "in", label: "اجرا", offsetY: midY, tone: "success" }],
        outPorts: [],
      };
  }
}
