import {
  BellDot,
  ClockIcon,
  Globe,
  MousePointerClick,
  Power,
  ShieldCheck,
  SlidersHorizontal,
} from "@/components/ui/dashboard-direct-icons";
import type { Segment } from "@/features/iot";
import {
  analogInputRawToDisplayValue,
  clampAdcResolution,
  clampAdcValue,
  getAnalogInputDisplayRange,
  getSegmentIcon,
  isAnalogInputSegment,
  normalizeAnalogInputInterpretation,
} from "@/features/iot";
import { buildCanvasBezierPath } from "@/lib/graph-canvas-geometry";
import {
  analyzeFlowGraph,
  type ConditionFlowGraph,
  type FlowEdge,
  type FlowNode,
  type FlowOutputData,
  getFlowNodePorts,
} from "./conditionFlowGraph";

export interface AnalogSegmentMeta {
  resolution: number;
  displayRange: ReturnType<typeof getAnalogInputDisplayRange>;
  toDisp: (raw: number) => number;
  liveDisp: number;
  activeValue: number;
  markerPct: number;
}

export interface BoardEdgeCurveItem {
  edge: FlowEdge;
  branchLabel: string;
  isWarningTone: boolean;
  isAccentTone: boolean;
  geometry: ReturnType<typeof buildCanvasBezierPath>;
}

export interface BoardFlowDiagnostics {
  reachableFromInputIds: Set<string>;
  completeNodeIds: Set<string>;
  unwiredNodeIds: Set<string>;
  danglingNodeIds: Set<string>;
  edgeBranchById: Map<
    string,
    {
      side?: "high" | "low";
      analogEdge?: "enter" | "exit" | "proportional";
      rangeNodeId?: string;
    }
  >;
}

export function computeAnalogSegmentMeta(
  owner: Segment,
  pinsAnalogValue: Readonly<Record<string, number>>,
  pinsPwmResolution: Readonly<Record<string, number>>,
  simulationEnabled: boolean,
  simulationAnalogDisplayValue: number,
): AnalogSegmentMeta | null {
  if (!isAnalogInputSegment(owner)) return null;

  const resolution = clampAdcResolution(pinsPwmResolution[owner.pin] ?? owner.adcResolution);
  const liveRaw = clampAdcValue(pinsAnalogValue[owner.pin] ?? owner.analogValue ?? 0, resolution);

  const interpretation = normalizeAnalogInputInterpretation(
    owner.analogInterpretation,
    owner.analogInputSource ?? "sensor",
    resolution,
  );

  const displayRange = getAnalogInputDisplayRange(interpretation, resolution);
  const toDisp = (raw: number) => analogInputRawToDisplayValue(raw, interpretation, resolution);
  const liveDisp = toDisp(liveRaw);
  const span = Math.max(0.0001, displayRange.max - displayRange.min);
  const activeValue = simulationEnabled ? simulationAnalogDisplayValue : liveDisp;
  const markerPct = Math.max(0, Math.min(100, ((activeValue - displayRange.min) / span) * 100));

  return { resolution, displayRange, toDisp, liveDisp, activeValue, markerPct };
}

export function analyzeConditionFlowDiagnostics(
  segment: Segment,
  flowGraph: ConditionFlowGraph,
  multiSegmentMode: boolean,
  nodeSegments: Readonly<Record<string, Segment>> | undefined,
): BoardFlowDiagnostics {
  if (!multiSegmentMode || !nodeSegments) return analyzeFlowGraph(segment, flowGraph);

  const reachableFromInputIds = new Set<string>();
  const completeNodeIds = new Set<string>();
  const unwiredNodeIds = new Set<string>();
  const danglingNodeIds = new Set<string>();

  const edgeBranchById: BoardFlowDiagnostics["edgeBranchById"] = new Map();

  for (const owner of Object.values(nodeSegments)) {
    const prefix = `${owner.id}::`;

    const localNodes = flowGraph.nodes
      .filter((node) => node.segmentId === owner.id)
      .map(({ segmentId: _segmentId, ...node }) => ({
        ...node,
        id: node.id.slice(prefix.length),
      }));

    const localEdges = flowGraph.edges
      .filter((edge) => edge.id.startsWith(prefix))
      .map((edge) => ({
        ...edge,
        id: edge.id.slice(prefix.length),
        sourceNodeId: edge.sourceNodeId.slice(prefix.length),
        targetNodeId: edge.targetNodeId.slice(prefix.length),
      }));

    const local = analyzeFlowGraph(owner, { nodes: localNodes, edges: localEdges });

    for (const id of local.reachableFromInputIds) reachableFromInputIds.add(`${prefix}${id}`);

    for (const id of local.completeNodeIds) completeNodeIds.add(`${prefix}${id}`);

    for (const id of local.unwiredNodeIds) unwiredNodeIds.add(`${prefix}${id}`);

    for (const id of local.danglingNodeIds) danglingNodeIds.add(`${prefix}${id}`);

    for (const [id, branch] of local.edgeBranchById) edgeBranchById.set(`${prefix}${id}`, branch);
  }

  return {
    reachableFromInputIds,
    completeNodeIds,
    unwiredNodeIds,
    danglingNodeIds,
    edgeBranchById,
  };
}

export function resolveEdgeBranchLabel(sourcePortId: string): string {
  switch (sourcePortId) {
    case "out-high":
      return "HIGH";
    case "out-low":
      return "LOW";
    case "out-enter":
      return "ورود";
    case "out-exit":
      return "خروج";
    case "out-prop":
      return "تناسب";
    default:
      return "";
  }
}

export function buildBoardEdgeCurves(
  flowGraph: ConditionFlowGraph,
  nodeMap: ReadonlyMap<string, FlowNode>,
  diagnostics: BoardFlowDiagnostics,
  getNodeSegment: (node: FlowNode) => Segment,
): BoardEdgeCurveItem[] {
  const items: BoardEdgeCurveItem[] = [];

  for (const edge of flowGraph.edges) {
    const src = nodeMap.get(edge.sourceNodeId);
    const dst = nodeMap.get(edge.targetNodeId);

    if (!src || !dst) continue;

    const srcPorts = getFlowNodePorts(src, isAnalogInputSegment(getNodeSegment(src))).outPorts;
    const dstPorts = getFlowNodePorts(dst, isAnalogInputSegment(getNodeSegment(dst))).inPorts;
    const srcPort = srcPorts.find((p) => p.id === edge.sourcePortId) ?? srcPorts[0];
    const dstPort = dstPorts.find((p) => p.id === edge.targetPortId) ?? dstPorts[0];

    const startX = src.x + src.width;
    const startY = src.y + (srcPort?.offsetY ?? src.height / 2);
    const endX = dst.x;
    const endY = dst.y + (dstPort?.offsetY ?? dst.height / 2);
    const dx = Math.max(46, Math.abs(endX - startX) * 0.48);
    const branchInfo = diagnostics.edgeBranchById.get(edge.id);

    items.push({
      edge,
      branchLabel: resolveEdgeBranchLabel(edge.sourcePortId),
      isWarningTone:
        edge.sourcePortId === "out-low" ||
        edge.sourcePortId === "out-exit" ||
        branchInfo?.side === "low",
      isAccentTone: edge.sourcePortId === "out-prop" || branchInfo?.analogEdge === "proportional",
      geometry: buildCanvasBezierPath(startX, startY, endX, endY, dx),
    });
  }

  return items;
}

export function resolveBoardNodeIcon(node: FlowNode, nodeSegment: Segment) {
  switch (node.kind) {
    case "input":
      return getSegmentIcon(nodeSegment.icon);
    case "digital_state":
      return MousePointerClick;
    case "analog_range":
      return SlidersHorizontal;
    case "timer":
      return ClockIcon;
    case "guard":
      return ShieldCheck;
    case "output": {
      // SAFETY: `node.kind === "output"` narrows `node.data` to `FlowOutputData`.
      const outData = node.data as FlowOutputData;

      if (outData.actionKind === "notify") return BellDot;

      if (outData.actionKind === "http") return Globe;

      return Power;
    }
  }
}

export function resolveBoardNodeBorderClass(options: {
  isMagneticTarget: boolean;
  isSimActive: boolean;
  isSelected: boolean;
  isUnwired: boolean;
}): string {
  if (options.isMagneticTarget) return "border-success ring-2 ring-success/50 shadow-xl";

  if (options.isSimActive) return "border-success ring-2 ring-success/40 shadow-lg";

  if (options.isSelected) return "border-accent3 ring-2 ring-accent3/35 shadow-lg";

  if (options.isUnwired) return "border-dashed border-border-color shadow-xs hover:border-accent3";

  return "border-border-color shadow-xs hover:border-accent3/60";
}
