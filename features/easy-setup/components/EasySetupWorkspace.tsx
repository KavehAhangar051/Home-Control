"use client";

import type React from "react";
import { Activity, useCallback, useEffect, useMemo, useState } from "react";
import { Tabs, TabsList, TabsTrigger } from "@/components/motion/tabs";
import { Button } from "@/components/ui/button";
import {
  Boxes,
  Cpu,
  Frame,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  X,
} from "@/components/ui/dashboard-direct-icons";
import { Input } from "@/components/ui/input";
import { createRetryableLazy } from "@/components/ui/retryable-lazy";
import { EASY_SETUP_TABS, type EasySetupTabId } from "@/features/dashboard";
import type { Macro, OutputDeviceCategory } from "@/features/iot";
import {
  isReadOnlyInputSegment,
  persistStoreConfigToCloudflare,
  segmentRuleScope,
  useBridgeAuthUser,
  useIoTStore,
} from "@/features/iot";
import type AddSegmentForm from "@/features/iot/public/AddSegmentForm";
import WorkflowStudio from "@/features/iot/public/WorkflowStudio";
import { startFlasher, stopFlasher, useLightingEngineSnapshot } from "@/features/lighting";
import BoardWorkflowEditor from "@/features/settings/public/BoardWorkflowEditor";
import { canBridgeUserEditHardwareConfig } from "@/lib/authSessionBridge";
import type { CommandOrigin } from "@/lib/iot/types";
import { cn } from "@/lib/utils";
import type {
  EasySetupCanvasLens,
  EasySetupCustomGroup,
  EasySetupEdge,
  EasySetupFrame,
  EasySetupNode,
} from "../model/easySetupTypes";
import {
  computeFrameBoundsForNodes,
  getNodeIdsInsideFrame,
  readEasySetupCustomGroups,
  readEasySetupFrames,
  summarizeCustomGroup,
  writeEasySetupCustomGroups,
  writeEasySetupFrames,
} from "../model/easySetupWorkspaceMeta";
import {
  clearEasySetupPositions,
  connectEasySetupNodes,
  disconnectEasySetupEdge,
  type EasySetupMutationDeps,
  readEasySetupPositions,
  writeEasySetupPositions,
} from "../model/systemActions";
import { buildEasySetupGraph, LIGHTING_STUDIO_NODE_ID } from "../model/systemGraphBuilder";
import { SystemGraphCanvas, type SystemGraphCanvasEmptyState } from "./SystemGraphCanvas";
import { SystemNodeInspector } from "./SystemNodeInspector";

const AddSegmentLazyForm = createRetryableLazy(
  () => import("@/features/iot/public/AddSegmentForm"),
);

export interface EasySetupWorkspaceProps {
  onAddSegment: React.ComponentProps<typeof AddSegmentForm>["onAddSegment"];
  onRemoveSegment: (id: string) => void;
  onTogglePin: (pin: string, origin: CommandOrigin) => void;
  onSetPinState: (
    pin: string,
    state: boolean,
    origin: CommandOrigin,
    preventMqtt?: boolean,
  ) => void;
  onSetPinAnalogValue: (pin: string, value: number, origin: CommandOrigin) => void;
  onUpdateSegmentMode: (segmentId: string, mode: "switch" | "push") => void;
  onUpdateOutputCategory: (segmentId: string, category: OutputDeviceCategory) => void;
  onExecuteMacro: (macro: Macro, origin: CommandOrigin) => void;
}

function isGraphLens(tab: EasySetupTabId): tab is EasySetupCanvasLens {
  return tab !== "board_rules" && tab !== "workflows";
}

function resolvePrimaryQuickActionId(lens: EasySetupCanvasLens, canEditHardware: boolean): string {
  if (lens === "macros") return "add-macro";

  if (lens === "system") return canEditHardware ? "add-aux" : "add-macro";

  return canEditHardware ? "add-segment" : "add-macro";
}

export default function EasySetupWorkspace({
  onAddSegment,
  onRemoveSegment,
  onTogglePin,
  onSetPinState,
  onSetPinAnalogValue,
  onUpdateSegmentMode,
  onUpdateOutputCategory,
  onExecuteMacro,
}: EasySetupWorkspaceProps) {
  const bridgeUser = useBridgeAuthUser();
  const canEditHardware = canBridgeUserEditHardwareConfig(bridgeUser);
  const scope = segmentRuleScope();

  const activeEasySetupTab = useIoTStore((s) => s.activeEasySetupTab);
  const setActiveEasySetupTab = useIoTStore((s) => s.setActiveEasySetupTab);
  const setActiveSettingsTab = useIoTStore((s) => s.setActiveSettingsTab);
  const setActiveAutomationsTab = useIoTStore((s) => s.setActiveAutomationsTab);
  const setActiveWorkspaceView = useIoTStore((s) => s.setActiveWorkspaceView);
  const openAuxNodeModal = useIoTStore((s) => s.openAuxNodeModal);
  const animationsEnabled = useIoTStore((s) => s.animationsEnabled);
  const showToast = useIoTStore((s) => s.showToast);

  const segments = useIoTStore((s) => s.segments);
  const setSegments = useIoTStore((s) => s.setSegments);
  const auxNodes = useIoTStore((s) => s.auxNodes);
  const hwModules = useIoTStore((s) => s.hwModules);
  const compositeDevices = useIoTStore((s) => s.compositeDevices);
  const macros = useIoTStore((s) => s.macros);
  const setMacros = useIoTStore((s) => s.setMacros);
  const voiceCommands = useIoTStore((s) => s.voiceCommands);
  const setVoiceCommands = useIoTStore((s) => s.setVoiceCommands);
  const automations = useIoTStore((s) => s.automations);
  const setAutomations = useIoTStore((s) => s.setAutomations);
  const pinsState = useIoTStore((s) => s.pinsState);
  const pinsAnalogValue = useIoTStore((s) => s.pinsAnalogValue);
  const pinsPwmResolution = useIoTStore((s) => s.pinsPwmResolution);
  const flasher = useLightingEngineSnapshot();

  const [searchQuery, setSearchQuery] = useState("");
  const [showQuickTools, setShowQuickTools] = useState(false);
  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);
  const [selectedFrameId, setSelectedFrameId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [showAddSegmentModal, setShowAddSegmentModal] = useState(false);
  const [boardInputRequest, setBoardInputRequest] = useState<{ segmentId: string }>();
  const [savedPositions, setSavedPositions] = useState(() => readEasySetupPositions(scope));
  const [frames, setFrames] = useState<EasySetupFrame[]>(() => readEasySetupFrames(scope));
  const [customGroups, setCustomGroups] = useState<EasySetupCustomGroup[]>(() =>
    readEasySetupCustomGroups(scope),
  );

  useEffect(() => {
    setSavedPositions(readEasySetupPositions(scope));
    setFrames(readEasySetupFrames(scope));
    setCustomGroups(readEasySetupCustomGroups(scope));
  }, [scope]);

  const visibleTabs = useMemo(
    () =>
      EASY_SETUP_TABS.filter((tab) => {
        if ((tab.id === "segments" || tab.id === "board_rules") && !canEditHardware) {
          return false;
        }

        return true;
      }),
    [canEditHardware],
  );

  const activeTab: EasySetupTabId = visibleTabs.some((t) => t.id === activeEasySetupTab)
    ? activeEasySetupTab
    : "all";

  const pinsStateMap = useMemo(() => new Map(Object.entries(pinsState)), [pinsState]);
  const pinsAnalogMap = useMemo(() => new Map(Object.entries(pinsAnalogValue)), [pinsAnalogValue]);

  const lens: EasySetupCanvasLens = isGraphLens(activeTab) ? activeTab : "all";

  const graph = useMemo(
    () =>
      buildEasySetupGraph({
        lens,
        segments,
        auxNodes,
        hwModules,
        compositeDevices,
        macros,
        voiceCommands,
        automations,
        customGroups,
        flasher,
        pinsState: pinsStateMap,
        pinsAnalog: pinsAnalogMap,
        savedPositions,
        searchQuery,
      }),
    [
      automations,
      auxNodes,
      compositeDevices,
      customGroups,
      flasher,
      hwModules,
      lens,
      macros,
      pinsAnalogMap,
      pinsStateMap,
      savedPositions,
      searchQuery,
      segments,
      voiceCommands,
    ],
  );

  const mutationDeps: EasySetupMutationDeps = useMemo(
    () => ({
      segments,
      macros,
      voiceCommands,
      automations,
      customGroups,
      flasher,
      pinsPwmResolution,
      setMacros,
      setVoiceCommands,
      setAutomations,
      showToast,
    }),
    [
      automations,
      customGroups,
      flasher,
      macros,
      pinsPwmResolution,
      segments,
      setAutomations,
      setMacros,
      setVoiceCommands,
      showToast,
      voiceCommands,
    ],
  );

  const selectedNodes = useMemo(() => {
    const idSet = new Set(selectedNodeIds);
    return graph.nodes.filter((n) => idSet.has(n.id));
  }, [graph.nodes, selectedNodeIds]);

  const selectedNode = selectedNodes.length === 1 ? selectedNodes[0] : null;

  const selectedFrame = useMemo(
    () => frames.find((f) => f.id === selectedFrameId) ?? null,
    [frames, selectedFrameId],
  );

  const selectedFrameEnclosedCount = useMemo(
    () => (selectedFrame ? getNodeIdsInsideFrame(graph.nodes, selectedFrame).length : 0),
    [graph.nodes, selectedFrame],
  );

  const selectedEdge = useMemo(
    () => graph.edges.find((e) => e.id === selectedEdgeId) ?? null,
    [graph.edges, selectedEdgeId],
  );

  const selectedEdgeSourceTitle = useMemo(
    () =>
      selectedEdge ? graph.nodes.find((n) => n.id === selectedEdge.sourceNodeId)?.title : undefined,
    [graph.nodes, selectedEdge],
  );

  const selectedEdgeTargetTitle = useMemo(
    () =>
      selectedEdge ? graph.nodes.find((n) => n.id === selectedEdge.targetNodeId)?.title : undefined,
    [graph.nodes, selectedEdge],
  );

  const persistFrames = useCallback(
    (updater: (prev: EasySetupFrame[]) => EasySetupFrame[]) => {
      setFrames((prev) => {
        const next = updater(prev);
        writeEasySetupFrames(scope, next);
        return next;
      });
    },
    [scope],
  );

  const persistCustomGroups = useCallback(
    (updater: (prev: EasySetupCustomGroup[]) => EasySetupCustomGroup[]) => {
      setCustomGroups((prev) => {
        const next = updater(prev);
        writeEasySetupCustomGroups(scope, next);
        return next;
      });
    },
    [scope],
  );

  const handleMoveNodesBatch = useCallback(
    (updates: ReadonlyArray<{ id: string; x: number; y: number }>) => {
      if (updates.length === 0) return;
      setSavedPositions((prev) => {
        const next = new Map(prev);
        for (const item of updates) {
          next.set(item.id, { x: item.x, y: item.y });
        }
        writeEasySetupPositions(scope, next);
        return next;
      });
    },
    [scope],
  );

  const handleMoveFrame = useCallback(
    (
      frameId: string,
      x: number,
      y: number,
      nodeUpdates: ReadonlyArray<{ id: string; x: number; y: number }>,
    ) => {
      persistFrames((prev) => prev.map((f) => (f.id === frameId ? { ...f, x, y } : f)));
      handleMoveNodesBatch(nodeUpdates);
    },
    [handleMoveNodesBatch, persistFrames],
  );

  const handleResizeFrame = useCallback(
    (frameId: string, width: number, height: number) => {
      persistFrames((prev) => prev.map((f) => (f.id === frameId ? { ...f, width, height } : f)));
    },
    [persistFrames],
  );

  const handleCreateFrameFromSelection = useCallback(() => {
    const id = `frame_${Date.now()}`;
    const maxBottom = graph.nodes.reduce((acc, node) => Math.max(acc, node.y + node.height), 120);
    const bounds = computeFrameBoundsForNodes(selectedNodes, {
      x: 48 + (frames.length % 4) * 36,
      y: Math.round(maxBottom + 36 + (frames.length % 4) * 28),
    });
    const nextFrame: EasySetupFrame = {
      id,
      title: `کادر ${frames.length + 1}`,
      color: "yellow",
      lineStyle: "dashed",
      ...bounds,
    };
    persistFrames((prev) => [...prev, nextFrame]);
    setSelectedFrameId(id);
    setSelectedNodeIds([]);
    setSelectedEdgeId(null);
    showToast("کادر ساخته شد. نام، رنگ و اندازه‌اش را از پنل تنظیمات عوض کن.", "success");
  }, [frames.length, graph.nodes, persistFrames, selectedNodes, showToast]);

  const handleUpdateFrame = useCallback(
    (frameId: string, patch: Partial<EasySetupFrame>) => {
      persistFrames((prev) => prev.map((f) => (f.id === frameId ? { ...f, ...patch } : f)));
    },
    [persistFrames],
  );

  const handleSelectFrameEnclosed = useCallback(
    (frameId: string) => {
      const target = frames.find((f) => f.id === frameId);
      if (!target) return;
      const ids = getNodeIdsInsideFrame(graph.nodes, target);
      setSelectedFrameId(null);
      setSelectedNodeIds(ids);
      setSelectedEdgeId(null);
    },
    [frames, graph.nodes],
  );

  const handleFitFrameToEnclosed = useCallback(
    (frameId: string) => {
      const target = frames.find((f) => f.id === frameId);
      if (!target) return;
      const enclosedIds = new Set(getNodeIdsInsideFrame(graph.nodes, target));
      const enclosedNodes = graph.nodes.filter((n) => enclosedIds.has(n.id));
      if (enclosedNodes.length === 0) {
        showToast("این کادر گره‌ای ندارد. اول گره‌ها را داخلش بگذار.", "info");
        return;
      }
      const bounds = computeFrameBoundsForNodes(enclosedNodes);
      handleUpdateFrame(frameId, bounds);
    },
    [frames, graph.nodes, handleUpdateFrame, showToast],
  );

  const handleDuplicateFrame = useCallback(
    (frameId: string) => {
      const target = frames.find((f) => f.id === frameId);
      if (!target) return;
      const id = `frame_${Date.now()}`;
      persistFrames((prev) => [
        ...prev,
        {
          ...target,
          id,
          title: `${target.title} (کپی)`,
          x: target.x + 36,
          y: target.y + 36,
        },
      ]);
      setSelectedFrameId(id);
      setSelectedNodeIds([]);
    },
    [frames, persistFrames],
  );

  const handleDeleteFrame = useCallback(
    (frameId: string) => {
      persistFrames((prev) => prev.filter((f) => f.id !== frameId));
      setSelectedFrameId((cur) => (cur === frameId ? null : cur));
      showToast("کادر حذف شد. گره‌های داخلش باقی ماندند.", "info");
    },
    [persistFrames, showToast],
  );

  const handleCreateCustomGroupFromSelection = useCallback(() => {
    const outputIds = selectedNodes
      .filter((n) => n.kind === "segment_output")
      .map((n) => n.entityId);
    const uniqueOutputIds = Array.from(new Set(outputIds));
    const id = `cgroup_${Date.now()}`;
    const newGroup: EasySetupCustomGroup = {
      id,
      title: `گره گروهی ${customGroups.length + 1}`,
      color: "yellow",
      memberSegmentIds: uniqueOutputIds,
    };
    persistCustomGroups((prev) => [...prev, newGroup]);
    setSelectedNodeIds([`cgroup:${id}`]);
    setSelectedFrameId(null);
    setSelectedEdgeId(null);
    showToast(
      uniqueOutputIds.length > 0
        ? `گره گروهی با ${uniqueOutputIds.length} خروجی ساخته شد.`
        : "گره گروهی ساخته شد. اعضایش را از پنل تنظیمات انتخاب کن.",
      "success",
    );
  }, [customGroups.length, persistCustomGroups, selectedNodes, showToast]);

  const handleUpdateCustomGroup = useCallback(
    (groupId: string, patch: Partial<EasySetupCustomGroup>) => {
      persistCustomGroups((prev) => prev.map((g) => (g.id === groupId ? { ...g, ...patch } : g)));
    },
    [persistCustomGroups],
  );

  const handleDuplicateCustomGroup = useCallback(
    (groupId: string) => {
      const target = customGroups.find((g) => g.id === groupId);
      if (!target) return;
      const id = `cgroup_${Date.now()}`;
      persistCustomGroups((prev) => [
        ...prev,
        {
          ...target,
          id,
          title: `${target.title} (کپی)`,
        },
      ]);
      setSelectedNodeIds([`cgroup:${id}`]);
      setSelectedFrameId(null);
      showToast("گره گروهی کپی شد.", "success");
    },
    [customGroups, persistCustomGroups, showToast],
  );

  const handleDeleteCustomGroup = useCallback(
    (groupId: string) => {
      persistCustomGroups((prev) => prev.filter((g) => g.id !== groupId));
      setSelectedNodeIds((prev) => prev.filter((id) => id !== `cgroup:${groupId}`));
      showToast("گره گروهی حذف شد. خروجی‌های اصلی باقی ماندند.", "info");
    },
    [persistCustomGroups, showToast],
  );

  const handleSetCustomGroupAllState = useCallback(
    (groupId: string, state: boolean) => {
      const group = customGroups.find((g) => g.id === groupId);
      if (!group) return;
      const summary = summarizeCustomGroup(group, segments, pinsStateMap);
      for (const seg of summary.memberSegments) {
        onSetPinState(seg.pin, state, "ui");
      }
      showToast(
        `${summary.memberCount} خروجی گروه «${group.title}» ${state ? "روشن" : "خاموش"} شد.`,
        "success",
      );
    },
    [customGroups, onSetPinState, pinsStateMap, segments, showToast],
  );

  const handleDuplicateSelectedBlock = useCallback(() => {
    const stamp = Date.now();
    const newNodeIds: string[] = [];
    const newMacros: typeof macros = [];
    const newVoices: typeof voiceCommands = [];
    const newAutos: typeof automations = [];
    const newGroups: EasySetupCustomGroup[] = [];
    const posUpdates: Array<{ id: string; x: number; y: number }> = [];

    selectedNodes.forEach((node, idx) => {
      if (node.kind === "macro") {
        const src = macros.find((m) => m.id === node.entityId);
        if (!src) return;
        const id = `macro_${stamp}_${idx}`;
        newMacros.push({
          ...src,
          id,
          title: `${src.title} (کپی)`,
          actions: src.actions.map((a) => ({ ...a })),
        });
        newNodeIds.push(`macro:${id}`);
        posUpdates.push({ id: `macro:${id}`, x: node.x + 42, y: node.y + 42 });
      } else if (node.kind === "voice") {
        const src = voiceCommands.find((v) => v.id === node.entityId);
        if (!src) return;
        const id = `voice_${stamp}_${idx}`;
        newVoices.push({
          ...src,
          id,
          phrase: `${src.phrase} ${idx + 2}`,
          actions: src.actions.map((a) => ({ ...a })),
        });
        newNodeIds.push(`voice:${id}`);
        posUpdates.push({ id: `voice:${id}`, x: node.x + 42, y: node.y + 42 });
      } else if (node.kind === "automation") {
        const src = automations.find((a) => a.id === node.entityId);
        if (!src) return;
        const id = `auto_${stamp}_${idx}`;
        newAutos.push({
          ...src,
          id,
          title: `${src.title} (کپی)`,
          actions: src.actions.map((a) => ({ ...a })),
        });
        newNodeIds.push(`automation:${id}`);
        posUpdates.push({ id: `automation:${id}`, x: node.x + 42, y: node.y + 42 });
      } else if (node.kind === "custom_group") {
        const src = customGroups.find((g) => g.id === node.entityId);
        if (!src) return;
        const id = `cgroup_${stamp}_${idx}`;
        newGroups.push({
          ...src,
          id,
          title: `${src.title} (کپی)`,
          memberSegmentIds: [...src.memberSegmentIds],
        });
        newNodeIds.push(`cgroup:${id}`);
        posUpdates.push({ id: `cgroup:${id}`, x: node.x + 42, y: node.y + 42 });
      }
    });

    if (newNodeIds.length === 0) {
      showToast(
        "این گره‌ها کپی نمی‌شوند. دکمه، فرمان صوتی، اتوماسیون یا گره گروهی انتخاب کن.",
        "warning",
      );
      return;
    }

    if (newMacros.length > 0) setMacros((prev) => [...prev, ...newMacros]);
    if (newVoices.length > 0) setVoiceCommands((prev) => [...prev, ...newVoices]);
    if (newAutos.length > 0) setAutomations((prev) => [...prev, ...newAutos]);
    if (newGroups.length > 0) persistCustomGroups((prev) => [...prev, ...newGroups]);
    handleMoveNodesBatch(posUpdates);
    setSelectedNodeIds(newNodeIds);
    showToast(`${newNodeIds.length} گره کپی شد.`, "success");
  }, [
    automations,
    customGroups,
    handleMoveNodesBatch,
    macros,
    persistCustomGroups,
    selectedNodes,
    setAutomations,
    setMacros,
    setVoiceCommands,
    showToast,
    voiceCommands,
  ]);

  const handleDeleteSelectedBlock = useCallback(() => {
    const macroIds = new Set(
      selectedNodes.filter((n) => n.kind === "macro").map((n) => n.entityId),
    );
    const voiceIds = new Set(
      selectedNodes.filter((n) => n.kind === "voice").map((n) => n.entityId),
    );
    const autoIds = new Set(
      selectedNodes.filter((n) => n.kind === "automation").map((n) => n.entityId),
    );
    const groupIds = new Set(
      selectedNodes.filter((n) => n.kind === "custom_group").map((n) => n.entityId),
    );

    const total = macroIds.size + voiceIds.size + autoIds.size + groupIds.size;
    if (total === 0) {
      showToast(
        "قطعه‌های سخت‌افزاری حذف نمی‌شوند؛ فقط دکمه، فرمان صوتی، اتوماسیون و گره گروهی حذف می‌شوند.",
        "warning",
      );
      return;
    }

    if (macroIds.size > 0) setMacros((prev) => prev.filter((m) => !macroIds.has(m.id)));
    if (voiceIds.size > 0) setVoiceCommands((prev) => prev.filter((v) => !voiceIds.has(v.id)));
    if (autoIds.size > 0) setAutomations((prev) => prev.filter((a) => !autoIds.has(a.id)));
    if (groupIds.size > 0) persistCustomGroups((prev) => prev.filter((g) => !groupIds.has(g.id)));
    setSelectedNodeIds([]);
    showToast(`${total} گره حذف شد. قطعه‌های سخت‌افزاری دست‌نخورده ماندند.`, "info");
  }, [persistCustomGroups, selectedNodes, setAutomations, setMacros, setVoiceCommands, showToast]);

  const handleAutoLayout = useCallback(() => {
    clearEasySetupPositions(scope);
    setSavedPositions(new Map());
    setSelectedNodeIds([]);
    showToast("چیدمان خودکار انجام شد؛ جای دستی گره‌ها پاک شد.", "info");
  }, [scope, showToast]);

  const handleAddQuickMacro = useCallback(() => {
    const id = `macro_${Date.now()}`;
    const usedNumbers = macros
      .map((m) => Number(/^دکمه سفارشی (\d+)$/.exec(m.title.trim())?.[1] ?? 0))
      .filter((n) => Number.isSafeInteger(n) && n > 0);
    const nextNumber = Math.max(0, ...usedNumbers) + 1;

    setMacros((prev) => [
      ...prev,
      {
        id,
        title: `دکمه سفارشی ${nextNumber}`,
        actions: [],
      },
    ]);
    setSelectedNodeIds([`macro:${id}`]);
    setSelectedFrameId(null);
    setSelectedEdgeId(null);

    if (activeTab !== "all" && activeTab !== "macros") {
      setActiveEasySetupTab("macros");
    }

    showToast("دکمه سفارشی ساخته شد.", "success");
  }, [activeTab, macros, setActiveEasySetupTab, setMacros, showToast]);

  const handleOpenBoardRules = useCallback(
    (segmentId: string) => {
      if (!canEditHardware) {
        showToast("فقط مدیر می‌تواند شرط‌های برد را ویرایش کند.", "warning");
        return;
      }

      setBoardInputRequest({ segmentId });
      setActiveEasySetupTab("board_rules");
    },
    [canEditHardware, setActiveEasySetupTab, showToast],
  );

  const handleConnect = useCallback(
    (source: EasySetupNode, target: EasySetupNode) =>
      connectEasySetupNodes(source, target, mutationDeps),
    [mutationDeps],
  );

  const handleDisconnectEdge = useCallback(
    (edge: EasySetupEdge) => {
      disconnectEasySetupEdge(edge, mutationDeps);
      setSelectedEdgeId(null);
    },
    [mutationDeps],
  );

  const showUnifiedCanvas = isGraphLens(activeTab);

  const primaryQuickActionId = resolvePrimaryQuickActionId(lens, canEditHardware);

  const quickActions = [
    ...(canEditHardware
      ? [
          {
            id: "add-segment",
            label: "افزودن قطعه",
            hint: undefined as string | undefined,
            icon: Plus,
            onClick: () => setShowAddSegmentModal(true),
          },
          {
            id: "add-aux",
            label: "افزودن برد کمکی",
            hint: "یک برد کمکی جدید تعریف کن",
            icon: Cpu,
            onClick: () => openAuxNodeModal(),
          },
        ]
      : []),
    {
      id: "add-macro",
      label: "افزودن دکمه",
      hint: "یک دکمه سفارشی با چند خروجی بساز",
      icon: Plus,
      onClick: handleAddQuickMacro,
    },
    {
      id: "frame",
      label: "ساخت کادر",
      hint: "دور گره‌های انتخاب‌شده یک کادر بکش",
      icon: Frame,
      onClick: handleCreateFrameFromSelection,
    },
    {
      id: "group",
      label: "ساخت گره گروهی",
      hint: "خروجی‌های انتخاب‌شده را یک‌جا روشن و خاموش کن",
      icon: Boxes,
      onClick: handleCreateCustomGroupFromSelection,
    },
    {
      id: "layout",
      label: "مرتب‌سازی",
      hint: "گره‌ها را خودکار بچین؛ جای دستی پاک می‌شود",
      icon: RefreshCw,
      onClick: handleAutoLayout,
    },
  ];

  const primaryQuickAction =
    quickActions.find((action) => action.id === primaryQuickActionId) ?? quickActions[0];

  const PrimaryQuickIcon = primaryQuickAction?.icon;
  const secondaryQuickActions = quickActions.filter((action) => action !== primaryQuickAction);

  const renderSecondaryAction = (action: (typeof quickActions)[number], compact = false) => {
    const ActionIcon = action.icon;
    const isFrameAction = action.id === "frame";
    const isAccentIcon = action.id === "add-aux" || action.id === "group";

    return (
      <Button
        key={action.id}
        type="button"
        variant="outline"
        size="sm"
        title={action.hint}
        onClick={() => {
          setShowQuickTools(false);
          action.onClick();
        }}
        className={cn(
          "gap-1.5 text-xs font-semibold",
          compact
            ? "min-h-11 flex-1 basis-[calc(50%-0.375rem)] px-2.5"
            : "min-h-11 px-2.5 @min-[640px]/easy-setup:min-h-9",
          isFrameAction && "border-warning/70 bg-warning/10 text-warning hover:bg-warning/20",
        )}
      >
        <ActionIcon
          className={cn("size-3.5 shrink-0", isAccentIcon && "text-accent3")}
          aria-hidden="true"
        />
        <span>{action.label}</span>
      </Button>
    );
  };

  const emptyState: SystemGraphCanvasEmptyState | undefined = useMemo(() => {
    if (graph.nodes.length > 0) return undefined;

    const query = searchQuery.trim();
    if (query) {
      return {
        title: "گره‌ای پیدا نشد",
        description: `برای «${query}» نتیجه‌ای نیست. عبارت دیگری را امتحان کن یا جستجو را پاک کن.`,
        actionLabel: "پاک کردن جستجو",
        onAction: () => setSearchQuery(""),
      };
    }

    if (activeTab === "segments" && canEditHardware) {
      return {
        title: "هنوز قطعه‌ای نداری",
        description: "از «افزودن قطعه» یک قطعه بساز تا این‌جا ببینی.",
        actionLabel: "افزودن قطعه",
        onAction: () => setShowAddSegmentModal(true),
      };
    }

    if (activeTab === "macros") {
      return {
        title: "هنوز دکمه سفارشی نداری",
        description: "یک دکمه بساز و خروجی‌هایش را از پنل تنظیمات به آن وصل کن.",
        actionLabel: "افزودن دکمه",
        onAction: handleAddQuickMacro,
      };
    }

    return undefined;
  }, [activeTab, canEditHardware, graph.nodes.length, handleAddQuickMacro, searchQuery]);

  return (
    <div
      dir="rtl"
      className="@container/easy-setup relative flex size-full min-h-0 flex-1 flex-col overflow-hidden bg-bg-main"
    >
      {/* Header: Master Sub-Canvas Tabs + Responsive Quick Creators */}
      <div className="shrink-0 border-b border-border-color bg-card-bg/95 px-2 py-1.5 backdrop-blur-xl @min-[360px]/easy-setup:px-3 @min-[480px]/easy-setup:px-3.5 @min-[640px]/easy-setup:px-4 @min-[640px]/easy-setup:py-2">
        <div className="flex min-w-0 flex-col gap-2">
          <Tabs
            value={activeTab}
            onValueChange={(nextId) => {
              const matched = visibleTabs.find((t) => t.id === nextId);

              if (matched) setActiveEasySetupTab(matched.id);
            }}
            variant="pill"
            icons="selected"
            sound
            className="min-w-0 max-w-full"
          >
            <TabsList
              aria-label="بوم‌های راه‌اندازی سیستم"
              className="max-w-full overflow-x-auto shadow-xs"
            >
              {visibleTabs.map((tab) => {
                const TabIcon = tab.icon;

                return (
                  <TabsTrigger
                    key={tab.id}
                    value={tab.id}
                    icon={
                      <TabIcon
                        className="size-3.5 shrink-0"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                    }
                    className="min-h-11 shrink-0 px-2.5 text-xs font-semibold @min-[360px]/easy-setup:px-3 @min-[640px]/easy-setup:min-h-9"
                  >
                    {tab.compactTitle}
                  </TabsTrigger>
                );
              })}
            </TabsList>
          </Tabs>

          {showUnifiedCanvas && (
            <div className="flex min-w-0 flex-col gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-1.5 @min-[640px]/easy-setup:justify-end">
                <div className="relative min-w-0 flex-1 @min-[640px]/easy-setup:w-44 @min-[640px]/easy-setup:flex-none @min-[1024px]/easy-setup:w-52">
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="جستجوی گره یا قطعه…"
                    aria-label="جستجوی گره"
                    className="h-11 min-w-0 bg-bg-primary pe-11 text-base @min-[640px]/easy-setup:h-9 @min-[640px]/easy-setup:text-sm"
                  />
                  {searchQuery.length > 0 && (
                    <button
                      type="button"
                      aria-label="پاک کردن جستجو"
                      title="پاک کردن جستجو"
                      onClick={() => setSearchQuery("")}
                      className="absolute end-0.5 top-1/2 inline-flex size-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-text-muted hover:bg-secondary hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring @min-[640px]/easy-setup:size-8"
                    >
                      <X className="size-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
                {primaryQuickAction && PrimaryQuickIcon && (
                  <Button
                    type="button"
                    size="sm"
                    variant="accent"
                    onClick={() => {
                      setShowQuickTools(false);
                      primaryQuickAction.onClick();
                    }}
                    title={primaryQuickAction.hint}
                    className="min-h-11 shrink-0 gap-1.5 px-2.5 text-xs font-bold @min-[360px]/easy-setup:px-3 @min-[640px]/easy-setup:min-h-9"
                  >
                    <PrimaryQuickIcon className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>{primaryQuickAction.label}</span>
                  </Button>
                )}
                {secondaryQuickActions.length > 0 && (
                  <Button
                    type="button"
                    size="icon-lg"
                    variant="outline"
                    aria-expanded={showQuickTools}
                    aria-controls="easy-setup-mobile-tools"
                    aria-label="نمایش ابزارهای بوم"
                    title="نمایش ابزارهای بوم"
                    onClick={() => setShowQuickTools((open) => !open)}
                    className="size-11 min-h-11 min-w-11 shrink-0 rounded-xl p-0 @min-[1024px]/easy-setup:hidden"
                  >
                    <SlidersHorizontal className="size-4" aria-hidden="true" />
                  </Button>
                )}
                <div className="hidden min-w-0 flex-wrap items-center gap-1.5 @min-[1024px]/easy-setup:flex">
                  {secondaryQuickActions.map((action) => renderSecondaryAction(action))}
                </div>
              </div>
              {showQuickTools && secondaryQuickActions.length > 0 && (
                <div
                  id="easy-setup-mobile-tools"
                  className="flex min-w-0 flex-wrap gap-1.5 @min-[1024px]/easy-setup:hidden"
                >
                  {secondaryQuickActions.map((action) => renderSecondaryAction(action, true))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Main Content Area */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <Activity mode={showUnifiedCanvas ? "visible" : "hidden"}>
          <div className="relative flex min-h-0 flex-1 overflow-hidden">
            <SystemGraphCanvas
              graph={graph}
              frames={frames}
              selectedNodeIds={selectedNodeIds}
              selectedFrameId={selectedFrameId}
              selectedEdgeId={selectedEdgeId}
              onSelectNodes={setSelectedNodeIds}
              onSelectFrame={setSelectedFrameId}
              onSelectEdge={setSelectedEdgeId}
              onMoveNodesBatch={handleMoveNodesBatch}
              onMoveFrame={handleMoveFrame}
              onResizeFrame={handleResizeFrame}
              onConnect={handleConnect}
              onDisconnectEdge={handleDisconnectEdge}
              onTogglePin={(pin) => onTogglePin(pin, "ui")}
              onSetCustomGroupAllState={handleSetCustomGroupAllState}
              onExecuteMacro={(macroId) => {
                const found = macros.find((m) => m.id === macroId);
                if (found) void onExecuteMacro(found, "scene");
              }}
              onToggleFlasher={() => {
                if (flasher.isRunning) {
                  stopFlasher();
                  return;
                }
                startFlasher();
                setSelectedNodeIds([LIGHTING_STUDIO_NODE_ID]);
                setSelectedFrameId(null);
              }}
              onToggleAutomation={(id) =>
                setAutomations((prev) =>
                  prev.map((a) => (a.id === id ? { ...a, enabled: !a.enabled } : a)),
                )
              }
              onOpenBoardRules={handleOpenBoardRules}
              onCreateFrameFromSelection={handleCreateFrameFromSelection}
              onCreateCustomGroupFromSelection={handleCreateCustomGroupFromSelection}
              onDuplicateSelectedBlock={handleDuplicateSelectedBlock}
              onDeleteSelectedBlock={handleDeleteSelectedBlock}
              {...(emptyState !== undefined ? { emptyState } : {})}
            />

            {lens === "segments" && graph.nodes.length === 0 && !searchQuery.trim() && (
              <div
                className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center p-6"
                role="status"
              >
                <div className="flex max-w-xs flex-col items-center gap-3 rounded-2xl border border-dashed border-border-color/70 bg-card-bg-solid/70 px-6 py-5 text-center backdrop-blur-sm">
                  <h2 className="heading-group">هنوز قطعه‌ای ندارید</h2>
                  <p className="text-xs leading-relaxed text-text-muted">
                    با «قطعه جدید» اولین سگمنت را بسازید تا در این بوم دیده شود.
                  </p>
                  {canEditHardware && (
                    <Button
                      type="button"
                      size="sm"
                      variant="accent"
                      className="pointer-events-auto gap-1.5 text-xs font-bold"
                      onClick={() => setShowAddSegmentModal(true)}
                    >
                      <Plus className="size-3.5" aria-hidden="true" />
                      <span>قطعه جدید</span>
                    </Button>
                  )}
                </div>
              </div>
            )}

            {(selectedNode || selectedEdge || selectedFrame || selectedNodes.length > 1) && (
              <SystemNodeInspector
                selectedNode={selectedNode ?? null}
                selectedNodes={selectedNodes}
                selectedFrame={selectedFrame}
                selectedFrameEnclosedCount={selectedFrameEnclosedCount}
                selectedEdge={selectedEdge}
              {...(selectedEdgeSourceTitle !== undefined ? { selectedEdgeSourceTitle } : {})}
              {...(selectedEdgeTargetTitle !== undefined ? { selectedEdgeTargetTitle } : {})}
                segments={segments}
                pinsState={pinsStateMap}
                customGroups={customGroups}
                auxNodes={auxNodes}
                hwModules={hwModules}
                compositeDevices={compositeDevices}
                macros={macros}
                voiceCommands={voiceCommands}
                automations={automations}
                flasher={flasher}
                pinsPwmResolution={pinsPwmResolution}
                onClose={() => {
                  setSelectedNodeIds([]);
                  setSelectedFrameId(null);
                  setSelectedEdgeId(null);
                }}
                onDisconnectEdge={handleDisconnectEdge}
                onTogglePin={(pin) => onTogglePin(pin, "ui")}
                onSetPinAnalog={(pin, rawDuty) => onSetPinAnalogValue(pin, rawDuty, "ui")}
                onUpdateSegmentTitle={(segmentId, title) =>
                  setSegments((prev) => prev.map((s) => (s.id === segmentId ? { ...s, title } : s)))
                }
                onUpdateSegmentMode={onUpdateSegmentMode}
                onUpdateOutputCategory={onUpdateOutputCategory}
                onRemoveSegment={(segId) => {
                  onRemoveSegment(segId);
                  setSelectedNodeIds((prev) => prev.filter((id) => id !== `segment:${segId}`));
                }}
                onExecuteMacro={(macro) => void onExecuteMacro(macro, "scene")}
                onUpdateMacro={(macroId, updater) =>
                  setMacros((prev) => prev.map((m) => (m.id === macroId ? updater(m) : m)))
                }
                onDeleteMacro={(macroId) => {
                  setMacros((prev) => prev.filter((m) => m.id !== macroId));
                  setSelectedNodeIds((prev) => prev.filter((id) => id !== `macro:${macroId}`));
                }}
                onUpdateVoice={(id, updater) =>
                  setVoiceCommands((prev) => prev.map((v) => (v.id === id ? updater(v) : v)))
                }
                onDeleteVoice={(id) => {
                  setVoiceCommands((prev) => prev.filter((v) => v.id !== id));
                  setSelectedNodeIds((prev) => prev.filter((n) => n !== `voice:${id}`));
                }}
                onToggleAutomation={(id) =>
                  setAutomations((prev) =>
                    prev.map((a) => (a.id === id ? { ...a, enabled: !a.enabled } : a)),
                  )
                }
                onDeleteAutomation={(id) => {
                  setAutomations((prev) => prev.filter((a) => a.id !== id));
                  setSelectedNodeIds((prev) => prev.filter((n) => n !== `automation:${id}`));
                }}
                onUpdateFrame={handleUpdateFrame}
                onSelectFrameEnclosed={handleSelectFrameEnclosed}
                onFitFrameToEnclosed={handleFitFrameToEnclosed}
                onDuplicateFrame={handleDuplicateFrame}
                onDeleteFrame={handleDeleteFrame}
                onUpdateCustomGroup={handleUpdateCustomGroup}
                onSetCustomGroupAllState={handleSetCustomGroupAllState}
                onDuplicateCustomGroup={handleDuplicateCustomGroup}
                onDeleteCustomGroup={handleDeleteCustomGroup}
                onCreateFrameFromSelection={handleCreateFrameFromSelection}
                onCreateCustomGroupFromSelection={handleCreateCustomGroupFromSelection}
                onDuplicateSelectedBlock={handleDuplicateSelectedBlock}
                onDeleteSelectedBlock={handleDeleteSelectedBlock}
                onOpenBoardRules={handleOpenBoardRules}
                onOpenAutomations={() => {
                  setActiveAutomationsTab("manage");
                  setActiveWorkspaceView("automations");
                }}
                onSyncCloud={() => {
                  void persistStoreConfigToCloudflare({
                    successToast: "تنظیمات سیستم ذخیره و همگام شد.",
                    errorToast:
                      "ذخیره ابری انجام نشد. اتصال را بررسی کن و دوباره تلاش کن؛ نسخهٔ محلی حفظ شد.",
                  });
                }}
                onOpenSettingsTab={(tab) => {
                  setActiveSettingsTab(tab);
                  setActiveWorkspaceView("settings");
                }}
              />
            )}
          </div>
        </Activity>

        {canEditHardware && (
          <Activity mode={activeTab === "board_rules" ? "visible" : "hidden"}>
            <section
              aria-label="شرط‌های برد"
              className="relative flex min-h-0 flex-1 flex-col overflow-hidden"
            >
              <BoardWorkflowEditor
                {...(boardInputRequest !== undefined ? { inputRequest: boardInputRequest } : {})}
              />
            </section>
          </Activity>
        )}

        <Activity mode={activeTab === "workflows" ? "visible" : "hidden"}>
          <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
            <WorkflowStudio
              {...(canEditHardware ? { onOpenInputRules: handleOpenBoardRules } : {})}
              onTogglePin={(pin) => onTogglePin(pin, "ui")}
              onSetPinState={onSetPinState}
            />
          </div>
        </Activity>
      </div>

      {/* Inline Graphical Add-Segment Wizard Drawer */}
      {showAddSegmentModal && canEditHardware && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="افزودن قطعه جدید"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-2 backdrop-blur-xs @min-[360px]/easy-setup:p-3"
        >
          <div className="custom-scrollbar relative max-h-[90dvh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-border-color bg-bg-primary p-3 shadow-2xl @min-[360px]/easy-setup:p-4">
            <div className="mb-3 flex items-center justify-between gap-2 border-b border-border-color pb-2">
              <h2 className="heading-group min-w-0 text-text-primary">افزودن قطعه جدید</h2>
              <Button
                type="button"
                variant="ghost"
                size="icon-lg"
                aria-label="بستن پنجره"
                onClick={() => setShowAddSegmentModal(false)}
                className="size-11 min-h-11 min-w-11 shrink-0 rounded-lg p-0 text-text-muted hover:bg-card-bg hover:text-text-primary"
              >
                <X className="size-4" aria-hidden="true" />
              </Button>
            </div>
            <AddSegmentLazyForm
              onAddSegment={onAddSegment}
              onClose={() => setShowAddSegmentModal(false)}
              segments={segments.filter(
                (s) => !isReadOnlyInputSegment(s) || s.type !== "placeholder",
              )}
              animationsEnabled={animationsEnabled}
              embeddedInModal
            />
          </div>
        </div>
      )}
    </div>
  );
}
