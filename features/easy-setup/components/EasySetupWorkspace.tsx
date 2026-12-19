"use client";

import type React from "react";
import { Activity, useCallback, useEffect, useMemo, useState } from "react";
import { Tabs, TabsList, TabsTrigger } from "@/components/motion/tabs";
import { Button } from "@/components/ui/button";
import { Cpu, Plus, RefreshCw, X } from "@/components/ui/dashboard-direct-icons";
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
import AddSegmentForm from "@/features/iot/public/AddSegmentForm";
import WorkflowStudio from "@/features/iot/public/WorkflowStudio";
import {
  startFlasher,
  stopFlasher,
  useLightingEngineSnapshot,
} from "@/features/lighting";
import BoardWorkflowEditor from "@/features/settings/public/BoardWorkflowEditor";
import { canBridgeUserEditHardwareConfig, canBridgeUserUseVoice } from "@/lib/authSessionBridge";
import type { CommandOrigin } from "@/lib/iot/safety-boundary/types";
import {
  buildEasySetupGraph,
  LIGHTING_STUDIO_NODE_ID,
} from "../model/systemGraphBuilder";
import {
  clearEasySetupPositions,
  connectEasySetupNodes,
  disconnectEasySetupEdge,
  type EasySetupMutationDeps,
  readEasySetupPositions,
  writeEasySetupPositions,
} from "../model/systemActions";
import type { EasySetupCanvasLens, EasySetupEdge, EasySetupNode } from "../model/easySetupTypes";
import { SystemGraphCanvas } from "./SystemGraphCanvas";
import { SystemNodeInspector } from "./SystemNodeInspector";

const AddSegmentLazyForm = createRetryableLazy(
  () => Promise.resolve({ default: AddSegmentForm }),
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
  onSetPinAnalogValue: (
    pin: string,
    value: number,
    origin: CommandOrigin,
  ) => void;
  onUpdateSegmentMode: (segmentId: string, mode: "switch" | "push") => void;
  onUpdateOutputCategory: (segmentId: string, category: OutputDeviceCategory) => void;
  onExecuteMacro: (macro: Macro, origin: CommandOrigin) => void;
}

function isGraphLens(tab: EasySetupTabId): tab is EasySetupCanvasLens {
  return tab !== "board_rules" && tab !== "workflows";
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
  const canUseVoice = canBridgeUserUseVoice(bridgeUser);
  const scope = segmentRuleScope();

  const activeEasySetupTab = useIoTStore((s) => s.activeEasySetupTab);
  const setActiveEasySetupTab = useIoTStore((s) => s.setActiveEasySetupTab);
  const setActiveSettingsTab = useIoTStore((s) => s.setActiveSettingsTab);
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
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [showAddSegmentModal, setShowAddSegmentModal] = useState(false);
  const [boardInputRequest, setBoardInputRequest] = useState<{ segmentId: string }>();
  const [savedPositions, setSavedPositions] = useState(() => readEasySetupPositions(scope));

  useEffect(() => {
    setSavedPositions(readEasySetupPositions(scope));
  }, [scope]);

  const visibleTabs = useMemo(
    () =>
      EASY_SETUP_TABS.filter((tab) => {
        if ((tab.id === "segments" || tab.id === "board_rules") && !canEditHardware) {
          return false;
        }

        if (tab.id === "voice" && !canUseVoice) {
          return false;
        }

        return true;
      }),
    [canEditHardware, canUseVoice],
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
      flasher,
      pinsPwmResolution,
      setMacros,
      setVoiceCommands,
      setAutomations,
      showToast,
    }),
    [
      automations,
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

  const selectedNode = useMemo(
    () => graph.nodes.find((n) => n.id === selectedNodeId) ?? null,
    [graph.nodes, selectedNodeId],
  );

  const selectedEdge = useMemo(
    () => graph.edges.find((e) => e.id === selectedEdgeId) ?? null,
    [graph.edges, selectedEdgeId],
  );

  const handleMoveNode = useCallback(
    (nodeId: string, x: number, y: number) => {
      setSavedPositions((prev) => {
        const next = new Map(prev);
        next.set(nodeId, { x, y });
        writeEasySetupPositions(scope, next);

        return next;
      });
    },
    [scope],
  );

  const handleAutoLayout = useCallback(() => {
    clearEasySetupPositions(scope);
    setSavedPositions(new Map());
    showToast("چیدمان گره‌ها مرتب شد.", "info");
  }, [scope, showToast]);

  const handleAddQuickMacro = useCallback(() => {
    const id = `macro_${Date.now()}`;
    const nextNumber = macros.length + 1;

    setMacros((prev) => [
      ...prev,
      {
        id,
        title: `دکمه سفارشی ${nextNumber}`,
        actions: [],
      },
    ]);
    setSelectedNodeId(`macro:${id}`);
    setSelectedEdgeId(null);

    if (activeTab !== "all" && activeTab !== "macros") {
      setActiveEasySetupTab("macros");
    }

    showToast("دکمه سفارشی جدید روی بوم ساخته شد.", "success");
  }, [activeTab, macros.length, setActiveEasySetupTab, setMacros, showToast]);

  const handleAddQuickVoice = useCallback(() => {
    const id = `voice_${Date.now()}`;
    const used = new Set(voiceCommands.map((v) => v.phrase));
    let idx = voiceCommands.length + 1;
    let phrase = `فرمان صوتی ${idx}`;

    while (used.has(phrase)) {
      idx += 1;
      phrase = `فرمان صوتی ${idx}`;
    }

    setVoiceCommands((prev) => [
      ...prev,
      {
        id,
        phrase,
        matchingMode: "semantic",
        actions: [],
      },
    ]);
    setSelectedNodeId(`voice:${id}`);
    setSelectedEdgeId(null);

    if (activeTab !== "all" && activeTab !== "voice") {
      setActiveEasySetupTab("voice");
    }

    showToast("فرمان صوتی جدید ساخته شد؛ از بوم به خروجی متصلش کن.", "success");
  }, [activeTab, setActiveEasySetupTab, setVoiceCommands, showToast, voiceCommands]);

  const handleOpenBoardRules = useCallback(
    (segmentId: string) => {
      if (!canEditHardware) return;

      setBoardInputRequest({ segmentId });
      setActiveEasySetupTab("board_rules");
    },
    [canEditHardware, setActiveEasySetupTab],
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

  return (
    <div dir="rtl" className="relative flex size-full min-h-0 flex-1 flex-col overflow-hidden">
      {/* Header: Master Sub-Canvas Tabs + Quick Creators */}
      <div className="shrink-0 space-y-2 border-b border-border-color bg-card-bg px-3 py-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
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
              aria-label="بوم‌های تخصصی راه‌اندازی آسوده سیستم"
              className="max-w-full overflow-x-auto shadow-xs"
            >
              {visibleTabs.map((tab) => {
                const TabIcon = tab.icon;

                return (
                  <TabsTrigger key={tab.id} value={tab.id} className="shrink-0 text-xs">
                    <TabIcon className="size-3.5" aria-hidden="true" />
                    <span>{tab.compactTitle}</span>
                  </TabsTrigger>
                );
              })}
            </TabsList>
          </Tabs>

          {showUnifiedCanvas && (
            <div className="flex flex-wrap items-center gap-1.5">
              {canEditHardware && (
                <Button
                  type="button"
                  size="sm"
                  variant="accent"
                  onClick={() => setShowAddSegmentModal(true)}
                  className="h-8 gap-1 text-xs font-bold"
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                  <span>قطعه جدید</span>
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleAddQuickMacro}
                className="h-8 gap-1 text-xs font-semibold"
              >
                <Plus className="size-3.5" aria-hidden="true" />
                <span>دکمه سفارشی</span>
              </Button>
              {canUseVoice && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleAddQuickVoice}
                  className="h-8 gap-1 text-xs font-semibold"
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                  <span>فرمان صوتی</span>
                </Button>
              )}
              {canEditHardware && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => openAuxNodeModal()}
                  className="h-8 gap-1 text-xs font-semibold"
                >
                  <Cpu className="size-3.5 text-accent3" aria-hidden="true" />
                  <span>برد کمکی</span>
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={handleAutoLayout}
                title="مرتب‌سازی چیدمان گره‌ها"
                className="h-8 gap-1 text-xs"
              >
                <RefreshCw className="size-3.5" aria-hidden="true" />
                <span>چیدمان</span>
              </Button>
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="جستجوی گره..."
                className="h-8 w-36 bg-bg-primary text-xs sm:w-44"
              />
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
              selectedNodeId={selectedNodeId}
              selectedEdgeId={selectedEdgeId}
              onSelectNode={setSelectedNodeId}
              onSelectEdge={setSelectedEdgeId}
              onMoveNode={handleMoveNode}
              onConnect={handleConnect}
              onDisconnectEdge={handleDisconnectEdge}
              onTogglePin={(pin) => onTogglePin(pin, "ui")}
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
                setSelectedNodeId(LIGHTING_STUDIO_NODE_ID);
              }}
              onToggleAutomation={(id) =>
                setAutomations((prev) =>
                  prev.map((a) => (a.id === id ? { ...a, enabled: !a.enabled } : a)),
                )
              }
              onOpenBoardRules={handleOpenBoardRules}
            />

            {(selectedNode || selectedEdge) && (
              <SystemNodeInspector
                selectedNode={selectedNode}
                selectedEdge={selectedEdge}
                segments={segments}
                auxNodes={auxNodes}
                hwModules={hwModules}
                compositeDevices={compositeDevices}
                macros={macros}
                voiceCommands={voiceCommands}
                automations={automations}
                flasher={flasher}
                pinsPwmResolution={pinsPwmResolution}
                onClose={() => {
                  setSelectedNodeId(null);
                  setSelectedEdgeId(null);
                }}
                onDisconnectEdge={handleDisconnectEdge}
                onTogglePin={(pin) => onTogglePin(pin, "ui")}
                onSetPinAnalog={(pin, rawDuty) => onSetPinAnalogValue(pin, rawDuty, "ui")}
                onUpdateSegmentTitle={(segmentId, title) =>
                  setSegments((prev) =>
                    prev.map((s) => (s.id === segmentId ? { ...s, title } : s)),
                  )
                }
                onUpdateSegmentMode={onUpdateSegmentMode}
                onUpdateOutputCategory={onUpdateOutputCategory}
                onRemoveSegment={(segId) => {
                  onRemoveSegment(segId);
                  setSelectedNodeId(null);
                }}
                onExecuteMacro={(macro) => void onExecuteMacro(macro, "scene")}
                onUpdateMacro={(macroId, updater) =>
                  setMacros((prev) => prev.map((m) => (m.id === macroId ? updater(m) : m)))
                }
                onDeleteMacro={(macroId) => {
                  setMacros((prev) => prev.filter((m) => m.id !== macroId));
                  setSelectedNodeId(null);
                }}
                onUpdateVoice={(id, updater) =>
                  setVoiceCommands((prev) => prev.map((v) => (v.id === id ? updater(v) : v)))
                }
                onDeleteVoice={(id) => {
                  setVoiceCommands((prev) => prev.filter((v) => v.id !== id));
                  setSelectedNodeId(null);
                }}
                onToggleAutomation={(id) =>
                  setAutomations((prev) =>
                    prev.map((a) => (a.id === id ? { ...a, enabled: !a.enabled } : a)),
                  )
                }
                onDeleteAutomation={(id) => {
                  setAutomations((prev) => prev.filter((a) => a.id !== id));
                  setSelectedNodeId(null);
                }}
                onOpenBoardRules={handleOpenBoardRules}
                onOpenWorkflows={() => setActiveEasySetupTab("workflows")}
                onSyncCloud={() => {
                  void persistStoreConfigToCloudflare({
                    successToast: "تنظیمات سیستم با موفقیت ذخیره و همگام شد.",
                    errorToast: "ذخیره ابری با خطا روبه‌رو شد؛ نسخهٔ محلی حفظ شد.",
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
              aria-label="شرط‌های روی برد"
              className="relative flex min-h-0 flex-1 flex-col overflow-hidden"
            >
              <BoardWorkflowEditor inputRequest={boardInputRequest} />
            </section>
          </Activity>
        )}

        <Activity mode={activeTab === "workflows" ? "visible" : "hidden"}>
          <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
            <WorkflowStudio
              onOpenInputRules={canEditHardware ? handleOpenBoardRules : undefined}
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
          aria-label="افزودن قطعه جدید روی بوم"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs"
        >
          <div className="custom-scrollbar relative max-h-[90dvh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-border-color bg-bg-primary p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between border-b border-border-color pb-2">
              <h2 className="text-sm font-bold text-text-primary">افزودن قطعه / سگمنت جدید</h2>
              <button
                type="button"
                aria-label="بستن"
                onClick={() => setShowAddSegmentModal(false)}
                className="grid size-8 cursor-pointer place-items-center rounded-lg text-text-muted hover:bg-card-bg hover:text-text-primary"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
            <AddSegmentLazyForm
              onAddSegment={onAddSegment}
              onClose={() => setShowAddSegmentModal(false)}
              segments={segments.filter((s) => !isReadOnlyInputSegment(s) || s.type !== "placeholder")}
              animationsEnabled={animationsEnabled}
            />
          </div>
        </div>
      )}
    </div>
  );
}
