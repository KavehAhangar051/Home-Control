/**
 * @file features/settings/components/conditions-section/conditionFlowGraph/flowGraphSimulation.ts
 * @description Simulates a condition flow graph for the editor preview.
 */

import type {
  Segment,
} from "@/features/iot";

import {
  analogInputRawToDisplayValue,
  clampAdcResolution,
  isAnalogInputSegment,
  isDigitalSensorInput,
  isReadOnlyInputSegment,
  normalizeAnalogInputInterpretation,
} from "@/features/iot";

import {
  type CircuitSimulationInput,
  type CircuitSimulationResult,
  formatOutputActionSummary,
  type SimulatedOutputResult,
} from "../conditionCircuitModel";

import type {
  ConditionFlowGraph,
  FlowAnalogRangeData,
  FlowDigitalStateData,
  FlowEdge,
  FlowGuardData,
  FlowOutputData,
} from "./flowGraphTypes";

export function evaluateFlowGraphSimulation(
  segment: Segment,
  graph: ConditionFlowGraph,
  sim: CircuitSimulationInput,
  allSegments: readonly Segment[],
  pinsPwmResolution: Record<string, number>,
): CircuitSimulationResult {
  const activeNodeIds = new Set<string>();
  const activeEdgeIds = new Set<string>();
  const activeRangeIndices = new Set<number>();
  const outputs: SimulatedOutputResult[] = [];

  if (!sim.enabled) {
    return { activeNodeIds, activeEdgeIds, activeRangeIndices, outputs };
  }

  const inputNode = graph.nodes.find((n) => n.kind === "input");
  if (!inputNode) {
    return { activeNodeIds, activeEdgeIds, activeRangeIndices, outputs };
  }

  activeNodeIds.add(inputNode.id);
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  const edgesBySource = new Map<string, FlowEdge[]>();
  for (const edge of graph.edges) {
    const list = edgesBySource.get(edge.sourceNodeId) ?? [];
    list.push(edge);
    edgesBySource.set(edge.sourceNodeId, list);
  }

  const isAnalog = isAnalogInputSegment(segment);
  const isSensor = !isAnalog && isDigitalSensorInput(segment.type, segment.digitalInputSource);

  const findTargetSeg = (pin: string) =>
    allSegments.find(
      (s) => s.type !== "placeholder" && !isReadOnlyInputSegment(s) && s.pin.trim() === pin.trim(),
    );

  if (isAnalog) {
    const resolution = clampAdcResolution(pinsPwmResolution[segment.pin] ?? segment.adcResolution);
    const interpretation = normalizeAnalogInputInterpretation(
      segment.analogInterpretation,
      segment.analogInputSource ?? "sensor",
      resolution,
    );
    const toDisplay = (raw: number) =>
      analogInputRawToDisplayValue(raw, interpretation, resolution);

    let rangeCounter = 0;
    for (const edge of edgesBySource.get(inputNode.id) ?? []) {
      const rangeNode = nodeMap.get(edge.targetNodeId);
      if (rangeNode?.kind !== "analog_range") continue;
      const rIdx = rangeCounter++;
      const rData = rangeNode.data as FlowAnalogRangeData;
      if (!rData.enabled) continue;

      const d1 = toDisplay(rData.minValue);
      const d2 = toDisplay(rData.maxValue);
      const minD = Math.min(d1, d2);
      const maxD = Math.max(d1, d2);
      const inRange = sim.analogDisplayValue >= minD && sim.analogDisplayValue <= maxD;
      const span = Math.max(0.0001, maxD - minD);
      const ratio = inRange ? Math.max(0, Math.min(1, (sim.analogDisplayValue - minD) / span)) : 0;

      if (inRange) {
        activeRangeIndices.add(rIdx);
        activeNodeIds.add(rangeNode.id);
        activeEdgeIds.add(edge.id);
      }

      const walkAnalog = (
        nodeId: string,
        branch: "enter" | "exit" | "proportional",
        upstreamActive: boolean,
        upstreamEdges: string[],
        upstreamNodes: string[],
        visited: Set<string>,
      ) => {
        const node = nodeMap.get(nodeId);
        if (!node || visited.has(nodeId)) return;
        const nextVisited = new Set(visited);
        nextVisited.add(nodeId);

        let nextActive = upstreamActive;
        if (node.kind === "guard") {
          const gData = node.data as FlowGuardData;
          if (gData.conditions.some((c) => c.enabled !== false) && !sim.guardsPass) {
            nextActive = false;
          }
        }

        if (nextActive) {
          for (const eid of upstreamEdges) activeEdgeIds.add(eid);
          for (const nid of upstreamNodes) activeNodeIds.add(nid);
          activeNodeIds.add(node.id);
        }

        if (node.kind === "output") {
          const oData = node.data as FlowOutputData;
          const targetSeg = findTargetSeg(oData.targetPin);
          if (branch === "proportional") {
            const mapped =
              (oData.outMin ?? 0) + ratio * ((oData.outMax ?? 100) - (oData.outMin ?? 0));
            const unit = oData.propUnit === "raw" ? "" : "%";
            outputs.push({
              key: node.id,
              nodeId: node.id,
              title:
                targetSeg?.title || (oData.targetPin ? `GPIO ${oData.targetPin}` : "خروجی PWM"),
              targetPin: oData.targetPin,
              summary: "خروجی تناسبی",
              proportionalText: `${Math.round(mapped)}${unit}`,
              active: nextActive,
            });
          } else {
            outputs.push({
              key: node.id,
              nodeId: node.id,
              title:
                oData.actionKind === "notify"
                  ? "پیام اعلان"
                  : oData.actionKind === "http"
                    ? "HTTP"
                    : targetSeg?.title || (oData.targetPin ? `GPIO ${oData.targetPin}` : "خروجی"),
              targetPin: oData.targetPin,
              summary: `${formatOutputActionSummary(
                { ...oData },
                targetSeg,
                pinsPwmResolution,
              )}${branch === "exit" ? " (خروج)" : ""}`,
              active: nextActive,
            });
          }
          return;
        }

        for (const outEdge of edgesBySource.get(nodeId) ?? []) {
          walkAnalog(
            outEdge.targetNodeId,
            branch,
            nextActive,
            [...upstreamEdges, outEdge.id],
            [...upstreamNodes, outEdge.targetNodeId],
            nextVisited,
          );
        }
      };

      for (const rEdge of edgesBySource.get(rangeNode.id) ?? []) {
        const branch: "enter" | "exit" | "proportional" =
          rEdge.sourcePortId === "out-exit"
            ? "exit"
            : rEdge.sourcePortId === "out-prop"
              ? "proportional"
              : "enter";
        const branchStartsActive = branch === "exit" ? !inRange : inRange;
        walkAnalog(
          rEdge.targetNodeId,
          branch,
          branchStartsActive,
          [rEdge.id],
          [rEdge.targetNodeId],
          new Set([rangeNode.id]),
        );
      }
    }

    return { activeNodeIds, activeEdgeIds, activeRangeIndices, outputs };
  }

  // Digital Input Simulation
  const walkDigitalSim = (
    nodeId: string,
    side: "high" | "low",
    activeSoFar: boolean,
    pendingEdges: string[],
    visited: Set<string>,
  ) => {
    const node = nodeMap.get(nodeId);
    if (!node || visited.has(nodeId)) return;
    const nextVisited = new Set(visited);
    nextVisited.add(nodeId);

    let nextActive = activeSoFar;
    if (node.kind === "digital_state") {
      const ds = node.data as FlowDigitalStateData;
      const expectedHold = isSensor ? 0 : ds.reqHold;
      if (!isSensor && expectedHold !== sim.holdPattern) nextActive = false;
    } else if (node.kind === "guard") {
      const gd = node.data as FlowGuardData;
      if (gd.conditions.some((c) => c.enabled !== false) && !sim.guardsPass) {
        nextActive = false;
      }
    }

    if (nextActive) {
      activeNodeIds.add(node.id);
      for (const eid of pendingEdges) activeEdgeIds.add(eid);
    }

    if (node.kind === "output") {
      const oData = node.data as FlowOutputData;
      const targetSeg = findTargetSeg(oData.targetPin);
      outputs.push({
        key: node.id,
        nodeId: node.id,
        title:
          oData.actionKind === "notify"
            ? "پیام اعلان"
            : oData.actionKind === "http"
              ? "HTTP"
              : targetSeg?.title || (oData.targetPin ? `GPIO ${oData.targetPin}` : "خروجی"),
        targetPin: oData.targetPin,
        summary: formatOutputActionSummary({ ...oData }, targetSeg, pinsPwmResolution),
        active: nextActive,
      });
      return;
    }

    for (const outEdge of edgesBySource.get(nodeId) ?? []) {
      walkDigitalSim(
        outEdge.targetNodeId,
        side,
        nextActive,
        [...pendingEdges, outEdge.id],
        nextVisited,
      );
    }
  };

  for (const edge of edgesBySource.get(inputNode.id) ?? []) {
    const side: "high" | "low" = edge.sourcePortId === "out-low" ? "low" : "high";
    const edgeMatches = sim.digitalEdge === side;
    walkDigitalSim(edge.targetNodeId, side, edgeMatches, [edge.id], new Set([inputNode.id]));
  }

  return { activeNodeIds, activeEdgeIds, activeRangeIndices, outputs };
}
