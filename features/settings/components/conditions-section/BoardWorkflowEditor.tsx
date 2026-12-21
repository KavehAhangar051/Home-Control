"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Effect } from "@/components/animate-ui/primitives/effects";
import { ResizableSidebar } from "@/components/microinteractions";
import { Button } from "@/components/ui/button";
import {
  ChevronLeft,
  ChevronRight,
  Network,
  PanelLeft,
  Play,
  Redo2,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Undo2,
  Workflow,
  X,
} from "@/components/ui/dashboard-direct-icons";
import { Settings2 } from "@/components/ui/hugeicons-groups/shell";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Segment, SegmentRule } from "@/features/iot";
import {
  analogInputRawToDisplayValue,
  clampAdcResolution,
  clampAdcValue,
  ExecutionBoundaryNotice,
  getAnalogInputDisplayRange,
  isAnalogInputSegment,
  isDigitalSensorInput,
  isReadOnlyInputSegment,
  isSegmentRuleActive,
  isValidManagedPin,
  normalizeAnalogInputInterpretation,
  persistLocalEspConfigSnapshot,
  persistStoreConfigToCloudflare,
  publishUpdateAnalogRangeRulesCommand,
  publishUpdateRuleCommand,
  saveSegmentRuleEdits,
  useIoTStore,
  useMediaQuery,
  validateAnalogRangeRuleList,
  validateRuleActionList,
} from "@/features/iot";
import {
  canBridgeUserEditHardwareConfig,
  getActiveAuthUserSnapshot,
} from "@/lib/authSessionBridge";
import { EASE_OUT } from "@/lib/ease";
import { BoardWorkflowCanvas } from "./BoardWorkflowCanvas";
import {
  readStoredBoardRuleDrafts,
  type StoredBoardRuleDraft,
  writeStoredBoardRuleDrafts,
} from "./boardRuleDraftStorage";
import { ConditionBlockInspector } from "./ConditionBlockInspector";
import { ConditionInputRail } from "./ConditionInputRail";
import { ConditionNetworkMatrix } from "./ConditionNetworkMatrix";
import { ConditionSegmentFilters } from "./ConditionSegmentFiltersBar";
import {
  areSegmentRulesEqual,
  type CircuitSimulationInput,
  type ConditionRuleStatusFilter,
  type ConditionStudioViewMode,
  summarizeSegmentRule,
} from "./conditionCircuitModel";
import {
  type ConditionFlowGraph,
  type ConditionPaletteDragPayload,
  canConnectFlowPorts,
  composeConditionFlowGraphs,
  cloneFlowGraph,
  cloneSegmentRule,
  compileFlowGraphToRule,
  createFlowId,
  createFlowNodeFromPayload,
  type FlowNode,
  type FlowNodeKind,
  type FlowOutputData,
  type FlowSelection,
  hydrateFlowGraphFromRule,
} from "./conditionFlowGraph";
import {
  type ConditionComponentFilter,
  type ConditionSegmentKindFilter,
  matchesConditionSegment,
  normalizeConditionSearchQuery,
} from "./conditionSegmentFilters";

interface HistorySnapshot {
  graph: ConditionFlowGraph;
  rule: SegmentRule;
}

interface SegmentHistoryStack {
  past: HistorySnapshot[];
  future: HistorySnapshot[];
}

const MAX_UNDO_STEPS = 50;

function getOriginalSegmentRule(segment: Segment): SegmentRule {
  return {
    highActions: segment.rule?.highActions || [],
    lowActions: segment.rule?.lowActions || [],
    analogRanges: segment.rule?.analogRanges || [],
  };
}

function doesSegmentRuleRequireWorker(segment: Segment, rule: SegmentRule): boolean {
  if (isAnalogInputSegment(segment)) {
    return (rule.analogRanges || []).some((range) => {
      if (range.enabled === false) return false;
      const hasTimeGuard =
        range.conditions?.some(
          (condition) => condition.enabled !== false && condition.parameter === "time_range",
        ) ?? false;
      const hasHttpAction = [...(range.onEnterActions ?? []), ...(range.onExitActions ?? [])].some(
        (action) => action.actionKind === "http",
      );
      return hasTimeGuard || hasHttpAction;
    });
  }

  return [...(rule.highActions || []), ...(rule.lowActions || [])].some(
    (action) =>
      action.actionKind === "http" ||
      action.conditions?.some(
        (condition) => condition.enabled !== false && condition.parameter === "time_range",
      ),
  );
}

function buildInitialSimulationForSegment(
  segment: Segment | null,
  pinsAnalogValue: Record<string, number>,
  pinsPwmResolution: Record<string, number>,
): CircuitSimulationInput {
  if (!segment) {
    return {
      enabled: false,
      digitalEdge: "high",
      holdPattern: 0,
      analogDisplayValue: 0,
      guardsPass: true,
    };
  }

  const isAnalog = isAnalogInputSegment(segment);
  if (!isAnalog) {
    return {
      enabled: false,
      digitalEdge: "high",
      holdPattern: 0,
      analogDisplayValue: 0,
      guardsPass: true,
    };
  }

  const resolution = clampAdcResolution(pinsPwmResolution[segment.pin] ?? segment.adcResolution);
  const liveRaw = clampAdcValue(
    pinsAnalogValue[segment.pin] ?? segment.analogValue ?? 0,
    resolution,
  );
  const interpretation = normalizeAnalogInputInterpretation(
    segment.analogInterpretation,
    segment.analogInputSource ?? "sensor",
    resolution,
  );
  const displayRange = getAnalogInputDisplayRange(interpretation, resolution);
  const liveDisp = analogInputRawToDisplayValue(liveRaw, interpretation, resolution);
  const clampedDisp = Math.min(displayRange.max, Math.max(displayRange.min, liveDisp));

  return {
    enabled: false,
    digitalEdge: "high",
    holdPattern: 0,
    analogDisplayValue: Number(clampedDisp.toFixed(displayRange.precision)),
    guardsPass: true,
  };
}

/**
 * Analog range nodes with no incoming wire are invisible to `compileFlowGraphToRule`
 * and would be silently dropped when the rule is saved. Count them so the save flow
 * can warn instead of reporting a false success.
 */
function countUnwiredAnalogRangeNodes(graph: ConditionFlowGraph): number {
  const wiredTargets = new Set(graph.edges.map((edge) => edge.targetNodeId));
  let count = 0;

  for (const node of graph.nodes) {
    if (node.kind === "analog_range" && !wiredTargets.has(node.id)) count += 1;
  }

  return count;
}

function getColumnXForKind(kind: FlowNodeKind): number {
  switch (kind) {
    case "input":
      return 28;
    case "digital_state":
    case "analog_range":
      return 296;
    case "timer":
      return 564;
    case "guard":
      return 816;
    case "output":
      return 1068;
  }
}

function computeNextNodeCoords(
  graph: ConditionFlowGraph,
  kind: FlowNodeKind,
  selection: FlowSelection,
): { x: number; y: number } {
  const colX = getColumnXForKind(kind);
  const selectedNode =
    selection.kind === "node" ? graph.nodes.find((n) => n.id === selection.nodeId) : undefined;
  let desiredY = selectedNode && selectedNode.x < colX ? selectedNode.y : 36;

  const sameColNodes = graph.nodes.filter((n) => Math.abs(n.x - colX) < 120);
  if (sameColNodes.length > 0) {
    const overlaps = (yPos: number) =>
      sameColNodes.some((n) => Math.abs(n.y - yPos) < n.height + 16);
    if (overlaps(desiredY)) {
      const maxBottom = Math.max(...sameColNodes.map((n) => n.y + n.height));
      desiredY = maxBottom + 20;
    }
  }

  return { x: colX, y: desiredY };
}

function isEditableKeyboardTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest("[contenteditable='true']"));
}

export default function BoardWorkflowEditor({
  inputRequest,
  onActiveInputChange,
  onDirtyInputsChange,
}: {
  inputRequest?: { segmentId: string };
  onActiveInputChange?: (id: string | null) => void;
  onDirtyInputsChange?: (ids: ReadonlySet<string>) => void;
}) {
  const segments = useIoTStore((state) => state.segments);
  const pinsPwmResolution = useIoTStore((state) => state.pinsPwmResolution);
  const pinsAnalogValue = useIoTStore((state) => state.pinsAnalogValue);
  const updateSegmentRule = useIoTStore((state) => state.updateSegmentRule);
  const showToast = useIoTStore((state) => state.showToast);
  const manualSaveMode = useIoTStore((state) => state.manualSaveMode);

  const isDesktop = useMediaQuery("(min-width: 768px)");
  const isWideInspector = useMediaQuery("(min-width: 1180px)");

  const [viewMode, setViewMode] = useState<ConditionStudioViewMode>("circuit");
  const [localRules, setLocalRules] = useState<Record<string, SegmentRule>>(() => {
    const stored = readStoredBoardRuleDrafts();
    const entries: Array<[string, SegmentRule]> = [];

    for (const [id, entry] of stored) {
      entries.push([id, entry.rule]);
    }

    return Object.fromEntries(entries);
  });
  const [draftGraphs, setDraftGraphs] = useState<Record<string, ConditionFlowGraph>>(() => {
    const stored = readStoredBoardRuleDrafts();
    const entries: Array<[string, ConditionFlowGraph]> = [];

    for (const [id, entry] of stored) {
      if (entry.graph) {
        entries.push([id, entry.graph]);
      }
    }

    return Object.fromEntries(entries);
  });
  const [searchQuery, setSearchQuery] = useState("");
  const [kindFilter, setKindFilter] = useState<ConditionSegmentKindFilter>("all");
  const [componentFilter, setComponentFilter] = useState<ConditionComponentFilter>("all");
  const [statusFilter, setStatusFilter] = useState<ConditionRuleStatusFilter>("all");

  const [paletteOverride, setPaletteOverride] = useState<boolean | null>(null);
  const isPaletteOpen = paletteOverride ?? isDesktop;
  const [isInspectorOpen, setIsInspectorOpen] = useState(false);
  const [selectedSegmentId, setSelectedSegmentId] = useState<string | null>(null);
  const [selection, setSelection] = useState<FlowSelection>({ kind: "node", nodeId: "input-root" });
  const [simulation, setSimulation] = useState<CircuitSimulationInput>({
    enabled: false,
    digitalEdge: "high",
    holdPattern: 0,
    analogDisplayValue: 0,
    guardsPass: true,
  });
  const [saving, setSaving] = useState<"single" | "batch" | null>(null);
  const saveInFlight = useRef(false);

  // Per-segment Undo/Redo stacks
  const historyBySegmentRef = useRef<Map<string, SegmentHistoryStack>>(new Map());
  const [historyVersion, setHistoryVersion] = useState(0);

  const inputSegments = useMemo(
    () => segments.filter((segment) => isReadOnlyInputSegment(segment)),
    [segments],
  );

  const outputSegments = useMemo(
    () =>
      segments.filter(
        (seg) => seg.type !== "placeholder" && !isReadOnlyInputSegment(seg) && seg.pin.trim(),
      ),
    [segments],
  );

  const dirtySegmentIds = useMemo(() => {
    const dirty = new Set<string>();
    for (const seg of inputSegments) {
      const draft = localRules[seg.id];
      if (!draft) continue;
      const original = getOriginalSegmentRule(seg);
      if (!areSegmentRulesEqual(draft, original)) {
        dirty.add(seg.id);
      }
    }
    return dirty;
  }, [inputSegments, localRules]);

  useEffect(() => {
    onDirtyInputsChange?.(dirtySegmentIds);
  }, [dirtySegmentIds, onDirtyInputsChange]);

  useEffect(() => {
    const nextDrafts = new Map<string, StoredBoardRuleDraft>();

    for (const segId of dirtySegmentIds) {
      const rule = localRules[segId];

      if (!rule) continue;

      nextDrafts.set(segId, {
        rule,
        graph: draftGraphs[segId],
      });
    }

    writeStoredBoardRuleDrafts(nextDrafts);
  }, [dirtySegmentIds, draftGraphs, localRules]);

  const normalizedSearchQuery = useMemo(
    () => normalizeConditionSearchQuery(searchQuery),
    [searchQuery],
  );

  const baseFilteredSegments = useMemo(
    () =>
      inputSegments.filter((segment) =>
        matchesConditionSegment(segment, kindFilter, componentFilter, normalizedSearchQuery),
      ),
    [componentFilter, inputSegments, kindFilter, normalizedSearchQuery],
  );

  const totalCounts = useMemo(() => {
    let configured = 0;
    let unconfigured = 0;
    let dirty = 0;

    for (const seg of baseFilteredSegments) {
      const effectiveRule = localRules[seg.id] ?? getOriginalSegmentRule(seg);
      const summary = summarizeSegmentRule(seg, effectiveRule);
      if (summary.hasRules) configured += 1;
      else unconfigured += 1;
      if (dirtySegmentIds.has(seg.id)) dirty += 1;
    }

    return {
      all: baseFilteredSegments.length,
      configured,
      unconfigured,
      dirty,
    };
  }, [baseFilteredSegments, dirtySegmentIds, localRules]);

  const filteredSegments = useMemo(() => {
    if (statusFilter === "all") return baseFilteredSegments;
    return baseFilteredSegments.filter((seg) => {
      const effectiveRule = localRules[seg.id] ?? getOriginalSegmentRule(seg);
      const summary = summarizeSegmentRule(seg, effectiveRule);
      if (statusFilter === "configured") return summary.hasRules;
      if (statusFilter === "unconfigured") return !summary.hasRules;
      if (statusFilter === "dirty") return dirtySegmentIds.has(seg.id);
      return true;
    });
  }, [baseFilteredSegments, dirtySegmentIds, localRules, statusFilter]);

  const activeSegment = useMemo(() => {
    if (!selectedSegmentId) return null;
    return inputSegments.find((seg) => seg.id === selectedSegmentId) ?? null;
  }, [inputSegments, selectedSegmentId]);

  const activeRule: SegmentRule = useMemo(() => {
    if (!activeSegment) {
      return { highActions: [], lowActions: [], analogRanges: [] };
    }
    return localRules[activeSegment.id] ?? getOriginalSegmentRule(activeSegment);
  }, [activeSegment, localRules]);

  const activeFlowGraph: ConditionFlowGraph = useMemo(() => {
    if (!activeSegment) return { nodes: [], edges: [] };
    const existing = draftGraphs[activeSegment.id];
    if (existing) return existing;
    return hydrateFlowGraphFromRule(activeSegment, activeRule, segments);
  }, [activeRule, activeSegment, draftGraphs, segments]);

  const sharedCanvasEntries = useMemo(
    () =>
      inputSegments.map((seg) => ({
        segment: seg,
        graph:
          draftGraphs[seg.id] ??
          hydrateFlowGraphFromRule(
            seg,
            localRules[seg.id] ?? getOriginalSegmentRule(seg),
            segments,
          ),
      })),
    [draftGraphs, inputSegments, localRules, segments],
  );

  const sharedFlowGraph = useMemo(
    () => composeConditionFlowGraphs(sharedCanvasEntries),
    [sharedCanvasEntries],
  );

  const sharedNodeSegments = useMemo(
    () => Object.fromEntries(inputSegments.map((seg) => [seg.id, seg])),
    [inputSegments],
  );

  const sharedActiveSegment = activeSegment ?? inputSegments[0] ?? null;
  const sharedSelection: FlowSelection = sharedActiveSegment
    ? selection.kind === "node"
      ? { kind: "node", nodeId: `${sharedActiveSegment.id}::${selection.nodeId}` }
      : selection.kind === "edge"
        ? { kind: "edge", edgeId: `${sharedActiveSegment.id}::${selection.edgeId}` }
        : selection
    : { kind: "none" };

  const setSegmentDraftRule = useCallback((segment: Segment, nextRule: SegmentRule) => {
    const original = getOriginalSegmentRule(segment);
    setLocalRules((prev) => {
      if (areSegmentRulesEqual(nextRule, original)) {
        if (!(segment.id in prev)) return prev;
        const next = { ...prev };
        delete next[segment.id];
        return next;
      }
      return {
        ...prev,
        [segment.id]: nextRule,
      };
    });
  }, []);

  const activeHistoryStats = useMemo(() => {
    void historyVersion;
    if (!activeSegment) return { canUndo: false, canRedo: false };
    const stack = historyBySegmentRef.current.get(activeSegment.id);
    return {
      canUndo: (stack?.past.length ?? 0) > 0,
      canRedo: (stack?.future.length ?? 0) > 0,
    };
  }, [activeSegment, historyVersion]);

  const pushHistorySnapshot = useCallback(
    (segmentId: string, graph: ConditionFlowGraph, rule: SegmentRule) => {
      let stack = historyBySegmentRef.current.get(segmentId);
      if (!stack) {
        stack = { past: [], future: [] };
        historyBySegmentRef.current.set(segmentId, stack);
      }
      stack.past.push({
        graph: cloneFlowGraph(graph),
        rule: cloneSegmentRule(rule),
      });
      if (stack.past.length > MAX_UNDO_STEPS) {
        stack.past.shift();
      }
      stack.future = [];
      setHistoryVersion((v) => v + 1);
    },
    [],
  );

  const commitGraphEdit = useCallback(
    (
      segment: Segment,
      currentGraph: ConditionFlowGraph,
      currentRule: SegmentRule,
      mutator: (draft: ConditionFlowGraph) => ConditionFlowGraph | null,
      options?: { recordHistory?: boolean; nextSelection?: FlowSelection },
    ): boolean => {
      const cloned = cloneFlowGraph(currentGraph);
      const nextGraph = mutator(cloned);
      if (!nextGraph) return false;

      if (options?.recordHistory !== false) {
        pushHistorySnapshot(segment.id, currentGraph, currentRule);
      }

      const nextCompiledRule = compileFlowGraphToRule(segment, nextGraph);
      const previousCompiledRule = compileFlowGraphToRule(segment, currentGraph);
      setDraftGraphs((prev) => ({
        ...prev,
        [segment.id]: nextGraph,
      }));
      // Layout and unwired-node edits must not reserialize the saved rule.
      if (!areSegmentRulesEqual(previousCompiledRule, nextCompiledRule)) {
        setSegmentDraftRule(segment, { ...currentRule, ...nextCompiledRule });
      }

      if (options?.nextSelection) {
        setSelection(options.nextSelection);
      }
      return true;
    },
    [pushHistorySnapshot, setSegmentDraftRule],
  );

  const reconcileSelectionWithGraph = useCallback(
    (graph: ConditionFlowGraph, cur: FlowSelection): FlowSelection => {
      if (cur.kind === "node" && graph.nodes.some((n) => n.id === cur.nodeId)) return cur;
      if (cur.kind === "edge" && graph.edges.some((e) => e.id === cur.edgeId)) return cur;
      const fallback = graph.nodes.find((n) => n.kind === "input") ?? graph.nodes[0];
      return fallback ? { kind: "node", nodeId: fallback.id } : { kind: "none" };
    },
    [],
  );

  const handleUndo = useCallback(() => {
    if (!activeSegment) return;
    const stack = historyBySegmentRef.current.get(activeSegment.id);
    if (!stack || stack.past.length === 0) return;

    const prevSnap = stack.past.pop()!;
    stack.future.push({
      graph: cloneFlowGraph(activeFlowGraph),
      rule: cloneSegmentRule(activeRule),
    });

    const restoredGraph = cloneFlowGraph(prevSnap.graph);
    const restoredRule = cloneSegmentRule(prevSnap.rule);

    setDraftGraphs((prev) => ({ ...prev, [activeSegment.id]: restoredGraph }));
    setSegmentDraftRule(activeSegment, restoredRule);
    setSelection((cur) => reconcileSelectionWithGraph(restoredGraph, cur));
    setHistoryVersion((v) => v + 1);
  }, [
    activeFlowGraph,
    activeRule,
    activeSegment,
    reconcileSelectionWithGraph,
    setSegmentDraftRule,
  ]);

  const handleRedo = useCallback(() => {
    if (!activeSegment) return;
    const stack = historyBySegmentRef.current.get(activeSegment.id);
    if (!stack || stack.future.length === 0) return;

    const nextSnap = stack.future.pop()!;
    stack.past.push({
      graph: cloneFlowGraph(activeFlowGraph),
      rule: cloneSegmentRule(activeRule),
    });

    const restoredGraph = cloneFlowGraph(nextSnap.graph);
    const restoredRule = cloneSegmentRule(nextSnap.rule);

    setDraftGraphs((prev) => ({ ...prev, [activeSegment.id]: restoredGraph }));
    setSegmentDraftRule(activeSegment, restoredRule);
    setSelection((cur) => reconcileSelectionWithGraph(restoredGraph, cur));
    setHistoryVersion((v) => v + 1);
  }, [
    activeFlowGraph,
    activeRule,
    activeSegment,
    reconcileSelectionWithGraph,
    setSegmentDraftRule,
  ]);

  const handleSelectSegment = useCallback(
    (segmentId: string) => {
      setSelectedSegmentId(segmentId);
      setSelection({ kind: "node", nodeId: "input-root" });
      const seg = inputSegments.find((s) => s.id === segmentId) ?? null;
      setSimulation((prev) => {
        const nextSim = buildInitialSimulationForSegment(seg, pinsAnalogValue, pinsPwmResolution);
        return { ...nextSim, enabled: prev.enabled };
      });
    },
    [inputSegments, pinsAnalogValue, pinsPwmResolution],
  );

  const activeInputId = activeSegment?.id ?? null;
  useEffect(() => {
    onActiveInputChange?.(activeInputId);
  }, [activeInputId, onActiveInputChange]);

  const appliedInputRequest = useRef<typeof inputRequest>(undefined);
  useEffect(() => {
    if (
      !inputRequest ||
      appliedInputRequest.current === inputRequest ||
      !inputSegments.some((segment) => segment.id === inputRequest.segmentId)
    )
      return;
    appliedInputRequest.current = inputRequest;
    setSearchQuery("");
    setKindFilter("all");
    setComponentFilter("all");
    setStatusFilter("all");
    setViewMode("circuit");
    handleSelectSegment(inputRequest.segmentId);
  }, [inputRequest, inputSegments, handleSelectSegment]);

  const handleDropPaletteNode = useCallback(
    (payload: ConditionPaletteDragPayload, worldX?: number, worldY?: number) => {
      if (payload.kind === "input") {
        const targetSeg = inputSegments.find((s) => s.id === payload.segmentId);
        if (!targetSeg) return;

        if (!activeSegment || targetSeg.id !== activeSegment.id) {
          handleSelectSegment(targetSeg.id);
          return;
        }

        if (worldX !== undefined && worldY !== undefined) {
          commitGraphEdit(activeSegment, activeFlowGraph, activeRule, (draft) => {
            const rootIdx = draft.nodes.findIndex((n) => n.kind === "input");
            if (rootIdx >= 0) {
              draft.nodes[rootIdx] = { ...draft.nodes[rootIdx], x: worldX, y: worldY };
            } else {
              const root = createFlowNodeFromPayload(
                payload,
                activeSegment,
                segments,
                pinsPwmResolution,
                worldX,
                worldY,
              );
              draft.nodes.unshift(root);
            }
            return draft;
          });
        } else {
          setSelection({ kind: "node", nodeId: "input-root" });
        }
        return;
      }

      if (!activeSegment) return;

      const coords =
        worldX !== undefined && worldY !== undefined
          ? { x: worldX, y: worldY }
          : computeNextNodeCoords(activeFlowGraph, payload.kind, selection);

      const newNode = createFlowNodeFromPayload(
        payload,
        activeSegment,
        segments,
        pinsPwmResolution,
        coords.x,
        coords.y,
      );

      commitGraphEdit(
        activeSegment,
        activeFlowGraph,
        activeRule,
        (draft) => {
          draft.nodes.push(newNode);
          return draft;
        },
        { nextSelection: { kind: "node", nodeId: newNode.id } },
      );
    },
    [
      activeFlowGraph,
      activeRule,
      activeSegment,
      commitGraphEdit,
      handleSelectSegment,
      inputSegments,
      pinsPwmResolution,
      segments,
      selection,
    ],
  );

  const handleMoveNode = useCallback(
    (nodeId: string, x: number, y: number) => {
      if (!activeSegment) return;
      const node = activeFlowGraph.nodes.find((candidate) => candidate.id === nodeId);
      if (!node || (node.x === x && node.y === y)) return;
      pushHistorySnapshot(activeSegment.id, activeFlowGraph, activeRule);
      setDraftGraphs((prev) => ({
        ...prev,
        [activeSegment.id]: {
          ...activeFlowGraph,
          nodes: activeFlowGraph.nodes.map((candidate) =>
            candidate.id === nodeId ? { ...candidate, x, y } : candidate,
          ),
        },
      }));
    },
    [activeFlowGraph, activeRule, activeSegment, pushHistorySnapshot],
  );

  const updateRuleFromInspector = useCallback(
    (patch: Partial<SegmentRule>) => {
      if (!activeSegment) return;
      const nextRule = { ...activeRule, ...patch };
      if (areSegmentRulesEqual(activeRule, nextRule)) return;
      pushHistorySnapshot(activeSegment.id, activeFlowGraph, activeRule);
      const nextGraph = hydrateFlowGraphFromRule(activeSegment, nextRule, segments);
      setDraftGraphs((prev) => ({ ...prev, [activeSegment.id]: nextGraph }));
      setSegmentDraftRule(activeSegment, nextRule);
      setSelection({ kind: "node", nodeId: "input-root" });
    },
    [
      activeFlowGraph,
      activeRule,
      activeSegment,
      pushHistorySnapshot,
      segments,
      setSegmentDraftRule,
    ],
  );

  const handleUpdateNodeData = useCallback(
    (nodeId: string, updater: (node: FlowNode) => FlowNode["data"]) => {
      if (!activeSegment) return;
      commitGraphEdit(activeSegment, activeFlowGraph, activeRule, (draft) => {
        const idx = draft.nodes.findIndex((n) => n.id === nodeId);
        if (idx < 0) return null;
        const target = draft.nodes[idx];
        draft.nodes[idx] = {
          ...target,
          data: updater(target),
        };
        return draft;
      });
    },
    [activeFlowGraph, activeRule, activeSegment, commitGraphEdit],
  );

  const handleDeleteNode = useCallback(
    (nodeId: string) => {
      if (!activeSegment || nodeId === "input-root") return;
      commitGraphEdit(
        activeSegment,
        activeFlowGraph,
        activeRule,
        (draft) => {
          const exists = draft.nodes.some((n) => n.id === nodeId);
          if (!exists) return null;
          draft.nodes = draft.nodes.filter((n) => n.id !== nodeId);
          draft.edges = draft.edges.filter(
            (e) => e.sourceNodeId !== nodeId && e.targetNodeId !== nodeId,
          );
          return draft;
        },
        {
          nextSelection:
            selection.kind === "node" && selection.nodeId === nodeId
              ? { kind: "node", nodeId: "input-root" }
              : undefined,
        },
      );
    },
    [activeFlowGraph, activeRule, activeSegment, commitGraphEdit, selection],
  );

  const handleConnectPorts = useCallback(
    (sourceNodeId: string, sourcePortId: string, targetNodeId: string, targetPortId: string) => {
      if (!activeSegment) return false;
      const check = canConnectFlowPorts(
        activeFlowGraph,
        activeSegment,
        sourceNodeId,
        sourcePortId,
        targetNodeId,
        targetPortId,
        segments,
      );
      if (!check.ok) {
        showToast(check.reason ?? "اتصال بین این دو پورت مجاز نیست.", "error");
        return false;
      }

      const newEdgeId = createFlowId("edge");
      return commitGraphEdit(
        activeSegment,
        activeFlowGraph,
        activeRule,
        (draft) => {
          // Single-input pipeline terminals replace any previous incoming wire to keep topology crystal clear
          draft.edges = draft.edges.filter(
            (e) => !(e.targetNodeId === targetNodeId && e.targetPortId === targetPortId),
          );
          draft.edges.push({
            id: newEdgeId,
            sourceNodeId,
            sourcePortId,
            targetNodeId,
            targetPortId,
          });

          const dstIdx = draft.nodes.findIndex((n) => n.id === targetNodeId);
          if (dstIdx >= 0 && draft.nodes[dstIdx].kind === "output") {
            const outData = draft.nodes[dstIdx].data as FlowOutputData;
            if (sourcePortId === "out-prop") {
              draft.nodes[dstIdx] = {
                ...draft.nodes[dstIdx],
                data: {
                  ...outData,
                  isProportional: true,
                  outMin: outData.outMin ?? 0,
                  outMax: outData.outMax ?? 100,
                  propUnit: outData.propUnit ?? "percent",
                },
              };
            } else if (outData.isProportional) {
              draft.nodes[dstIdx] = {
                ...draft.nodes[dstIdx],
                data: {
                  ...outData,
                  isProportional: false,
                },
              };
            }
          }
          return draft;
        },
        { nextSelection: { kind: "node", nodeId: targetNodeId } },
      );
    },
    [activeFlowGraph, activeRule, activeSegment, commitGraphEdit, segments, showToast],
  );

  const handleDeleteEdge = useCallback(
    (edgeId: string) => {
      if (!activeSegment) return;
      commitGraphEdit(
        activeSegment,
        activeFlowGraph,
        activeRule,
        (draft) => {
          const exists = draft.edges.some((e) => e.id === edgeId);
          if (!exists) return null;
          draft.edges = draft.edges.filter((e) => e.id !== edgeId);
          return draft;
        },
        {
          nextSelection:
            selection.kind === "edge" && selection.edgeId === edgeId
              ? { kind: "node", nodeId: "input-root" }
              : undefined,
        },
      );
    },
    [activeFlowGraph, activeRule, activeSegment, commitGraphEdit, selection],
  );

  // Global Ctrl+Z / Ctrl+Y / Cmd+Shift+Z and Delete shortcuts (handles both EN and FA keyboard layouts via e.code!)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (viewMode !== "circuit" || !activeSegment) return;
      if (isEditableKeyboardTarget(e.target)) return;

      const isMod = e.ctrlKey || e.metaKey;
      const lowerKey = e.key.toLowerCase();

      if (isMod && !e.altKey) {
        if (lowerKey === "z" || e.code === "KeyZ") {
          e.preventDefault();
          if (e.shiftKey) {
            handleRedo();
          } else {
            handleUndo();
          }
          return;
        }
        if (lowerKey === "y" || e.code === "KeyY") {
          e.preventDefault();
          handleRedo();
          return;
        }
      }

      if (e.key === "Delete" || e.key === "Backspace") {
        if (selection.kind === "node" && selection.nodeId !== "input-root") {
          e.preventDefault();
          handleDeleteNode(selection.nodeId);
        } else if (selection.kind === "edge") {
          e.preventDefault();
          handleDeleteEdge(selection.edgeId);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    activeSegment,
    handleDeleteEdge,
    handleDeleteNode,
    handleRedo,
    handleUndo,
    selection,
    viewMode,
  ]);

  const clearFilters = () => {
    setSearchQuery("");
    setKindFilter("all");
    setComponentFilter("all");
    setStatusFilter("all");
  };

  const validateAndPrepareRule = useCallback(
    (
      segment: Segment,
      draftRule: SegmentRule,
    ): { error: string | null; nextRule?: SegmentRule } => {
      const inputPin = Number(segment.pin);
      if (!isValidManagedPin(inputPin)) {
        return { error: `«${segment.title}»: شماره پایه قطعه ورودی معتبر نیست.` };
      }

      if (isAnalogInputSegment(segment)) {
        const nextRanges = draftRule.analogRanges || [];
        const effectiveAdcResolution = pinsPwmResolution[segment.pin] ?? segment.adcResolution;
        const rangeError = validateAnalogRangeRuleList(
          nextRanges,
          segment.pin,
          effectiveAdcResolution,
          segments,
        );
        if (rangeError !== null) {
          return { error: `«${segment.title}»: ${rangeError}` };
        }
        const nextRule: SegmentRule = {
          ...draftRule,
          highActions: draftRule.highActions || [],
          lowActions: draftRule.lowActions || [],
          analogRanges: nextRanges,
          active: isSegmentRuleActive({ ...draftRule, analogRanges: nextRanges }),
        };
        return { error: null, nextRule };
      }

      const isDigitalSensor = isDigitalSensorInput(segment.type, segment.digitalInputSource);
      const highActions = isDigitalSensor
        ? (draftRule.highActions || []).map((action) => ({ ...action, reqHold: 0 }))
        : draftRule.highActions || [];
      const lowActions = isDigitalSensor
        ? (draftRule.lowActions || []).map((action) => ({ ...action, reqHold: 0 }))
        : draftRule.lowActions || [];

      const digitalError =
        validateRuleActionList(highActions, segments, segment.pin) ??
        validateRuleActionList(lowActions, segments, segment.pin);

      if (digitalError !== null) {
        return { error: `«${segment.title}»: خطا در پایه: ${digitalError}` };
      }

      const nextRule: SegmentRule = {
        ...draftRule,
        highActions,
        lowActions,
        active: isSegmentRuleActive({ ...draftRule, highActions, lowActions }),
      };
      return { error: null, nextRule };
    },
    [pinsPwmResolution, segments],
  );

  const saveSingleSegment = useCallback(
    async (segment: Segment, draftRule: SegmentRule) => {
      if (saveInFlight.current || !canBridgeUserEditHardwareConfig(getActiveAuthUserSnapshot()))
        return;
      const prepared = validateAndPrepareRule(segment, draftRule);
      if (prepared.error || !prepared.nextRule) {
        showToast(prepared.error ?? "خطا در اعتبارسنجی قوانین", "error");
        return;
      }

      saveInFlight.current = true;
      setSaving("single");
      try {
        const nextRule = prepared.nextRule;
        const inputPin = Number(segment.pin);
        const isAnalogInput = isAnalogInputSegment(segment);
        const workerRequired = doesSegmentRuleRequireWorker(segment, nextRule);
        const unwiredRangeCount = isAnalogInput ? countUnwiredAnalogRangeNodes(activeFlowGraph) : 0;

        saveSegmentRuleEdits([
          { segmentId: segment.id, rule: nextRule, adcResolution: segment.adcResolution },
        ]);
        updateSegmentRule(segment.id, nextRule);
        void persistLocalEspConfigSnapshot();
        const storedDrafts = readStoredBoardRuleDrafts();

        if (storedDrafts.delete(segment.id)) {
          writeStoredBoardRuleDrafts(storedDrafts);
        }

        setLocalRules((prev) => {
          if (prev[segment.id] !== draftRule) return prev;
          const next = { ...prev };
          delete next[segment.id];
          return next;
        });

        if (unwiredRangeCount > 0) {
          showToast(
            `${unwiredRangeCount} بازه آستانه به گره ورودی متصل نیست و در قاعده اعمال نشد؛ پورت «سیگنال آنالوگ» را به بازه‌ها وصل کنید.`,
            "warning",
          );
        }

        if (workerRequired) {
          if (manualSaveMode) {
            showToast(
              "قوانین ابری در تغییرات ذخیره‌نشده قرار گرفتند؛ برای ارسال آن‌ها تنظیمات را ثبت نهایی کن.",
              "success",
            );
          } else {
            await persistStoreConfigToCloudflare({
              successToast: isAnalogInput
                ? "پیکربندی قاعدهٔ آنالوگ در سرویس ابری ذخیره شد."
                : "پیکربندی قاعدهٔ دیجیتال در سرویس ابری ذخیره شد.",
              errorToast: "ذخیره قوانین ابری ناموفق بود؛ اتصال Cloudflare را بررسی کن.",
            });
          }
          return;
        }

        const delivered = isAnalogInput
          ? publishUpdateAnalogRangeRulesCommand(inputPin, nextRule.analogRanges || [], segments)
          : publishUpdateRuleCommand(
              inputPin,
              nextRule.highActions || [],
              nextRule.lowActions || [],
              segments,
            );

        if (manualSaveMode) {
          showToast(
            `ذخیره‌سازی دستی فعال است؛ ${isAnalogInput ? "قوانین چندبازه‌ای" : "شرط‌ها"} پس از «ثبت نهایی تنظیمات» به فضای ابری ارسال می‌شود${delivered ? " (به دستگاه ارسال شد)" : "؛ اتصال MQTT برای ارسال آنی برقرار نیست"}.`,
            "success",
          );
          return;
        }

        // Persist the configuration immediately (same path as every other settings save)
        // so the saved rule survives a refresh even when the background config push has
        // not run yet.
        await persistStoreConfigToCloudflare({
          successToast: isAnalogInput
            ? delivered
              ? "قوانین چندبازه‌ای آنالوگ ذخیره، همگام‌سازی و به دستگاه ارسال شدند."
              : "قوانین چندبازه‌ای ذخیره و همگام‌سازی شدند؛ اتصال MQTT برای ارسال آنی برقرار نیست."
            : delivered
              ? "شرط‌ها ذخیره، همگام‌سازی و به دستگاه ارسال شدند."
              : "شرط‌ها ذخیره و همگام‌سازی شدند؛ اتصال MQTT برای ارسال آنی برقرار نیست.",
          errorToast: "ذخیره قوانین ناموفق بود؛ اتصال Cloudflare را بررسی کن.",
        });
      } finally {
        saveInFlight.current = false;
        setSaving(null);
      }
    },
    [
      activeFlowGraph,
      manualSaveMode,
      segments,
      showToast,
      updateSegmentRule,
      validateAndPrepareRule,
    ],
  );

  const handleSaveAllDirty = useCallback(async () => {
    const dirtySegments = inputSegments.filter((seg) => dirtySegmentIds.has(seg.id));
    if (
      !dirtySegments.length ||
      saveInFlight.current ||
      !canBridgeUserEditHardwareConfig(getActiveAuthUserSnapshot())
    )
      return;

    const preparedList: Array<{
      segment: Segment;
      nextRule: SegmentRule;
      draft: SegmentRule;
      workerRequired: boolean;
    }> = [];
    for (const seg of dirtySegments) {
      const draft = localRules[seg.id] ?? getOriginalSegmentRule(seg);
      const prepared = validateAndPrepareRule(seg, draft);
      if (prepared.error || !prepared.nextRule) {
        setSelectedSegmentId(seg.id);
        showToast(prepared.error ?? "خطا در اعتبارسنجی قوانین", "error");
        return;
      }
      preparedList.push({
        segment: seg,
        draft,
        nextRule: prepared.nextRule,
        workerRequired: doesSegmentRuleRequireWorker(seg, prepared.nextRule),
      });
    }

    saveInFlight.current = true;
    setSaving("batch");
    try {
      let mqttDeliveredCount = 0;
      let mqttTotalCount = 0;

      saveSegmentRuleEdits(
        preparedList.map(({ segment, nextRule }) => ({
          segmentId: segment.id,
          rule: nextRule,
          adcResolution: segment.adcResolution,
        })),
      );

      for (const { segment, nextRule, workerRequired } of preparedList) {
        updateSegmentRule(segment.id, nextRule);
        if (workerRequired) {
          continue;
        }
        mqttTotalCount += 1;
        const inputPin = Number(segment.pin);
        const delivered = isAnalogInputSegment(segment)
          ? publishUpdateAnalogRangeRulesCommand(inputPin, nextRule.analogRanges || [], segments)
          : publishUpdateRuleCommand(
              inputPin,
              nextRule.highActions || [],
              nextRule.lowActions || [],
              segments,
            );
        if (delivered) mqttDeliveredCount += 1;
      }

      void persistLocalEspConfigSnapshot();
      const storedDrafts = readStoredBoardRuleDrafts();
      let draftsChanged = false;

      for (const { segment } of preparedList) {
        if (storedDrafts.delete(segment.id)) {
          draftsChanged = true;
        }
      }

      if (draftsChanged) {
        writeStoredBoardRuleDrafts(storedDrafts);
      }

      setLocalRules((current) => {
        const remaining = { ...current };
        for (const { segment, draft } of preparedList) {
          if (current[segment.id] === draft) delete remaining[segment.id];
        }
        return remaining;
      });

      for (const seg of dirtySegments) {
        if (!isAnalogInputSegment(seg)) continue;
        const graph = draftGraphs[seg.id];
        if (!graph) continue;
        const unwiredRangeCount = countUnwiredAnalogRangeNodes(graph);
        if (unwiredRangeCount > 0) {
          showToast(
            `«${seg.title}»: ${unwiredRangeCount} بازه آستانه به گره ورودی متصل نیست و در قاعده اعمال نشد؛ پورت «سیگنال آنالوگ» را به بازه‌ها وصل کنید.`,
            "warning",
          );
        }
      }

      if (manualSaveMode) {
        showToast(
          `تغییرات ${preparedList.length} ورودی ذخیره شد؛ برای ارسال قوانین ابری تنظیمات را ثبت نهایی کن.`,
          "success",
        );
      } else {
        // Persist immediately so batched rule saves survive a refresh even when the
        // background config push has not run yet.
        await persistStoreConfigToCloudflare({
          successToast:
            mqttTotalCount > 0 && mqttDeliveredCount === mqttTotalCount
              ? `شرط‌های ${preparedList.length} ورودی ذخیره، همگام‌سازی و به دستگاه ارسال شدند.`
              : `شرط‌های ${preparedList.length} ورودی ذخیره و همگام‌سازی شدند${mqttTotalCount > 0 ? "؛ اتصال MQTT برای ارسال آنی برقرار نیست" : ""}.`,
          errorToast: "ذخیره قوانین ناموفق بود؛ اتصال Cloudflare را بررسی کن.",
        });
      }
    } finally {
      saveInFlight.current = false;
      setSaving(null);
    }
  }, [
    dirtySegmentIds,
    draftGraphs,
    inputSegments,
    localRules,
    manualSaveMode,
    segments,
    showToast,
    updateSegmentRule,
    validateAndPrepareRule,
  ]);

  const handleDiscardAllDirty = useCallback(() => {
    writeStoredBoardRuleDrafts(new Map());
    setLocalRules({});
    setDraftGraphs({});
    historyBySegmentRef.current.clear();
    setHistoryVersion((v) => v + 1);
    setSelection({ kind: "node", nodeId: "input-root" });
    showToast("تغییرات ذخیره‌نشده بازگردانی شدند.", "success");
  }, [showToast]);

  const handleDiscardActiveSegment = useCallback(() => {
    if (!activeSegment) return;
    const storedDrafts = readStoredBoardRuleDrafts();

    if (storedDrafts.delete(activeSegment.id)) {
      writeStoredBoardRuleDrafts(storedDrafts);
    }

    setLocalRules((prev) => {
      const next = { ...prev };
      delete next[activeSegment.id];
      return next;
    });
    setDraftGraphs((prev) => {
      const next = { ...prev };
      delete next[activeSegment.id];
      return next;
    });
    historyBySegmentRef.current.delete(activeSegment.id);
    setHistoryVersion((v) => v + 1);
    setSelection({ kind: "node", nodeId: "input-root" });
  }, [activeSegment]);

  const activeIndexInFiltered = activeSegment
    ? filteredSegments.findIndex((s) => s.id === activeSegment.id)
    : -1;

  const handleStepSegment = (delta: number) => {
    if (filteredSegments.length === 0) return;
    if (activeIndexInFiltered < 0) {
      const targetIdx = delta < 0 ? filteredSegments.length - 1 : 0;
      handleSelectSegment(filteredSegments[targetIdx].id);
      return;
    }
    const nextIdx =
      (activeIndexInFiltered + delta + filteredSegments.length) % filteredSegments.length;
    handleSelectSegment(filteredSegments[nextIdx].id);
  };

  const handleClearActiveSegment = useCallback(() => {
    setSelectedSegmentId(null);
    setSelection({ kind: "none" });
    setIsInspectorOpen(false);
  }, []);

  const viewTabs: Array<{
    id: ConditionStudioViewMode;
    label: string;
    icon: typeof Workflow;
  }> = [
    { id: "circuit", label: "مدار گره‌محور", icon: Workflow },
    { id: "matrix", label: "نقشه ۲۰×N", icon: Network },
    { id: "shared", label: "بوم مشترک", icon: Workflow },
  ];

  const handleSelectBlock = useCallback((next: FlowSelection, openInspector = false) => {
    setSelection(next);
    if (openInspector) setIsInspectorOpen(true);
  }, []);

  const getSharedOwner = useCallback(
    (globalId: string) => {
      const separator = globalId.indexOf("::");
      if (separator < 1) return null;
      const segmentId = globalId.slice(0, separator);
      const localId = globalId.slice(separator + 2);
      const owner = inputSegments.find((item) => item.id === segmentId) ?? null;
      return owner ? { owner, localId } : null;
    },
    [inputSegments],
  );

  const getSharedGraphAndRule = useCallback(
    (owner: Segment) => ({
      graph:
        draftGraphs[owner.id] ??
        hydrateFlowGraphFromRule(
          owner,
          localRules[owner.id] ?? getOriginalSegmentRule(owner),
          segments,
        ),
      rule: localRules[owner.id] ?? getOriginalSegmentRule(owner),
    }),
    [draftGraphs, localRules, segments],
  );

  const handleSharedSelect = useCallback(
    (next: FlowSelection, openInspector = false) => {
      if (next.kind === "none") {
        setSelection(next);
        setIsInspectorOpen(false);
        return;
      }
      const resolved = getSharedOwner(next.kind === "node" ? next.nodeId : next.edgeId);
      if (!resolved) return;
      setSelectedSegmentId(resolved.owner.id);
      setSelection(
        next.kind === "node"
          ? { kind: "node", nodeId: resolved.localId }
          : { kind: "edge", edgeId: resolved.localId },
      );
      if (openInspector) setIsInspectorOpen(true);
    },
    [getSharedOwner],
  );

  const handleSharedMoveNode = useCallback(
    (globalNodeId: string, x: number, y: number) => {
      const resolved = getSharedOwner(globalNodeId);
      if (!resolved) return;
      const { owner, localId } = resolved;
      const { graph, rule } = getSharedGraphAndRule(owner);
      const sharedRoot = sharedFlowGraph.nodes.find(
        (candidate) => candidate.segmentId === owner.id && candidate.kind === "input",
      );
      const localRoot = graph.nodes.find((candidate) => candidate.kind === "input");
      const yOffset = sharedRoot && localRoot ? sharedRoot.y - localRoot.y : 0;
      const localY = y - yOffset;
      const node = graph.nodes.find((candidate) => candidate.id === localId);
      if (!node || (node.x === x && node.y === localY)) return;
      pushHistorySnapshot(owner.id, graph, rule);
      setDraftGraphs((prev) => ({
        ...prev,
        [owner.id]: {
          ...graph,
          nodes: graph.nodes.map((candidate) =>
            candidate.id === localId ? { ...candidate, x, y: localY } : candidate,
          ),
        },
      }));
    },
    [getSharedGraphAndRule, getSharedOwner, pushHistorySnapshot, sharedFlowGraph],
  );

  const handleSharedUpdateNodeData = useCallback(
    (globalNodeId: string, updater: (node: FlowNode) => FlowNode["data"]) => {
      const resolved = getSharedOwner(globalNodeId);
      if (!resolved) return;
      const { owner, localId } = resolved;
      const { graph, rule } = getSharedGraphAndRule(owner);
      commitGraphEdit(owner, graph, rule, (draft) => {
        const index = draft.nodes.findIndex((node) => node.id === localId);
        if (index < 0) return null;
        const target = draft.nodes[index];
        draft.nodes[index] = { ...target, data: updater(target) };
        return draft;
      });
    },
    [commitGraphEdit, getSharedGraphAndRule, getSharedOwner],
  );

  const handleSharedDeleteNode = useCallback(
    (globalNodeId: string) => {
      const resolved = getSharedOwner(globalNodeId);
      if (!resolved || resolved.localId === "input-root") return;
      const { owner, localId } = resolved;
      const { graph, rule } = getSharedGraphAndRule(owner);
      commitGraphEdit(
        owner,
        graph,
        rule,
        (draft) => {
          if (!draft.nodes.some((node) => node.id === localId)) return null;
          draft.nodes = draft.nodes.filter((node) => node.id !== localId);
          draft.edges = draft.edges.filter(
            (edge) => edge.sourceNodeId !== localId && edge.targetNodeId !== localId,
          );
          return draft;
        },
        {
          nextSelection:
            selection.kind === "node" && selection.nodeId === localId
              ? { kind: "node", nodeId: "input-root" }
              : undefined,
        },
      );
    },
    [commitGraphEdit, getSharedGraphAndRule, getSharedOwner, selection],
  );

  const handleSharedDeleteEdge = useCallback(
    (globalEdgeId: string) => {
      const resolved = getSharedOwner(globalEdgeId);
      if (!resolved) return;
      const { owner, localId } = resolved;
      const { graph, rule } = getSharedGraphAndRule(owner);
      commitGraphEdit(
        owner,
        graph,
        rule,
        (draft) => {
          if (!draft.edges.some((edge) => edge.id === localId)) return null;
          draft.edges = draft.edges.filter((edge) => edge.id !== localId);
          return draft;
        },
        {
          nextSelection:
            selection.kind === "edge" && selection.edgeId === localId
              ? { kind: "node", nodeId: "input-root" }
              : undefined,
        },
      );
    },
    [commitGraphEdit, getSharedGraphAndRule, getSharedOwner, selection],
  );

  const handleSharedConnectPorts = useCallback(
    (
      sourceGlobalId: string,
      sourcePortId: string,
      targetGlobalId: string,
      targetPortId: string,
    ) => {
      const source = getSharedOwner(sourceGlobalId);
      const target = getSharedOwner(targetGlobalId);
      if (!source || !target) return false;
      if (source.owner.id !== target.owner.id) {
        showToast(
          "برای استفاده از ورودی دیگر در شرط، گره شرط مقصد را انتخاب کنید و منبع ورودی را در تنظیمات شرط کمکی مشخص کنید.",
          "info",
        );
        return false;
      }
      const { owner, localId: sourceNodeId } = source;
      const { localId: targetNodeId } = target;
      const { graph, rule } = getSharedGraphAndRule(owner);
      const check = canConnectFlowPorts(
        graph,
        owner,
        sourceNodeId,
        sourcePortId,
        targetNodeId,
        targetPortId,
        segments,
      );
      if (!check.ok) {
        showToast(check.reason ?? "اتصال بین این دو پورت مجاز نیست.", "error");
        return false;
      }
      const edgeId = createFlowId("edge");
      return commitGraphEdit(owner, graph, rule, (draft) => {
        draft.edges = draft.edges.filter(
          (edge) => !(edge.targetNodeId === targetNodeId && edge.targetPortId === targetPortId),
        );
        draft.edges.push({
          id: edgeId,
          sourceNodeId,
          sourcePortId,
          targetNodeId,
          targetPortId,
        });
        return draft;
      });
    },
    [commitGraphEdit, getSharedGraphAndRule, getSharedOwner, segments, showToast],
  );

  const handleSharedDropPaletteNode = useCallback(
    (payload: ConditionPaletteDragPayload, worldX?: number, worldY?: number) => {
      const owner = sharedActiveSegment;
      if (!owner || payload.kind === "input") return;
      const { graph, rule } = getSharedGraphAndRule(owner);
      const sharedRoot = sharedFlowGraph.nodes.find(
        (candidate) => candidate.segmentId === owner.id && candidate.kind === "input",
      );
      const localRoot = graph.nodes.find((candidate) => candidate.kind === "input");
      const yOffset = sharedRoot && localRoot ? sharedRoot.y - localRoot.y : 0;
      const coords =
        worldX !== undefined && worldY !== undefined
          ? { x: worldX, y: worldY - yOffset }
          : computeNextNodeCoords(graph, payload.kind, selection);
      const newNode = createFlowNodeFromPayload(
        payload,
        owner,
        segments,
        pinsPwmResolution,
        coords.x,
        coords.y,
      );
      commitGraphEdit(
        owner,
        graph,
        rule,
        (draft) => {
          draft.nodes.push(newNode);
          return draft;
        },
        { nextSelection: { kind: "node", nodeId: newNode.id } },
      );
    },
    [
      commitGraphEdit,
      getSharedGraphAndRule,
      pinsPwmResolution,
      segments,
      selection,
      sharedActiveSegment,
      sharedFlowGraph,
    ],
  );

  return (
    <section
      aria-labelledby="board-workflow-heading"
      className="relative flex size-full min-h-0 flex-1 flex-col overflow-clip bg-bg-main"
    >
      <h2 id="board-workflow-heading" className="sr-only">
        ویرایش گردش‌های برد
      </h2>

      {/* Workflows-Style Top Studio Header Bar */}
      <div
        dir="rtl"
        onPointerDown={(e) => e.stopPropagation()}
        className="relative z-40 flex min-h-12 w-full shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-1.5 border-b border-border-color bg-card-bg-solid px-2.5 py-1.5 sm:h-12 sm:flex-nowrap sm:px-3 sm:py-0"
      >
        {/* Right side in RTL: Active Input Selector + Prev/Next + View Mode Tabs + Undo/Redo + Batch Save */}
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 sm:flex-initial sm:flex-nowrap sm:gap-2">
          {inputSegments.length > 0 && (
            <div className="flex min-w-[170px] flex-1 items-center gap-1 sm:min-w-0 sm:flex-initial">
              {activeSegment ? (
                <div className="flex min-w-0 items-center gap-1">
                  <span className="truncate text-sm font-bold text-text-primary">
                    {dirtySegmentIds.has(activeSegment.id) && (
                      <>
                        <span aria-hidden="true">• </span>
                        <span className="sr-only">تغییرات ذخیره‌نشده: </span>
                      </>
                    )}
                    <bdi>{activeSegment.title}</bdi>
                  </span>
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <button
                          type="button"
                          onClick={handleClearActiveSegment}
                          aria-label="بستن ورودی فعلی"
                          title="تغییر ورودی"
                          className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md border border-border-color bg-bg-main text-text-secondary transition-colors hover:border-accent3 hover:text-text-primary"
                        >
                          <X className="size-3.5" aria-hidden="true" />
                        </button>
                      }
                    />
                    <TooltipContent>تغییر ورودی</TooltipContent>
                  </Tooltip>
                </div>
              ) : (
                <span className="truncate text-xs font-semibold text-text-secondary">
                  ورودی انتخاب نشده
                </span>
              )}

              <div className="hidden items-center gap-0.5 sm:flex">
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <button
                        type="button"
                        disabled={filteredSegments.length <= 1}
                        onClick={() => handleStepSegment(-1)}
                        aria-label="ورودی قبلی"
                        className="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg border border-border-color bg-bg-main text-text-secondary transition-colors hover:border-accent3 hover:text-text-primary disabled:opacity-35"
                      >
                        <ChevronRight className="size-3.5" aria-hidden="true" />
                      </button>
                    }
                  />
                  <TooltipContent>ورودی قبلی</TooltipContent>
                </Tooltip>

                <Tooltip>
                  <TooltipTrigger
                    render={
                      <button
                        type="button"
                        disabled={filteredSegments.length <= 1}
                        onClick={() => handleStepSegment(1)}
                        aria-label="ورودی بعدی"
                        className="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg border border-border-color bg-bg-main text-text-secondary transition-colors hover:border-accent3 hover:text-text-primary disabled:opacity-35"
                      >
                        <ChevronLeft className="size-3.5" aria-hidden="true" />
                      </button>
                    }
                  />
                  <TooltipContent>ورودی بعدی</TooltipContent>
                </Tooltip>
              </div>
            </div>
          )}

          {/* Segmented View Switch */}
          <div
            role="tablist"
            aria-label="ابزارهای گردش برد"
            className="inline-flex shrink-0 items-center gap-0.5 rounded-lg border border-border-color bg-bg-main p-0.5"
          >
            {viewTabs.map((tab) => {
              const TabIcon = tab.icon;
              const isActive = viewMode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setViewMode(tab.id)}
                  className={`inline-flex h-7 cursor-pointer items-center gap-1 whitespace-nowrap rounded-md px-2 text-[11px] font-semibold transition-colors ${
                    isActive
                      ? "bg-accent3 text-accent3-foreground shadow-2xs"
                      : "text-text-secondary hover:text-text-primary"
                  }`}
                >
                  <TabIcon className="size-3 shrink-0" aria-hidden="true" />
                  <span className="hidden md:inline">{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Undo / Redo Header Controls */}
          {inputSegments.length > 0 && viewMode === "circuit" && (
            <div className="flex shrink-0 items-center gap-0.5 border-s border-border-color ps-1.5">
              <Tooltip>
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      disabled={!activeHistoryStats.canUndo}
                      onClick={handleUndo}
                      aria-label="بازگشت به مرحله قبل (Ctrl+Z)"
                      className="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg border border-border-color bg-bg-main text-text-secondary transition-colors hover:border-accent3 hover:text-text-primary disabled:opacity-35"
                    >
                      <Undo2 className="size-3.5" aria-hidden="true" />
                    </button>
                  }
                />
                <TooltipContent>برگشت به عقب (Ctrl+Z)</TooltipContent>
              </Tooltip>

              <Tooltip>
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      disabled={!activeHistoryStats.canRedo}
                      onClick={handleRedo}
                      aria-label="رفتن به مرحله بعد (Ctrl+Y)"
                      className="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg border border-border-color bg-bg-main text-text-secondary transition-colors hover:border-accent3 hover:text-text-primary disabled:opacity-35"
                    >
                      <Redo2 className="size-3.5" aria-hidden="true" />
                    </button>
                  }
                />
                <TooltipContent>رفتن به جلو (Ctrl+Y)</TooltipContent>
              </Tooltip>
            </div>
          )}

          {/* Dirty Batch Save & Discard inline action */}
          {dirtySegmentIds.size > 0 && (
            <div className="flex shrink-0 items-center gap-1 border-s border-border-color ps-1.5">
              <button
                type="button"
                disabled={saving !== null}
                onClick={() => void handleSaveAllDirty()}
                className="inline-flex h-8 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg bg-warning px-2.5 text-[11px] font-bold text-black transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                <Save className="size-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {saving === "batch" ? "در حال ثبت…" : `ثبت همه (${dirtySegmentIds.size})`}
                </span>
              </button>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      disabled={saving !== null}
                      onClick={handleDiscardAllDirty}
                      aria-label="لغو همه تغییرات ذخیره‌نشده"
                      className="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg border border-border-color bg-bg-main text-text-secondary hover:border-destructive/50 hover:text-destructive"
                    >
                      <RotateCcw className="size-3.5" aria-hidden="true" />
                    </button>
                  }
                />
                <TooltipContent>لغو همه تغییرات ذخیره‌نشده</TooltipContent>
              </Tooltip>
            </div>
          )}
        </div>

        {/* Left side in RTL: Test Simulator + Inspector Toggle + Palette Toggle */}
        <div className="flex w-full shrink-0 items-center justify-between gap-1.5 sm:w-auto sm:justify-end sm:gap-2">
          {inputSegments.length > 0 && viewMode === "circuit" && (
            <>
              <button
                type="button"
                aria-pressed={simulation.enabled}
                onClick={() =>
                  setSimulation((prev) => ({
                    ...prev,
                    enabled: !prev.enabled,
                  }))
                }
                aria-label="تست آفلاین مدار"
                className={`inline-flex h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-success ${
                  simulation.enabled
                    ? "bg-success text-success-foreground shadow-xs hover:bg-success/90"
                    : "border border-success/45 bg-success/10 text-success hover:bg-success hover:text-success-foreground"
                }`}
              >
                <Play className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">
                  {simulation.enabled ? "شبیه‌ساز روشن" : "تست مدار"}
                </span>
              </button>

              <button
                type="button"
                aria-pressed={isInspectorOpen}
                onClick={() => setIsInspectorOpen((prev) => !prev)}
                aria-label="تنظیمات گره"
                className={`inline-flex h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border px-2 sm:px-2.5 text-xs font-bold transition-colors ${
                  isInspectorOpen
                    ? "border-accent3 bg-accent3-transparent text-accent3"
                    : "border-border-color bg-secondary text-text-primary hover:border-accent3"
                }`}
              >
                <SlidersHorizontal className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden lg:inline">تنظیمات گره</span>
              </button>

              <button
                type="button"
                aria-pressed={isPaletteOpen}
                onClick={() => setPaletteOverride(!isPaletteOpen)}
                aria-label="کتابخانه گره‌ها و ورودی‌ها"
                className={`inline-flex h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border px-2 sm:px-2.5 text-xs font-bold transition-colors ${
                  isPaletteOpen
                    ? "border-accent3 bg-accent3-transparent text-accent3"
                    : "border-border-color bg-secondary text-text-primary hover:border-accent3"
                }`}
              >
                <PanelLeft className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">کتابخانه گره‌ها</span>
                <span className="sm:hidden">گره‌ها</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Compact Execution Boundary Notice (mirrors WorkflowStudio.tsx) */}
      <div className="shrink-0 border-b border-border-color bg-card-bg/85 px-2.5 py-1.5 sm:px-3">
        <ExecutionBoundaryNotice kind="esp32" compact className="rounded-lg" />
      </div>

      {inputSegments.length === 0 ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <Effect
            fade
            slide={{ direction: "up", offset: 6 }}
            transition={{ duration: 0.18, ease: EASE_OUT }}
            className="w-full max-w-md space-y-2 rounded-2xl border border-dashed border-border-color bg-card-bg-solid px-6 py-8 text-center"
          >
            <Settings2 className="mx-auto size-6 text-text-muted opacity-60" />
            <p className="text-sm font-bold text-text-primary">قطعه ورودی ثبت نشده است</p>
            <p className="text-xs leading-relaxed text-text-muted">
              ابتدا در بخش «قطعات» یک ورودی دیجیتال یا سنسور آنالوگ بسازید تا در این استودیو سیم‌کشی
              شود.
            </p>
          </Effect>
        </div>
      ) : viewMode === "circuit" ? (
        <div className="relative min-h-0 flex-1 overflow-hidden">
          {/* Mobile & Tablet Overlay Palette Drawer */}
          {!isDesktop && (
            <ConditionInputRail
              isOpen={isPaletteOpen}
              onClose={() => setPaletteOverride(false)}
              segments={filteredSegments}
              allInputSegments={inputSegments}
              outputSegments={outputSegments}
              activeSegment={activeSegment}
              selectedSegmentId={activeSegment?.id ?? null}
              draftRules={localRules}
              dirtySegmentIds={dirtySegmentIds}
              searchQuery={searchQuery}
              kindFilter={kindFilter}
              componentFilter={componentFilter}
              statusFilter={statusFilter}
              onSearchQueryChange={setSearchQuery}
              onKindFilterChange={setKindFilter}
              onComponentFilterChange={setComponentFilter}
              onStatusFilterChange={setStatusFilter}
              onClearFilters={clearFilters}
              onSelectSegment={(id) => {
                handleSelectSegment(id);
                setPaletteOverride(false);
              }}
              onAddFlowNode={(payload) => {
                handleDropPaletteNode(payload);
                setPaletteOverride(false);
              }}
              totalCounts={totalCounts}
            />
          )}

          <ResizableSidebar
            dir="ltr"
            defaultWidth={292}
            mainMinWidth={320}
            sidebarOpen={isDesktop && isPaletteOpen}
            handleLabel="تغییر عرض کتابخانه گره‌ها"
            sidebar={
              isDesktop ? (
                <ConditionInputRail
                  embedded
                  isOpen={isPaletteOpen}
                  onClose={() => setPaletteOverride(false)}
                  segments={filteredSegments}
                  allInputSegments={inputSegments}
                  outputSegments={outputSegments}
                  activeSegment={activeSegment}
                  selectedSegmentId={activeSegment?.id ?? null}
                  draftRules={localRules}
                  dirtySegmentIds={dirtySegmentIds}
                  searchQuery={searchQuery}
                  kindFilter={kindFilter}
                  componentFilter={componentFilter}
                  statusFilter={statusFilter}
                  onSearchQueryChange={setSearchQuery}
                  onKindFilterChange={setKindFilter}
                  onComponentFilterChange={setComponentFilter}
                  onStatusFilterChange={setStatusFilter}
                  onClearFilters={clearFilters}
                  onSelectSegment={handleSelectSegment}
                  onAddFlowNode={(payload) => handleDropPaletteNode(payload)}
                  totalCounts={totalCounts}
                />
              ) : null
            }
          >
            <div dir="rtl" className="relative flex size-full min-h-0 flex-1 overflow-hidden">
              {activeSegment ? (
                <>
                  <BoardWorkflowCanvas
                    key={activeSegment.id}
                    segment={activeSegment}
                    flowGraph={activeFlowGraph}
                    allSegments={segments}
                    selection={selection}
                    onSelect={handleSelectBlock}
                    onDropPaletteNode={handleDropPaletteNode}
                    onMoveNode={handleMoveNode}
                    onUpdateNodeData={handleUpdateNodeData}
                    onDeleteNode={handleDeleteNode}
                    onConnectPorts={handleConnectPorts}
                    onDeleteEdge={handleDeleteEdge}
                    canUndo={activeHistoryStats.canUndo}
                    canRedo={activeHistoryStats.canRedo}
                    onUndo={handleUndo}
                    onRedo={handleRedo}
                    simulation={simulation}
                    onSimulationChange={(patch) => setSimulation((prev) => ({ ...prev, ...patch }))}
                  />

                  <ConditionBlockInspector
                    key={activeSegment.id}
                    embedded={isWideInspector}
                    isOpen={isInspectorOpen}
                    onClose={() => setIsInspectorOpen(false)}
                    segment={activeSegment}
                    rule={activeRule}
                    flowGraph={activeFlowGraph}
                    selection={selection}
                    isDirty={dirtySegmentIds.has(activeSegment.id)}
                    onSelect={setSelection}
                    onUpdateNodeData={handleUpdateNodeData}
                    onDeleteNode={handleDeleteNode}
                    onDeleteEdge={handleDeleteEdge}
                    onAddFlowNode={(payload) => handleDropPaletteNode(payload)}
                    onUpdateRule={updateRuleFromInspector}
                    saving={saving !== null}
                    onSaveSegment={() => void saveSingleSegment(activeSegment, activeRule)}
                    onDiscardSegment={handleDiscardActiveSegment}
                  />
                </>
              ) : filteredSegments.length > 0 ? (
                <div
                  dir="rtl"
                  data-testid="board-rules-input-picker"
                  className="custom-scrollbar flex flex-1 flex-col items-center justify-center overflow-y-auto bg-bg-main p-4 sm:p-6"
                >
                  <div className="w-full max-w-2xl rounded-2xl border border-border-color bg-card-bg-solid p-5 shadow-sm">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border-color pb-4">
                      <div>
                        <h3 className="heading-group">
                          یک ورودی را برای شرط‌گذاری انتخاب کنید
                        </h3>
                        <p className="mt-1 text-xs leading-relaxed text-text-secondary">
                          هیچ ورودی‌ای به‌صورت خودکار باز نشد تا مستقیماً پین مورد نظرتان را انتخاب
                          کنید.
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setViewMode("matrix")}
                        className="min-h-8 shrink-0 gap-1.5 px-3 text-xs font-semibold"
                      >
                        <Network className="size-3.5" aria-hidden="true" />
                        نقشه ۲۰×N
                      </Button>
                    </div>

                    <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {filteredSegments.map((seg) => {
                        const effectiveRule = localRules[seg.id] ?? getOriginalSegmentRule(seg);
                        const summary = summarizeSegmentRule(seg, effectiveRule);
                        const isAnalog = isAnalogInputSegment(seg);
                        const isDirty = dirtySegmentIds.has(seg.id);
                        return (
                          <button
                            key={seg.id}
                            type="button"
                            data-testid={`board-rules-pick-${seg.id}`}
                            onClick={() => handleSelectSegment(seg.id)}
                            className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-border-color bg-bg-main px-3.5 py-3 text-right transition-colors hover:border-accent3 hover:bg-card-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                {isDirty && (
                                  <span
                                    className="size-2 shrink-0 rounded-full bg-warning"
                                    role="img"
                                    aria-label="تغییرات ذخیره‌نشده"
                                  />
                                )}
                                <span className="truncate text-sm font-bold text-text-primary">
                                  <bdi>{seg.title}</bdi>
                                </span>
                              </div>
                              <div className="mt-1 flex items-center gap-2 text-[11px] text-text-secondary">
                                <span className="font-mono" dir="ltr">
                                  GPIO {seg.pin}
                                </span>
                                <span aria-hidden="true">•</span>
                                <span>{summary.hasRules ? `${summary.totalOutputs} خروجی` : "بدون شرط"}</span>
                              </div>
                            </div>
                            <span
                              className={`shrink-0 rounded-md px-2 py-0.5 font-mono text-[10px] font-bold ${
                                isAnalog
                                  ? "border border-warning/35 bg-warning/15 text-warning"
                                  : "border border-accent3/35 bg-accent3/15 text-accent3"
                              }`}
                            >
                              {isAnalog ? "AI" : "DI"}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
                  <p className="text-sm font-bold text-text-primary">
                    ورودی‌ای مطابق فیلتر فعلی پیدا نشد
                  </p>
                  <p className="text-xs text-text-secondary">
                    فیلتر جست‌وجو یا وضعیت شرط را تغییر دهید.
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={clearFilters}
                    className="mt-1 min-h-9 px-3 text-xs font-semibold"
                  >
                    نمایش همه ورودی‌ها
                  </Button>
                </div>
              )}
            </div>
          </ResizableSidebar>
        </div>
      ) : (
        <div
          data-canvas-scroll-area="true"
          className="custom-scrollbar min-h-0 flex-1 space-y-3 overflow-y-auto bg-bg-main p-3 sm:p-4"
        >
          {viewMode === "matrix" && (
            <ConditionSegmentFilters
              segments={inputSegments}
              searchQuery={searchQuery}
              kindFilter={kindFilter}
              componentFilter={componentFilter}
              filteredCount={baseFilteredSegments.length}
              onSearchQueryChange={setSearchQuery}
              onKindFilterChange={setKindFilter}
              onComponentFilterChange={setComponentFilter}
              onClearFilters={clearFilters}
            />
          )}

          {viewMode === "matrix" ? (
            <ConditionNetworkMatrix
              inputSegments={filteredSegments.length > 0 ? filteredSegments : baseFilteredSegments}
              allSegments={segments}
              draftRules={localRules}
              dirtySegmentIds={dirtySegmentIds}
              onOpenInputCircuit={(segId) => {
                handleSelectSegment(segId);
                setViewMode("circuit");
              }}
            />
          ) : (
            <div className="relative flex h-[min(72vh,900px)] min-h-[560px] flex-col overflow-hidden rounded-xl border border-border-color bg-bg-main">
              {sharedActiveSegment ? (
                <>
                  <div className="shrink-0 border-b border-border-color bg-card-bg-solid/90 px-3 py-2 text-[11px] leading-relaxed text-text-secondary">
                    تمام مدارهای ورودی در همین بوم قرار دارند. برای وابسته‌کردن شرط یک ورودی به ورودی‌های دیگر، گره «شرط کمکی» همان مدار را انتخاب کن و منبع ورودی‌ها را در بازرس تنظیم کن.
                  </div>
                  <BoardWorkflowCanvas
                    segment={sharedActiveSegment}
                    flowGraph={sharedFlowGraph}
                    nodeSegments={sharedNodeSegments}
                    multiSegmentMode
                    allSegments={segments}
                    selection={sharedSelection}
                    onSelect={handleSharedSelect}
                    onDropPaletteNode={handleSharedDropPaletteNode}
                    onMoveNode={handleSharedMoveNode}
                    onUpdateNodeData={handleSharedUpdateNodeData}
                    onDeleteNode={handleSharedDeleteNode}
                    onConnectPorts={handleSharedConnectPorts}
                    onDeleteEdge={handleSharedDeleteEdge}
                    canUndo={activeHistoryStats.canUndo}
                    canRedo={activeHistoryStats.canRedo}
                    onUndo={handleUndo}
                    onRedo={handleRedo}
                    simulation={{ ...simulation, enabled: false }}
                    onSimulationChange={(patch) =>
                      setSimulation((prev) => ({ ...prev, ...patch }))
                    }
                  />
                  <ConditionBlockInspector
                    key={activeSegment?.id ?? sharedActiveSegment.id}
                    embedded={isWideInspector}
                    isOpen={isInspectorOpen && Boolean(activeSegment)}
                    onClose={() => setIsInspectorOpen(false)}
                    segment={activeSegment ?? sharedActiveSegment}
                    rule={activeSegment ? activeRule : getOriginalSegmentRule(sharedActiveSegment)}
                    flowGraph={activeSegment ? activeFlowGraph : sharedFlowGraph}
                    selection={activeSegment ? selection : { kind: "none" }}
                    isDirty={activeSegment ? dirtySegmentIds.has(activeSegment.id) : false}
                    onSelect={setSelection}
                    onUpdateNodeData={handleUpdateNodeData}
                    onDeleteNode={handleDeleteNode}
                    onDeleteEdge={handleDeleteEdge}
                    onAddFlowNode={handleDropPaletteNode}
                    onUpdateRule={updateRuleFromInspector}
                    saving={saving !== null}
                    onSaveSegment={() => {
                      if (activeSegment) void saveSingleSegment(activeSegment, activeRule);
                    }}
                    onDiscardSegment={handleDiscardActiveSegment}
                  />
                </>
              ) : (
                <div className="flex flex-1 items-center justify-center text-xs text-text-muted">
                  ورودی‌ای برای نمایش وجود ندارد.
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
