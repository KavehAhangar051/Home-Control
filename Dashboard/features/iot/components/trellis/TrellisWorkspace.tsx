"use client";

import { ViewType, Workspace } from "@danfessler/trellis-react";
import "@danfessler/trellis/style.css";
import { useMemo } from "react";
import { Cpu } from "@/components/ui/hugeicons-groups/controls";
import { Layers, Plus } from "@/components/ui/hugeicons-groups/shell";
import type { IoTWorkspaceProps } from "@/features/iot/components/workspace/core/types";
import { useBridgeAuthUser } from "@/features/iot/hooks/useBridgeAuthUser";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import {
  canBridgeUserEditHardwareConfig,
  filterVisibleBridgeGroups,
  isSegmentVisibleForBridgeUser,
} from "@/lib/authSessionBridge";
import TrellisChromeBar from "./TrellisChromeBar";
import TrellisGroupView from "./TrellisGroupView";
import TrellisSegmentView from "./TrellisSegmentView";
import {
  getTrellisStorageKey,
  TRELLIS_LAYOUT_VERSION,
  translateTrellisMenuEntries,
} from "./trellisLayout";
import { TRELLIS_TOKENS, useTrellisWorkspaceController } from "./useTrellisWorkspaceController";

type TrellisWorkspaceProps = Omit<
  IoTWorkspaceProps,
  | "sensors"
  | "handleDragStart"
  | "handleDragOver"
  | "handleDragEnd"
  | "activeSegmentId"
  | "activeGroupId"
>;

export default function TrellisWorkspace({
  groupsOrder,
  animationsEnabled = true,
  selectedGroupFilter = null,
  handleAddPlaceholder,
  handleRemoveGroup,
  handleRemoveSegment,
  handleTogglePin,
  handleSetPinState,
  handleUpdateSegmentMode,
  handleUpdateSegmentAutoOff,
  handleSetupPlaceholder,
  workspaceMacros = [],
  handleExecuteMacro,
}: TrellisWorkspaceProps) {
  const isDark = useIoTStore((s) => s.isDark);
  const segments = useIoTStore((s) => s.segments);
  const compositeDevices = useIoTStore((s) => s.compositeDevices);
  const setActiveWorkspaceView = useIoTStore((s) => s.setActiveWorkspaceView);
  const setActiveModulesTab = useIoTStore((s) => s.setActiveModulesTab);
  const bridgeUser = useBridgeAuthUser();
  const canEditHardware = canBridgeUserEditHardwareConfig(bridgeUser);

  const visibleGroupsOrder = useMemo(
    () => filterVisibleBridgeGroups(bridgeUser, groupsOrder, segments, compositeDevices),
    [bridgeUser, groupsOrder, segments, compositeDevices],
  );

  const visibleSegments = useMemo(
    () =>
      segments.filter((seg) =>
        isSegmentVisibleForBridgeUser(bridgeUser, seg.id, seg.group || "Test"),
      ),
    [bridgeUser, segments],
  );

  const {
    preset,
    defaultLayout,
    savedLayouts,
    activeSavedLayoutId,
    handleWorkspaceRef,
    handleChangePreset,
    handleResetLayout,
    handleSaveCurrentLayout,
    handleApplySavedLayout,
    handleDeleteSavedLayout,
    segmentTitleLookup,
  } = useTrellisWorkspaceController({
    groupsOrder: visibleGroupsOrder,
    segments: visibleSegments,
    selectedGroupFilter,
  });

  return (
    <div
      dir="ltr"
      className="trellis-rtl-host relative size-full min-h-[460px] flex-1 overflow-hidden rounded-2xl border border-border-color bg-bg-main shadow-xs"
    >
      <Workspace
        key={preset}
        ref={handleWorkspaceRef}
        theme={isDark ? "dark" : "light"}
        tokens={TRELLIS_TOKENS}
        navigation="free"
        floating="overlay"
        motion={animationsEnabled ? "full" : "reduced"}
        tabs={{ fill: false, inset: 4 }}
        detail={{ size: 48, outline: 2 }}
        storageKey={getTrellisStorageKey(preset)}
        version={TRELLIS_LAYOUT_VERSION}
        defaultLayout={defaultLayout}
        label="فضای کاری آزاد گروه‌ها و قطعات"
        panelMenu={(entries) => translateTrellisMenuEntries(entries)}
        onMissingType={() => "drop"}
      >
        <ViewType
          id="group"
          title={(view) => String(view.params["groupName"] || "گروه")}
          icon={<Layers className="size-3.5" aria-hidden="true" />}
          closable={false}
          minSize={{ width: 240, height: 190 }}
          placement="stage"
        >
          <TrellisGroupView
            animationsEnabled={animationsEnabled}
            onAddPlaceholder={handleAddPlaceholder}
            onDeleteGroup={handleRemoveGroup}
            onRemoveSegment={handleRemoveSegment}
            onTogglePin={handleTogglePin}
            onSetPinState={handleSetPinState}
            onUpdateSegmentMode={handleUpdateSegmentMode}
            onUpdateSegmentAutoOff={handleUpdateSegmentAutoOff}
            onSetupPlaceholder={handleSetupPlaceholder}
            workspaceMacros={workspaceMacros}
            {...(handleExecuteMacro !== undefined ? { onExecuteMacro: handleExecuteMacro } : {})}
          />
        </ViewType>

        <ViewType
          id="segment"
          title={(view) => segmentTitleLookup(String(view.params["segmentId"] || ""))}
          icon={<Cpu className="size-3.5" aria-hidden="true" />}
          closable={preset !== "segments"}
          minSize={{ width: 170, height: 120 }}
          placement="stage"
        >
          <TrellisSegmentView
            animationsEnabled={animationsEnabled}
            onRemoveSegment={handleRemoveSegment}
            onTogglePin={handleTogglePin}
            onSetPinState={handleSetPinState}
            onUpdateSegmentMode={handleUpdateSegmentMode}
            onUpdateSegmentAutoOff={handleUpdateSegmentAutoOff}
            onSetupPlaceholder={handleSetupPlaceholder}
          />
        </ViewType>

        <Workspace.Empty>
          <div dir="rtl" className="flex flex-col items-center gap-3 p-6 text-center">
            <p className="text-sm font-medium text-text-secondary">
              هیچ پنلی در فضای آزاد باز نیست.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={handleResetLayout}
                className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl bg-accent3 px-4 text-xs font-bold text-accent3-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 focus-visible:ring-offset-2 focus-visible:ring-offset-bg-main"
              >
                بازگردانی پنل‌ها
              </button>
              {canEditHardware && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveModulesTab("add");
                    setActiveWorkspaceView("modules");
                  }}
                  className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-border-color bg-card-bg px-4 text-xs font-semibold text-text-primary transition-colors hover:border-accent3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 focus-visible:ring-offset-2 focus-visible:ring-offset-bg-main"
                >
                  <Plus className="size-4" aria-hidden="true" />
                  افزودن قطعه
                </button>
              )}
            </div>
          </div>
        </Workspace.Empty>

        <Workspace.Chrome>
          <TrellisChromeBar
            preset={preset}
            savedLayouts={savedLayouts}
            activeSavedLayoutId={activeSavedLayoutId}
            onChangePreset={handleChangePreset}
            onResetLayout={handleResetLayout}
            onSaveCurrentLayout={handleSaveCurrentLayout}
            onApplySavedLayout={handleApplySavedLayout}
            onDeleteSavedLayout={handleDeleteSavedLayout}
          />
        </Workspace.Chrome>
      </Workspace>
    </div>
  );
}
