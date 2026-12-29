"use client";

import { Button } from "@/components/ui/button";
import { Scissors, SlidersHorizontal, X } from "@/components/ui/dashboard-direct-icons";
import { MacroGlyph } from "@/features/dashboard";
import type {
  Automation,
  AuxNodeConfig,
  CompositeDevice,
  HwModuleConfig,
  Macro,
  OutputDeviceCategory,
  Segment,
  VoiceCommand,
} from "@/features/iot";
import { useIoTStore } from "@/features/iot";
import type { LightingEngineSnapshot } from "@/features/lighting";
import { ANDROID_BACK_PRIORITY } from "@/lib/capacitor/androidBackNavigation";
import { useAndroidBackHandler } from "@/lib/capacitor/useAndroidBackButton";
import type {
  EasySetupCustomGroup,
  EasySetupEdge,
  EasySetupFrame,
  EasySetupNode,
} from "../model/easySetupTypes";
import {
  EasySetupCustomGroupInspector,
  EasySetupFrameInspector,
  EasySetupMultiSelectionInspector,
} from "./EasySetupMetaInspectors";
import {
  AutomationSummaryInspector,
  LightingNodeInspector,
  MacroNodeInspector,
  SegmentNodeInspector,
  SystemSettingsNodeInspector,
  VoiceNodeInspector,
} from "./SystemInspectorBodies";

const EDGE_BINDING_LABELS: Record<string, string> = {
  macro_segment: "دکمه به خروجی",
  voice_segment: "فرمان صوتی به خروجی",
  voice_macro: "فرمان صوتی به دکمه",
  lighting_segment: "رقص نور به خروجی",
  automation_segment: "اتوماسیون به خروجی",
  automation_macro: "اتوماسیون به دکمه",
  custom_group_segment: "گره گروهی به خروجی",
  aux_segment: "برد کمکی به خروجی",
  hw_segment: "قطعه آماده به خروجی",
  composite_segment: "تجهیز ترکیبی به خروجی",
  board_rule: "شرط برد",
};

interface SystemNodeInspectorProps {
  selectedNode: EasySetupNode | null;
  selectedNodes?: readonly EasySetupNode[];
  selectedFrame?: EasySetupFrame | null;
  selectedFrameEnclosedCount?: number;
  selectedEdge: EasySetupEdge | null;
  selectedEdgeSourceTitle?: string;
  selectedEdgeTargetTitle?: string;
  segments: readonly Segment[];
  pinsState: ReadonlyMap<string, boolean>;
  customGroups: readonly EasySetupCustomGroup[];
  auxNodes: readonly AuxNodeConfig[];
  hwModules: readonly HwModuleConfig[];
  compositeDevices: readonly CompositeDevice[];
  macros: readonly Macro[];
  voiceCommands: readonly VoiceCommand[];
  automations: readonly Automation[];
  flasher: LightingEngineSnapshot;
  pinsPwmResolution: Readonly<Record<string, number>>;
  onClose: () => void;
  onDisconnectEdge: (edge: EasySetupEdge) => void;
  onTogglePin: (pin: string) => void;
  onSetPinAnalog: (pin: string, rawDuty: number) => void;
  onUpdateSegmentTitle: (segmentId: string, title: string) => void;
  onUpdateSegmentMode: (segmentId: string, mode: "switch" | "push") => void;
  onUpdateOutputCategory: (segmentId: string, category: OutputDeviceCategory) => void;
  onRemoveSegment: (id: string) => void;
  onExecuteMacro: (macro: Macro) => void;
  onUpdateMacro: (macroId: string, updater: (prev: Macro) => Macro) => void;
  onDeleteMacro: (macroId: string) => void;
  onUpdateVoice: (id: string, updater: (prev: VoiceCommand) => VoiceCommand) => void;
  onDeleteVoice: (id: string) => void;
  onToggleAutomation: (id: string) => void;
  onDeleteAutomation: (id: string) => void;
  onUpdateFrame: (frameId: string, patch: Partial<EasySetupFrame>) => void;
  onSelectFrameEnclosed: (frameId: string) => void;
  onFitFrameToEnclosed: (frameId: string) => void;
  onDuplicateFrame: (frameId: string) => void;
  onDeleteFrame: (frameId: string) => void;
  onUpdateCustomGroup: (groupId: string, patch: Partial<EasySetupCustomGroup>) => void;
  onSetCustomGroupAllState: (groupId: string, state: boolean) => void;
  onDuplicateCustomGroup: (groupId: string) => void;
  onDeleteCustomGroup: (groupId: string) => void;
  onCreateFrameFromSelection: () => void;
  onCreateCustomGroupFromSelection: () => void;
  onDuplicateSelectedBlock: () => void;
  onDeleteSelectedBlock: () => void;
  onOpenBoardRules: (segmentId: string) => void;
  onOpenAutomations: () => void;
  onSyncCloud: () => void;
  onOpenSettingsTab: (tab: string) => void;
}

export function SystemNodeInspector(props: SystemNodeInspectorProps) {
  const { selectedNode, selectedEdge, selectedFrame } = props;
  const selectedNodes = props.selectedNodes ?? [];
  const isMultiSelect = selectedNodes.length > 1;
  const openAuxNodeModal = useIoTStore((s) => s.openAuxNodeModal);
  const openCompositeDeviceEditor = useIoTStore((s) => s.openCompositeDeviceEditor);

  const selectedMacro =
    selectedNode?.kind === "macro"
      ? props.macros.find((m) => m.id === selectedNode.entityId)
      : undefined;

  const isOpen = Boolean(selectedNode || selectedEdge || selectedFrame || isMultiSelect);

  useAndroidBackHandler(ANDROID_BACK_PRIORITY.DRAWER, isOpen, () => {
    props.onClose();

    return true;
  });

  if (!isOpen) {
    return null;
  }

  const panelTitle = selectedFrame
    ? selectedFrame.title
    : isMultiSelect
      ? `${selectedNodes.length} گره انتخاب‌شده`
      : selectedEdge
        ? "جزئیات اتصال"
        : selectedNode
          ? selectedNode.title
          : "جزئیات اتصال";

  const renderContent = () => {
    if (selectedEdge) {
      const edgeTypeLabel = EDGE_BINDING_LABELS[selectedEdge.bindingKind] ?? "اتصال";
      const showEdgeLabel = Boolean(selectedEdge.label && selectedEdge.label !== edgeTypeLabel);
      return (
        <div className="space-y-3 text-xs">
          <div className="space-y-2 rounded-lg border border-border-color bg-bg-primary/60 p-2.5">
            <div>
              <div className="text-text-muted">نوع اتصال</div>
              <div className="mt-0.5 font-bold text-text-primary">{edgeTypeLabel}</div>
            </div>
            {(props.selectedEdgeSourceTitle || props.selectedEdgeTargetTitle) && (
              <div className="space-y-1 border-t border-border-color/70 pt-2">
                {props.selectedEdgeSourceTitle && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="shrink-0 text-text-muted">از</span>
                    <span
                      className="min-w-0 truncate font-semibold text-text-primary"
                      title={props.selectedEdgeSourceTitle}
                    >
                      {props.selectedEdgeSourceTitle}
                    </span>
                  </div>
                )}
                {props.selectedEdgeTargetTitle && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="shrink-0 text-text-muted">به</span>
                    <span
                      className="min-w-0 truncate font-semibold text-text-primary"
                      title={props.selectedEdgeTargetTitle}
                    >
                      {props.selectedEdgeTargetTitle}
                    </span>
                  </div>
                )}
              </div>
            )}
            {showEdgeLabel && (
              <div className="border-t border-border-color/70 pt-2 text-accent3">
                برچسب اتصال: {selectedEdge.label}
              </div>
            )}
          </div>
          {selectedEdge.deletable ? (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => props.onDisconnectEdge(selectedEdge)}
              className="min-h-11 w-full gap-1.5 text-xs font-bold"
            >
              <Scissors className="size-3.5" aria-hidden="true" />
              <span>قطع اتصال</span>
            </Button>
          ) : selectedEdge.bindingKind === "board_rule" ? (
            <>
              <p className="text-xs leading-5 text-pretty text-text-secondary">
                این اتصال از شرط‌های برد می‌آید. برای تغییر یا حذفش، شرط برد همان قطعه را ویرایش کن.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => props.onOpenBoardRules(selectedEdge.sourceEntityId)}
                className="min-h-11 w-full gap-1.5 text-xs font-bold"
              >
                <SlidersHorizontal className="size-3.5" aria-hidden="true" />
                <span>ویرایش شرط‌های برد</span>
              </Button>
            </>
          ) : (
            <p className="text-xs leading-5 text-pretty text-text-muted">
              این اتصال از تنظیمات قطعه یا گروه ساخته شده و از این‌جا قطع نمی‌شود.
            </p>
          )}
        </div>
      );
    }

    if (selectedFrame) {
      return (
        <EasySetupFrameInspector
          frame={selectedFrame}
          enclosedCount={props.selectedFrameEnclosedCount ?? 0}
          onUpdate={(patch) => props.onUpdateFrame(selectedFrame.id, patch)}
          onSelectEnclosed={() => props.onSelectFrameEnclosed(selectedFrame.id)}
          onFitToEnclosed={() => props.onFitFrameToEnclosed(selectedFrame.id)}
          onDuplicate={() => props.onDuplicateFrame(selectedFrame.id)}
          onDelete={() => props.onDeleteFrame(selectedFrame.id)}
        />
      );
    }

    if (isMultiSelect) {
      return (
        <EasySetupMultiSelectionInspector
          selectedNodes={selectedNodes}
          onCreateFrame={props.onCreateFrameFromSelection}
          onCreateCustomGroup={props.onCreateCustomGroupFromSelection}
          onDuplicateBlock={props.onDuplicateSelectedBlock}
          onDeleteBlock={props.onDeleteSelectedBlock}
          onClearSelection={props.onClose}
        />
      );
    }

    if (!selectedNode) return null;

    switch (selectedNode.kind) {
      case "segment_input":
      case "segment_output": {
        const segment = props.segments.find((s) => s.id === selectedNode.entityId);

        if (!segment) return null;

        return (
          <SegmentNodeInspector
            segment={segment}
            onTogglePin={props.onTogglePin}
            onSetPinAnalog={props.onSetPinAnalog}
            onUpdateSegmentTitle={props.onUpdateSegmentTitle}
            onUpdateSegmentMode={props.onUpdateSegmentMode}
            onUpdateOutputCategory={props.onUpdateOutputCategory}
            onOpenBoardRules={props.onOpenBoardRules}
            onRemoveSegment={props.onRemoveSegment}
          />
        );
      }

      case "macro": {
        const macro = props.macros.find((m) => m.id === selectedNode.entityId);

        if (!macro) return null;

        return (
          <MacroNodeInspector
            macro={macro}
            segments={props.segments}
            pinsPwmResolution={props.pinsPwmResolution}
            onExecuteMacro={props.onExecuteMacro}
            onUpdateMacro={props.onUpdateMacro}
            onDeleteMacro={props.onDeleteMacro}
          />
        );
      }

      case "voice": {
        const cmd = props.voiceCommands.find((v) => v.id === selectedNode.entityId);

        if (!cmd) return null;

        return (
          <VoiceNodeInspector
            command={cmd}
            segments={props.segments}
            macros={props.macros}
            onUpdateCommand={props.onUpdateVoice}
            onDeleteCommand={props.onDeleteVoice}
          />
        );
      }

      case "lighting":
        return <LightingNodeInspector snapshot={props.flasher} segments={props.segments} />;

      case "automation": {
        const auto = props.automations.find((a) => a.id === selectedNode.entityId);

        if (!auto) return null;

        return (
          <AutomationSummaryInspector
            automation={auto}
            onToggleEnabled={() => props.onToggleAutomation(auto.id)}
            onOpenAutomations={props.onOpenAutomations}
            onDeleteAutomation={() => props.onDeleteAutomation(auto.id)}
          />
        );
      }

      case "system_settings":
        return (
          <SystemSettingsNodeInspector
            onSyncCloud={props.onSyncCloud}
            onOpenSettingsTab={props.onOpenSettingsTab}
          />
        );

      case "aux_node": {
        const aux = props.auxNodes.find((n) => String(n.nodeId) === selectedNode.entityId);

        return (
          <div className="space-y-3 text-xs">
            <div className="rounded-lg border border-border-color bg-bg-primary/60 p-2.5">
              <div className="font-bold text-text-primary">{aux?.name ?? selectedNode.title}</div>
              <div className="mt-1 font-mono text-text-muted">{aux?.mac}</div>
            </div>
            {aux && (
              <Button
                type="button"
                variant="accent"
                size="sm"
                onClick={() => openAuxNodeModal(aux.nodeId)}
                className="min-h-11 w-full text-xs font-bold @min-[720px]/easy-setup:min-h-9"
              >
                ویرایش برد کمکی
              </Button>
            )}
          </div>
        );
      }

      case "composite_device": {
        const dev = props.compositeDevices.find((d) => d.id === selectedNode.entityId);

        return (
          <div className="space-y-3 text-xs">
            <div className="rounded-lg border border-border-color bg-bg-primary/60 p-2.5">
              <div className="font-bold text-text-primary">{dev?.title ?? selectedNode.title}</div>
              <div className="mt-1 text-text-muted">{selectedNode.subtitle}</div>
            </div>
            {dev && (
              <Button
                type="button"
                variant="accent"
                size="sm"
                onClick={() => openCompositeDeviceEditor({ deviceId: dev.id })}
                className="min-h-11 w-full text-xs font-bold @min-[720px]/easy-setup:min-h-9"
              >
                ویرایش تجهیز ترکیبی
              </Button>
            )}
          </div>
        );
      }

      case "hw_module": {
        const hw = props.hwModules.find((m) => m.id === selectedNode.entityId);

        return (
          <div className="rounded-lg border border-border-color bg-bg-primary/60 p-2.5 text-xs">
            <div className="font-bold text-text-primary">{hw?.title ?? selectedNode.title}</div>
            <div className="mt-1 text-text-muted">{selectedNode.subtitle}</div>
          </div>
        );
      }

      case "custom_group": {
        const group = props.customGroups.find((g) => g.id === selectedNode.entityId);
        if (!group) return null;
        return (
          <EasySetupCustomGroupInspector
            group={group}
            segments={props.segments}
            pinsState={props.pinsState}
            onUpdate={(patch) => props.onUpdateCustomGroup(group.id, patch)}
            onSetAllState={(state) => props.onSetCustomGroupAllState(group.id, state)}
            onDuplicate={() => props.onDuplicateCustomGroup(group.id)}
            onDelete={() => props.onDeleteCustomGroup(group.id)}
          />
        );
      }
    }
  };

  return (
    <aside
      dir="rtl"
      aria-label="پنل تنظیمات گره"
      className="@container/inspector absolute inset-x-2 bottom-[calc(var(--workspace-dock-clearance)-0.5rem)] z-30 flex max-h-[min(72dvh,calc(100%-var(--workspace-dock-clearance)))] w-auto flex-col overflow-hidden rounded-2xl border border-border-color bg-card-bg-solid shadow-2xl @min-[360px]/easy-setup:inset-x-2.5 @min-[480px]/easy-setup:inset-x-3 @min-[480px]/easy-setup:max-h-[min(76dvh,calc(100%-var(--workspace-dock-clearance)))] @min-[640px]/easy-setup:inset-x-4 [@media(max-height:520px)_and_(min-width:480px)_and_(max-width:719px)]:static [@media(max-height:520px)_and_(min-width:480px)_and_(max-width:719px)]:z-auto [@media(max-height:520px)_and_(min-width:480px)_and_(max-width:719px)]:h-full [@media(max-height:520px)_and_(min-width:480px)_and_(max-width:719px)]:max-h-none [@media(max-height:520px)_and_(min-width:480px)_and_(max-width:719px)]:w-72 [@media(max-height:520px)_and_(min-width:480px)_and_(max-width:719px)]:rounded-none [@media(max-height:520px)_and_(min-width:480px)_and_(max-width:719px)]:border-0 [@media(max-height:520px)_and_(min-width:480px)_and_(max-width:719px)]:border-s [@media(max-height:520px)_and_(min-width:480px)_and_(max-width:719px)]:shadow-none md:bottom-2 @min-[720px]/easy-setup:static @min-[720px]/easy-setup:z-auto @min-[720px]/easy-setup:h-full @min-[720px]/easy-setup:max-h-none @min-[720px]/easy-setup:w-84 @min-[960px]/easy-setup:w-96 @min-[1280px]/easy-setup:w-[27rem] @min-[720px]/easy-setup:rounded-none @min-[720px]/easy-setup:border-0 @min-[720px]/easy-setup:border-s @min-[720px]/easy-setup:shadow-none"
    >
      <div
        aria-hidden="true"
        className="mx-auto mt-2 h-1.5 w-10 shrink-0 rounded-full bg-border-color @min-[720px]/easy-setup:hidden"
      />
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border-color px-2.5 py-2 @min-[360px]/easy-setup:px-3.5 @min-[480px]/easy-setup:py-2.5 @min-[720px]/easy-setup:px-3 @min-[720px]/easy-setup:py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-accent3/10 text-accent3">
            {selectedMacro ? (
              <MacroGlyph
                {...(selectedMacro.icon !== undefined ? { icon: selectedMacro.icon } : {})}
                className="size-4"
              />
            ) : (
              <SlidersHorizontal className="size-4" aria-hidden="true" />
            )}
          </span>
          <span className="heading-group min-w-0 truncate" title={panelTitle}>
            {panelTitle}
          </span>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-lg"
          aria-label="بستن پنل تنظیمات"
          onClick={props.onClose}
          className="size-11 min-h-11 min-w-11 shrink-0 rounded-lg p-0 text-text-muted hover:bg-bg-primary hover:text-text-primary @min-[720px]/easy-setup:size-8 @min-[720px]/easy-setup:min-h-8 @min-[720px]/easy-setup:min-w-8"
        >
          <X className="size-4" aria-hidden="true" />
        </Button>
      </div>

      <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain p-2.5 @min-[360px]/easy-setup:p-3 @min-[480px]/easy-setup:p-3.5 @min-[720px]/easy-setup:p-3">
        {renderContent()}
      </div>
    </aside>
  );
}
