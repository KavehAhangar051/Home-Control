"use client";

import {
  type KeyboardEvent as ReactKeyboardEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Effect } from "@/components/animate-ui/primitives/effects";
import { ResizableSidebar } from "@/components/microinteractions";
import { Button } from "@/components/ui/button";
import {
  Layers,
  Network,
  PanelLeft,
  Play,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Workflow,
  X,
} from "@/components/ui/dashboard-direct-icons";
import { Settings2 } from "@/components/ui/hugeicons-groups/shell";
import { Select } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { type Segment, type SegmentRule, useLivePinSnapshot, useTrackedPins } from "@/features/iot";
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
  cloneFlowGraph,
  cloneSegmentRule,
  compileFlowGraphToRule,
  composeConditionFlowGraphs,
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
  const updateSegmentRule = useIoTStore((state) => state.updateSegmentRule);
  const showToast = useIoTStore((state) => state.showToast);
  const manualSaveMode = useIoTStore((state) => state.manualSaveMode);

  // Layout follows the panel's own width, so a narrow workspace behaves like a phone
  // even on a wide screen. Until the first measurement lands, the viewport decides.
  const rootRef = useRef<HTMLElement | null>(null);
  const [panelWidth, setPanelWidth] = useState(0);
  const viewportDesktop = useMediaQuery("(min-width: 768px)");

  useEffect(() => {
    const element = rootRef.current;

    if (!element || typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;

      if (typeof width === "number") setPanelWidth(Math.round(width));
    });

    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const effectivePanelWidth = panelWidth > 0 ? panelWidth : viewportDesktop ? 900 : 375;
  const isDesktop = effectivePanelWidth >= 760;
  // Side-by-side inspector only when enough canvas stays editable next to it.
  const isWideInspector = effectivePanelWidth >= 1100;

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
  const inputPins = useTrackedPins(inputSegments.map((segment) => segment.pin));
  const { pinsAnalogValue } = useLivePinSnapshot(inputPins, {
    state: false,
    resolution: false,
  });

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
        ...(draftGraphs[segId] !== undefined ? { graph: draftGraphs[segId] } : {}),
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
      if (!segmentId) return;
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
            const existingRoot = rootIdx >= 0 ? draft.nodes[rootIdx] : undefined;
            if (existingRoot) {
              draft.nodes[rootIdx] = { ...existingRoot, x: worldX, y: worldY };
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
        if (!target) return null;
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
        selection.kind === "node" && selection.nodeId === nodeId
          ? { nextSelection: { kind: "node", nodeId: "input-root" } }
          : {},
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
          const dstNode = dstIdx >= 0 ? draft.nodes[dstIdx] : undefined;
          if (dstNode && dstNode.kind === "output") {
            const outData = dstNode.data as FlowOutputData;
            if (sourcePortId === "out-prop") {
              draft.nodes[dstIdx] = {
                ...dstNode,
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
                ...dstNode,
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
        selection.kind === "edge" && selection.edgeId === edgeId
          ? { nextSelection: { kind: "node", nodeId: "input-root" } }
          : {},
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
          {
            segmentId: segment.id,
            rule: nextRule,
            ...(segment.adcResolution !== undefined
              ? { adcResolution: segment.adcResolution }
              : {}),
          },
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
            `${unwiredRangeCount} بازه آستانه به گره ورودی متصل نیست و در شرط برد اعمال نشد؛ پورت «سیگنال آنالوگ» را به بازه‌ها وصل کن.`,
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
          ...(segment.adcResolution !== undefined
            ? { adcResolution: segment.adcResolution }
            : {}),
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
            `«${seg.title}»: ${unwiredRangeCount} بازه آستانه به گره ورودی متصل نیست و در شرط برد اعمال نشد؛ پورت «سیگنال آنالوگ» را به بازه‌ها وصل کن.`,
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

  const handleClearActiveSegment = useCallback(() => {
    setSelectedSegmentId(null);
    setSelection({ kind: "none" });
    setIsInspectorOpen(false);
  }, []);

  const viewTabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleViewTabKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const tabIds = viewTabs.map((tab) => tab.id);
    const currentIndex = tabIds.indexOf(viewMode);

    if (currentIndex < 0) return;

    let nextIndex: number | null = null;

    // RTL: the left arrow walks forward through the visual order.
    if (event.key === "ArrowLeft") nextIndex = (currentIndex + 1) % tabIds.length;
    else if (event.key === "ArrowRight") {
      nextIndex = (currentIndex - 1 + tabIds.length) % tabIds.length;
    } else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = tabIds.length - 1;

    if (nextIndex === null) return;

    const nextTabId = tabIds[nextIndex];
    if (!nextTabId) return;

    event.preventDefault();
    setViewMode(nextTabId);
    viewTabRefs.current[nextIndex]?.focus();
  };

  const viewTabs: Array<{
    id: ConditionStudioViewMode;
    label: string;
    icon: typeof Workflow;
  }> = [
    { id: "circuit", label: "مدار گره‌محور", icon: Workflow },
    { id: "matrix", label: "نقشهٔ اتصال‌ها", icon: Network },
    { id: "shared", label: "بوم مشترک", icon: Layers },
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
        if (!target) return null;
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
        selection.kind === "node" && selection.nodeId === localId
          ? { nextSelection: { kind: "node", nodeId: "input-root" } }
          : {},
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
        selection.kind === "edge" && selection.edgeId === localId
          ? { nextSelection: { kind: "node", nodeId: "input-root" } }
          : {},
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
          "برای استفاده از ورودی دیگر در شرط، گره شرط مقصد را انتخاب کن و منبع ورودی را در تنظیمات شرط کمکی مشخص کن.",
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
      ref={rootRef}
      aria-labelledby="board-workflow-heading"
      className="@container/board-rules relative flex size-full min-h-0 flex-1 flex-col overflow-clip bg-bg-main"
    >
      <h2 id="board-workflow-heading" className="sr-only">
        شرط‌های برد
      </h2>

      {/* Adaptive studio toolbar — same shell as WorkflowHeaderBar, two rows on narrow panels */}
      <div
        dir="rtl"
        onPointerDown={(e) => e.stopPropagation()}
        className="relative z-40 w-full shrink-0 border-b border-border-color bg-card-bg-solid"
      >
        <div className="flex flex-col gap-1.5 px-2 py-2 @min-[760px]/board-rules:flex-row @min-[760px]/board-rules:items-center @min-[760px]/board-rules:justify-between @min-[760px]/board-rules:gap-2 @min-[760px]/board-rules:px-3 @min-[760px]/board-rules:py-1.5">
          {/* Current input + pending edits */}
          <div className="flex min-w-0 items-center gap-1.5">
            {inputSegments.length > 0 && (
              <div className="flex min-w-0 flex-1 items-center gap-1 @min-[760px]/board-rules:flex-none">
                <Select
                  size="md"
                  aria-label="انتخاب ورودی برای شرط‌گذاری"
                  value={activeSegment?.id ?? ""}
                  onChange={(event) => handleSelectSegment(event.target.value)}
                  wrapperClassName="min-w-0 flex-1 @min-[760px]/board-rules:w-[clamp(9rem,20vw,13rem)] @min-[760px]/board-rules:flex-none"
                  className="font-bold"
                >
                  {!activeSegment && <option value="">انتخاب ورودی…</option>}
                  {inputSegments.map((seg) => (
                    <option key={seg.id} value={seg.id}>
                      {dirtySegmentIds.has(seg.id) ? "• " : ""}
                      {seg.title} · GPIO {seg.pin}
                    </option>
                  ))}
                </Select>

                {activeSegment && (
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <button
                          type="button"
                          onClick={handleClearActiveSegment}
                          aria-label="بستن ورودی فعلی"
                          className="touch-target inline-flex shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border-color bg-bg-main text-text-secondary transition-colors hover:border-accent3 hover:text-text-primary @min-[760px]/board-rules:size-8 @min-[760px]/board-rules:min-h-0 @min-[760px]/board-rules:min-w-0"
                        >
                          <X
                            className="size-4 @min-[760px]/board-rules:size-3.5"
                            aria-hidden="true"
                          />
                        </button>
                      }
                    />
                    <TooltipContent>انتخاب ورودی دیگر</TooltipContent>
                  </Tooltip>
                )}
              </div>
            )}

            {/* Pending edits stay next to the title so the save action is never off-screen */}
            {dirtySegmentIds.size > 0 && (
              <div className="ms-auto flex shrink-0 items-center gap-1 @min-[760px]/board-rules:ms-0">
                <button
                  type="button"
                  disabled={saving !== null}
                  onClick={() => void handleSaveAllDirty()}
                  className="inline-flex h-11 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg bg-warning px-2.5 text-xs font-bold text-black transition-opacity hover:opacity-90 disabled:opacity-50 @min-[760px]/board-rules:h-7 @min-[760px]/board-rules:px-2 @min-[760px]/board-rules:text-micro"
                >
                  <Save className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>{saving === "batch" ? "در حال ثبت…" : `ثبت ${dirtySegmentIds.size}`}</span>
                </button>
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <button
                        type="button"
                        disabled={saving !== null}
                        onClick={handleDiscardAllDirty}
                        aria-label="لغو تغییرات ذخیره‌نشده"
                        className="touch-target inline-flex cursor-pointer items-center justify-center rounded-lg border border-border-color bg-bg-main text-text-secondary hover:border-destructive/50 hover:text-destructive @min-[760px]/board-rules:size-7 @min-[760px]/board-rules:min-h-0 @min-[760px]/board-rules:min-w-0"
                      >
                        <RotateCcw
                          className="size-4 @min-[760px]/board-rules:size-3.5"
                          aria-hidden="true"
                        />
                      </button>
                    }
                  />
                  <TooltipContent>لغو تغییرات ذخیره‌نشده</TooltipContent>
                </Tooltip>
              </div>
            )}
          </div>

          {/* View switch + studio tools */}
          <div className="flex min-w-0 items-center gap-1.5 @min-[760px]/board-rules:flex-none">
            <div
              role="tablist"
              aria-label="نمای شرط‌های برد"
              onKeyDown={handleViewTabKeyDown}
              className="inline-flex min-w-0 flex-1 items-center gap-0.5 rounded-lg border border-border-color bg-bg-main p-0.5 @min-[760px]/board-rules:flex-none"
            >
              {viewTabs.map((tab) => {
                const TabIcon = tab.icon;
                const isActive = viewMode === tab.id;
                return (
                  <Tooltip key={tab.id}>
                    <TooltipTrigger
                      render={
                        <button
                          ref={(element) => {
                            viewTabRefs.current[viewTabs.indexOf(tab)] = element;
                          }}
                          type="button"
                          role="tab"
                          id={`board-rules-tab-${tab.id}`}
                          aria-controls={`board-rules-panel-${tab.id}`}
                          aria-selected={isActive}
                          aria-label={tab.label}
                          tabIndex={isActive ? 0 : -1}
                          onClick={() => setViewMode(tab.id)}
                          className={`inline-flex h-11 min-w-0 flex-1 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 @min-[760px]/board-rules:h-7 @min-[760px]/board-rules:flex-none @min-[760px]/board-rules:gap-1 @min-[760px]/board-rules:px-2 @min-[760px]/board-rules:text-micro ${
                            isActive
                              ? "bg-accent3 text-accent3-foreground shadow-2xs"
                              : "text-text-secondary hover:bg-secondary hover:text-text-primary"
                          }`}
                        >
                          <TabIcon
                            className="size-4 shrink-0 @min-[760px]/board-rules:size-3.5"
                            aria-hidden="true"
                          />
                          <span className="hidden truncate @min-[560px]/board-rules:inline">
                            {tab.label}
                          </span>
                        </button>
                      }
                    />
                    <TooltipContent>{tab.label}</TooltipContent>
                  </Tooltip>
                );
              })}
            </div>

            {inputSegments.length > 0 && viewMode === "circuit" && (
              <div className="flex shrink-0 items-center gap-1">
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <button
                        type="button"
                        aria-pressed={simulation.enabled}
                        onClick={() =>
                          setSimulation((prev) => ({
                            ...prev,
                            enabled: !prev.enabled,
                          }))
                        }
                        aria-label={simulation.enabled ? "خاموش‌کردن شبیه‌ساز" : "روشن‌کردن شبیه‌ساز"}
                        className={`inline-flex h-11 min-w-11 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-success @min-[760px]/board-rules:h-8 @min-[760px]/board-rules:px-2.5 ${
                          simulation.enabled
                            ? "bg-success text-success-foreground shadow-xs hover:bg-success/90"
                            : "border border-success/45 bg-success/10 text-success hover:bg-success hover:text-success-foreground"
                        }`}
                      >
                        <Play
                          className="size-4 shrink-0 @min-[760px]/board-rules:size-3.5"
                          aria-hidden="true"
                        />
                        <span className="hidden @min-[980px]/board-rules:inline">
                          {simulation.enabled ? "شبیه‌ساز روشن" : "شبیه‌ساز"}
                        </span>
                      </button>
                    }
                  />
                  <TooltipContent>تست آفلاین مدار روی همین دستگاه</TooltipContent>
                </Tooltip>

                <Tooltip>
                  <TooltipTrigger
                    render={
                      <button
                        type="button"
                        aria-pressed={isInspectorOpen}
                        onClick={() => {
                          setIsInspectorOpen((prev) => {
                            if (!prev && !isDesktop) {
                              setPaletteOverride(false);
                            }

                            return !prev;
                          });
                        }}
                        aria-label="تنظیمات گره"
                        className={`inline-flex h-11 min-w-11 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border px-2 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 @min-[760px]/board-rules:h-8 @min-[760px]/board-rules:px-2.5 ${
                          isInspectorOpen
                            ? "border-accent3 bg-accent3-transparent text-accent3"
                            : "border-border-color bg-secondary text-text-primary hover:border-accent3"
                        }`}
                      >
                        <SlidersHorizontal
                          className="size-4 shrink-0 @min-[760px]/board-rules:size-3.5"
                          aria-hidden="true"
                        />
                        <span className="hidden @min-[980px]/board-rules:inline">تنظیمات گره</span>
                      </button>
                    }
                  />
                  <TooltipContent>تنظیمات گره انتخاب‌شده</TooltipContent>
                </Tooltip>

                <Tooltip>
                  <TooltipTrigger
                    render={
                      <button
                        type="button"
                        aria-pressed={isPaletteOpen}
                        onClick={() => {
                          if (!isPaletteOpen && !isDesktop) {
                            setIsInspectorOpen(false);
                          }

                          setPaletteOverride(!isPaletteOpen);
                        }}
                        aria-label="کتابخانه گره‌ها و ورودی‌ها"
                        className={`inline-flex h-11 min-w-11 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border px-2 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 @min-[760px]/board-rules:h-8 @min-[760px]/board-rules:px-2.5 ${
                          isPaletteOpen
                            ? "border-accent3 bg-accent3-transparent text-accent3"
                            : "border-border-color bg-secondary text-text-primary hover:border-accent3"
                        }`}
                      >
                        <PanelLeft
                          className="size-4 shrink-0 @min-[760px]/board-rules:size-3.5"
                          aria-hidden="true"
                        />
                        <span className="hidden @min-[860px]/board-rules:inline">
                          کتابخانه گره‌ها
                        </span>
                      </button>
                    }
                  />
                  <TooltipContent>کتابخانه گره‌ها و ورودی‌ها</TooltipContent>
                </Tooltip>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Compact Execution Boundary Notice (mirrors WorkflowStudio.tsx) */}
      <div className="shrink-0 border-b border-border-color bg-card-bg/85 px-2 py-1.5 @min-[760px]/board-rules:px-3">
        <ExecutionBoundaryNotice kind="esp32" compact className="rounded-lg" />
      </div>

      {inputSegments.length === 0 ? (
        <div className="custom-scrollbar flex flex-1 items-center justify-center overflow-y-auto p-3 @min-[460px]/board-rules:p-6">
          <Effect
            fade
            slide={{ direction: "up", offset: 6 }}
            transition={{ duration: 0.18, ease: EASE_OUT }}
            className="w-full max-w-md space-y-2 rounded-2xl border border-dashed border-border-color bg-card-bg-solid px-4 py-7 text-center @min-[460px]/board-rules:px-6 @min-[460px]/board-rules:py-8"
          >
            <Settings2 className="mx-auto size-6 text-text-muted opacity-60" />
            <p className="text-sm font-bold text-balance text-text-primary">ورودی‌ای ثبت نشده است</p>
            <p className="text-xs leading-relaxed text-pretty text-text-muted">
              برای شروع، از بخش «قطعه‌ها» یک ورودی دیجیتال یا ورودی آنالوگ بساز؛ بعد همین‌جا برایش شرط
              بچین.
            </p>
          </Effect>
        </div>
      ) : viewMode === "circuit" ? (
        <div
          id="board-rules-panel-circuit"
          role="tabpanel"
          aria-labelledby="board-rules-tab-circuit"
          className="relative min-h-0 flex-1 overflow-hidden"
        >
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
                    sheetMode={!isDesktop}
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
                  className="custom-scrollbar flex flex-1 flex-col items-stretch overflow-y-auto bg-bg-main p-3 @min-[460px]/board-rules:items-center @min-[460px]/board-rules:justify-center @min-[460px]/board-rules:p-6"
                >
                  <div className="w-full max-w-2xl rounded-2xl border border-border-color bg-card-bg-solid p-3 shadow-sm @min-[460px]/board-rules:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border-color pb-3 @min-[460px]/board-rules:gap-3 @min-[460px]/board-rules:pb-4">
                      <div className="min-w-0 flex-1">
                        <h3 className="heading-group text-balance">برای کدام ورودی شرط بچینیم؟</h3>
                        <p className="mt-1 text-xs leading-relaxed text-pretty text-text-secondary">
                          ورودی مورد نظر را انتخاب کن تا مدار شرطش باز شود.
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setViewMode("matrix")}
                        className="min-h-11 shrink-0 gap-1.5 px-3 text-xs font-semibold @min-[460px]/board-rules:min-h-8"
                      >
                        <Network
                          className="size-4 @min-[460px]/board-rules:size-3.5"
                          aria-hidden="true"
                        />
                        نقشهٔ اتصال‌ها
                      </Button>
                    </div>

                    <div className="mt-3 grid grid-cols-1 gap-2 @min-[620px]/board-rules:mt-4 @min-[620px]/board-rules:grid-cols-2">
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
                            className="flex min-h-14 cursor-pointer items-center justify-between gap-3 rounded-xl border border-border-color bg-bg-main px-3.5 py-3 text-start transition-colors hover:border-accent3 hover:bg-card-hover-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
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
                              <div className="mt-1 flex items-center gap-2 text-xs text-text-secondary">
                                <span className="font-mono" dir="ltr">
                                  GPIO {seg.pin}
                                </span>
                                <span aria-hidden="true">•</span>
                                <span>
                                  {summary.hasRules ? `${summary.totalOutputs} خروجی` : "بدون شرط"}
                                </span>
                              </div>
                            </div>
                            <span
                              className={`shrink-0 rounded-md px-2 py-0.5 text-xs font-bold ${
                                isAnalog
                                  ? "border border-warning/35 bg-warning/15 text-warning"
                                  : "border border-accent3/35 bg-accent3/15 text-accent3"
                              }`}
                            >
                              {isAnalog ? "آنالوگ" : "دیجیتال"}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
                  <p className="text-sm font-bold text-balance text-text-primary">
                    ورودی‌ای با این فیلترها پیدا نشد
                  </p>
                  <p className="text-xs text-pretty text-text-secondary">
                    جست‌وجو یا فیلتر وضعیت را عوض کن.
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={clearFilters}
                    className="mt-1 min-h-11 px-3 text-xs font-semibold"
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
          id={`board-rules-panel-${viewMode}`}
          role="tabpanel"
          aria-labelledby={`board-rules-tab-${viewMode}`}
          data-canvas-scroll-area="true"
          className="custom-scrollbar min-h-0 flex-1 space-y-3 overflow-y-auto bg-bg-main p-2.5 @min-[460px]/board-rules:p-3 @min-[980px]/board-rules:p-4"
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

          {viewMode === "matrix" && filteredSegments.length === 0 && (
            <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-border-color bg-card-bg-solid p-6 text-center">
              <p className="text-sm font-bold text-balance text-text-primary">
                ورودی‌ای با این فیلترها پیدا نشد
              </p>
              <p className="text-xs text-pretty text-text-secondary">
                جست‌وجو یا فیلتر را تغییر دهید تا نقشه دوباره پر شود.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={clearFilters}
                className="mt-1 min-h-11 px-3 text-xs font-semibold"
              >
                نمایش همه ورودی‌ها
              </Button>
            </div>
          )}

          {viewMode === "matrix" && filteredSegments.length > 0 ? (
            <ConditionNetworkMatrix
              inputSegments={filteredSegments}
              allSegments={segments}
              draftRules={localRules}
              dirtySegmentIds={dirtySegmentIds}
              onOpenInputCircuit={(segId) => {
                handleSelectSegment(segId);
                setViewMode("circuit");
              }}
            />
          ) : (
            <div className="relative flex h-[min(72dvh,900px)] min-h-[420px] flex-col overflow-hidden rounded-xl border border-border-color bg-bg-main @min-[760px]/board-rules:min-h-[560px]">
              {sharedActiveSegment ? (
                <>
                  <div className="shrink-0 border-b border-border-color bg-card-bg-solid/90 px-3 py-2 text-xs leading-relaxed text-pretty text-text-secondary">
                    مدار همهٔ ورودی‌ها یک‌جا روی همین بوم است. برای وابسته‌کردن یک شرط به ورودی دیگر،
                    گره «شرط کمکی» را از همان مدار انتخاب کن و منبع را در بازرس تنظیم کن.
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
                    onSimulationChange={(patch) => setSimulation((prev) => ({ ...prev, ...patch }))}
                  />
                  <ConditionBlockInspector
                    key={activeSegment?.id ?? sharedActiveSegment.id}
                    embedded={isWideInspector}
                    sheetMode={!isDesktop}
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

          {/* Keeps the last card scrollable above the floating mobile dock. */}
          <div
            aria-hidden="true"
            className="h-[calc(var(--workspace-dock-clearance)-0.75rem)] shrink-0 md:hidden"
          />
        </div>
      )}
    </section>
  );
}
