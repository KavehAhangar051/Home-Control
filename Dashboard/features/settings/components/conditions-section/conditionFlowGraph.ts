/**
 * @file features/settings/components/conditions-section/conditionFlowGraph.ts
 * @description Public entry point for the condition flow graph model.
 * Re-exports flow graph types, hydration, analysis, compilation and
 * simulation helpers behind one stable import path.
 */

export {
  analyzeFlowGraph,
  canConnectFlowPorts,
} from "./conditionFlowGraph/flowGraphAnalysis";
export { compileFlowGraphToRule } from "./conditionFlowGraph/flowGraphCompile";
export { describeFlowNodeCard } from "./conditionFlowGraph/flowGraphDescribe";
export {
  createFlowNodeFromPayload,
  getFlowGraphBounds,
} from "./conditionFlowGraph/flowGraphFactory";
export { hydrateFlowGraphFromRule } from "./conditionFlowGraph/flowGraphHydration";
export {
  cloneFlowGraph,
  cloneSegmentRule,
  composeConditionFlowGraphs,
  createFlowId,
  getFlowNodeDimensions,
  getFlowNodePorts,
} from "./conditionFlowGraph/flowGraphNodes";
export { evaluateFlowGraphSimulation } from "./conditionFlowGraph/flowGraphSimulation";
export {
  CONDITION_PALETTE_MIME,
  type ConditionFlowGraph,
  type ConditionPaletteDragPayload,
  type FlowAnalogRangeData,
  type FlowDigitalStateData,
  type FlowEdge,
  type FlowEdgeKind,
  type FlowGraphDiagnostics,
  type FlowGuardData,
  type FlowInputData,
  type FlowNode,
  type FlowNodeData,
  type FlowNodeKind,
  type FlowOutputData,
  type FlowPort,
  type FlowSelection,
  type FlowTimerData,
  type FlowTone,
} from "./conditionFlowGraph/flowGraphTypes";
