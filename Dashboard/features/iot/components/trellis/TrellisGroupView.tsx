"use client";

import { useView, useViewBadge, useViewTitle, useWorkspace } from "@danfessler/trellis-react";
import { Pencil } from "@/components/ui/dashboard-direct-icons";
import React from "react";
import { DeleteButton } from "@/components/ui/delete-button";
import { Plus } from "@/components/ui/hugeicons-groups/shell";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  createGroupCompositeDevicesSelector,
  createSegmentsByGroupSelector,
} from "@/features/iot/hooks/store/segmentSelectors";
import type { Macro, Segment } from "@/features/iot/hooks/store/types";
import { useBridgeAuthUser } from "@/features/iot/hooks/useBridgeAuthUser";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { AUX_CHIP_META } from "@/features/iot/utils/auxNodeUtils";
import { collectHiddenCompositeSegmentIds } from "@/features/iot/utils/compositeDevices";
import { getMacrosForGroup } from "@/features/iot/utils/macroGroupUtils";
import { getSegmentIcon, hasIcon, ICON_MAP } from "@/features/iot/utils/icons";
import {
  canBridgeUserEditHardwareConfig,
  isSegmentVisibleForBridgeUser,
} from "@/lib/authSessionBridge";
import CompositeDeviceCard from "../composite-devices/CompositeDeviceCard";
import TrellisSegmentTile, { type TrellisSegmentHandlers } from "./TrellisSegmentTile";
import MacroWorkspaceCard from "../workspace/components/MacroWorkspaceCard";
import { segmentViewId } from "./trellisLayout";
import {
  createTrellisActiveCountSelector,
  createTrellisAuxNodeSelector,
  createTrellisAuxUsedCountSelector,
} from "./trellisStoreSelectors";

export interface TrellisGroupViewParams {
  groupName: string;
}

interface TrellisGroupViewProps extends TrellisSegmentHandlers {
  animationsEnabled: boolean;
  onAddPlaceholder: (groupId: string) => void;
  onDeleteGroup: (groupId: string) => void;
  workspaceMacros?: Macro[];
  onExecuteMacro?: (macro: Macro) => void;
}

export default function TrellisGroupView({
  animationsEnabled,
  onAddPlaceholder,
  onDeleteGroup,
  onRemoveSegment,
  onTogglePin,
  onSetPinState,
  onUpdateSegmentMode,
  onUpdateSegmentAutoOff,
  onSetupPlaceholder,
  workspaceMacros = [],
  onExecuteMacro,
}: TrellisGroupViewProps) {
  const view = useView<TrellisGroupViewParams>();
  const ws = useWorkspace();
  const groupName = view.params.groupName;
  const bridgeUser = useBridgeAuthUser();
  const canEditHardware = canBridgeUserEditHardwareConfig(bridgeUser);

  const groupSegmentsSelector = React.useMemo(
    () => createSegmentsByGroupSelector(groupName),
    [groupName],
  );

  const rawGroupSegments = useIoTStore(groupSegmentsSelector);

  const groupMacros = React.useMemo(
    () => getMacrosForGroup(workspaceMacros, groupName),
    [groupName, workspaceMacros],
  );

  const groupSegments = React.useMemo(
    () =>
      rawGroupSegments.filter((seg) =>
        isSegmentVisibleForBridgeUser(bridgeUser, seg.id, groupName),
      ),
    [bridgeUser, groupName, rawGroupSegments],
  );

  const allCompositeDevices = useIoTStore((s) => s.compositeDevices);

  const groupCompositeSelector = React.useMemo(
    () => createGroupCompositeDevicesSelector(groupName, bridgeUser),
    [bridgeUser, groupName],
  );

  const groupCompositeDevices = useIoTStore(groupCompositeSelector);

  const visibleGroupSegments = React.useMemo(() => {
    if (allCompositeDevices.length === 0) return groupSegments;

    const hiddenIds = collectHiddenCompositeSegmentIds(allCompositeDevices);

    if (hiddenIds.size === 0) return groupSegments;

    return groupSegments.filter((segment) => !hiddenIds.has(segment.id));
  }, [allCompositeDevices, groupSegments]);

  const groupIcon = useIoTStore((s) => s.groupConfigs[groupName]?.icon);

  const auxNodeSelector = React.useMemo(() => createTrellisAuxNodeSelector(groupName), [groupName]);

  const auxNode = useIoTStore(auxNodeSelector);

  const auxUsedCountSelector = React.useMemo(
    () => createTrellisAuxUsedCountSelector(auxNode?.nodeId),
    [auxNode?.nodeId],
  );

  const auxUsedCount = useIoTStore(auxUsedCountSelector);

  const openAuxNodeModal = useIoTStore((s) => s.openAuxNodeModal);

  const activeCountSelector = React.useMemo(
    () => createTrellisActiveCountSelector(groupSegments),
    [groupSegments],
  );

  const activeCount = useIoTStore(activeCountSelector);

  useViewTitle(groupName);
  useViewBadge(activeCount > 0 ? activeCount : null);

  const handlePopOutSegment = React.useCallback(
    (seg: Segment) => {
      ws.open("segment", {
        id: segmentViewId(seg.id),
        params: { segmentId: seg.id },
        title: seg.type === "placeholder" ? `جایگاه خالی (${groupName})` : seg.title,
        placement: "float",
        reuse: "params",
      });
    },
    [ws, groupName],
  );

  const isCompactPanel = view.size.width < 320;

  return (
    <div
      dir="rtl"
      className="@container/trellis-group flex size-full flex-col overflow-hidden text-start"
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border-color bg-card-hover-bg/60 px-2.5 py-2 @sm/trellis-group:px-3.5">
        <div className="flex min-w-0 items-center gap-2">
          <div
            aria-hidden="true"
            className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-accent4/35 bg-accent4-transparent text-accent4"
          >
            {groupIcon ? (
              hasIcon(groupIcon) ? (
                React.createElement(getSegmentIcon(groupIcon), {
                  className: "size-4",
                  strokeWidth: 1.5,
                })
              ) : (
                <span className="text-sm leading-none">{groupIcon}</span>
              )
            ) : (
              React.createElement(ICON_MAP.Layers, { className: "size-4", strokeWidth: 1.5 })
            )}
          </div>

          <div className="min-w-0">
            <h2 className="heading-panel truncate font-sans">{groupName}</h2>
            {auxNode ? (
              <span
                dir="ltr"
                className="mt-0.5 inline-flex max-w-full items-center gap-1 rounded border border-accent4/40 bg-accent4-transparent px-1.5 py-0 font-mono text-nano font-medium tabular-nums text-text-primary"
              >
                <span
                  className={`size-1.5 shrink-0 rounded-full ${
                    auxNode.online ? "bg-success" : "bg-text-muted/60"
                  }`}
                />
                <span className="truncate">
                  {AUX_CHIP_META[auxNode.chipType].shortLabel} · {auxNode.mac} · {auxUsedCount}/
                  {auxNode.pinCapacity}
                </span>
              </span>
            ) : (
              <span className="block text-micro font-normal tabular-nums text-text-muted">
                {groupSegments.length} قطعه · {groupMacros.length} دکمه · {activeCount} فعال
              </span>
            )}
          </div>
        </div>

        {canEditHardware && (
          <div className="flex shrink-0 items-center gap-1.5">
            {auxNode && (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      onClick={() => openAuxNodeModal(auxNode.nodeId)}
                      aria-label={`ویرایش برد کمکی ${auxNode.name}`}
                      className="inline-flex size-7 cursor-pointer items-center justify-center rounded-lg border border-border-color bg-card-bg text-text-secondary transition-colors duration-150 md:hover:border-accent3 md:hover:text-accent3"
                    >
                      <Pencil className="size-3.5 shrink-0" strokeWidth={1.75} />
                    </button>
                  }
                />
                <TooltipContent>ویرایش برد کمکی</TooltipContent>
              </Tooltip>
            )}

            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    onClick={() => onAddPlaceholder(groupName)}
                    aria-label={`افزودن قطعه جدید به گروه ${groupName}`}
                    className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border border-border-color bg-card-bg px-2 text-xs font-medium text-text-primary transition-colors duration-150 md:hover:bg-accent3 md:hover:text-accent3-foreground"
                  >
                    <Plus className="size-3.5 shrink-0" strokeWidth={1.75} />
                    <span className="hidden @xs/trellis-group:inline">قطعه</span>
                  </button>
                }
              />
              <TooltipContent>افزودن جایگاه قطعه جدید</TooltipContent>
            </Tooltip>

            <DeleteButton
              size="xs"
              left
              resetAfter={0}
              onConfirm={() => onDeleteGroup(groupName)}
              label={auxNode ? `حذف برد کمکی ${groupName}` : `حذف گروه ${groupName}`}
            />
          </div>
        )}
      </div>

      <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain p-2.5 @sm/trellis-group:p-3">
        {visibleGroupSegments.length === 0 &&
        groupCompositeDevices.length === 0 &&
        groupMacros.length === 0 ? (
          <div className="flex h-full min-h-[120px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border-color p-4 text-center text-xs text-text-muted">
            <span>هنوز قطعه‌ای در این گروه نیست</span>
            {canEditHardware && (
              <button
                type="button"
                onClick={() => onAddPlaceholder(groupName)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border-color bg-secondary px-2.5 py-1 text-xs font-medium text-text-primary hover:border-accent3"
              >
                <Plus className="size-3.5" strokeWidth={1.5} />
                افزودن اولین قطعه
              </button>
            )}
          </div>
        ) : (
          <div className="grid auto-rows-fr content-start grid-cols-1 gap-2.5 @md/trellis-group:grid-cols-2 @md/trellis-group:gap-3 @3xl/trellis-group:grid-cols-3 @5xl/trellis-group:grid-cols-4">
            {groupCompositeDevices.map((device) => (
              <CompositeDeviceCard
                key={device.id}
                device={device}
                animationsEnabled={animationsEnabled}
                compact={isCompactPanel}
              />
            ))}
            {visibleGroupSegments.map((segment) => (
              <TrellisSegmentTile
                key={segment.id}
                segment={segment}
                compact={isCompactPanel}
                animationsEnabled={animationsEnabled}
                onRemoveSegment={onRemoveSegment}
                onTogglePin={onTogglePin}
                onSetPinState={onSetPinState}
                {...(onUpdateSegmentMode !== undefined ? { onUpdateSegmentMode } : {})}
                {...(onUpdateSegmentAutoOff !== undefined ? { onUpdateSegmentAutoOff } : {})}
                {...(onSetupPlaceholder !== undefined ? { onSetupPlaceholder } : {})}
                onPopOutSegment={handlePopOutSegment}
              />
            ))}
            {groupMacros.map((macro) => (
              <MacroWorkspaceCard
                key={macro.id}
                macro={macro}
                {...(onExecuteMacro !== undefined ? { onExecute: onExecuteMacro } : {})}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
