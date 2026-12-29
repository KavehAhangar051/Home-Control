import { DragOverlay } from "@dnd-kit/react";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { getMacrosForGroup } from "@/features/iot/utils/macroGroupUtils";
import MacroWorkspaceCard from "./MacroWorkspaceCard";
import { useMediaQuery } from "../../../hooks/useMediaQuery";
import SortableGroup from "../../sortable-group";
import SortableSegmentCard from "../../sortable-segment-card";
import { getEffectiveGroupsCols } from "../core/gridUtils";
import type { IoTWorkspaceProps } from "../core/types";

type WorkspaceDragOverlayProps = Pick<
  IoTWorkspaceProps,
  | "groupsOrder"
  | "activeSegmentId"
  | "activeGroupId"
  | "groupConfigs"
  | "isLoadingIoT"
  | "groupsCols"
  | "animationsEnabled"
  | "handleRemoveSegment"
  | "handleTogglePin"
  | "handleSetPinState"
  | "handleUpdateSegmentMode"
  | "handleUpdateSegmentAutoOff"
  | "handleUpdateSegmentRule"
  | "workspaceMacros"
  | "handleExecuteMacro"
>;

function resolveOverlayGroupCols(
  segments: ReadonlyArray<{ group?: string }>,
  groupId: string,
  groupsCols: number,
): number {
  const groupsOrder = Array.from(new Set(segments.map((segment) => segment.group || "Test")));
  const groupIndex = groupsOrder.indexOf(groupId);

  return getEffectiveGroupsCols(Math.max(groupIndex, 0), groupsOrder.length, groupsCols);
}

const OVERLAY_WRAPPER_STYLE: React.CSSProperties = {
  opacity: 0.85,
  cursor: "grabbing",
  willChange: "transform",
};

export default function WorkspaceDragOverlay({
  groupsOrder,
  groupConfigs,
  isLoadingIoT,
  groupsCols,
  animationsEnabled,
  handleRemoveSegment,
  handleTogglePin,
  handleSetPinState,
  handleUpdateSegmentMode,
  handleUpdateSegmentAutoOff,
  handleUpdateSegmentRule,
  workspaceMacros = [],
  handleExecuteMacro,
}: WorkspaceDragOverlayProps) {
  const isMobilePortrait = useMediaQuery("(max-width: 767px) and (orientation: portrait)");

  return (
    <DragOverlay>
      {(source) => {
        const sourceId = String(source.id);
        const segments = useIoTStore.getState().segments;

        if (source.type === "Segment") {
          const activeSegment = segments.find((segment) => segment.id === sourceId);

          if (!activeSegment) return null;

          const groupId = activeSegment.group || "Test";
          const groupSegments = segments.filter((segment) => (segment.group || "Test") === groupId);
          const index = groupSegments.findIndex((segment) => segment.id === sourceId);
          const groupMaxCols = groupConfigs[groupId]?.maxCols || 3;
          const groupMacros = getMacrosForGroup(workspaceMacros, groupId);
          const effectiveGroupsCols = resolveOverlayGroupCols(segments, groupId, groupsCols);

          return (
            <div style={OVERLAY_WRAPPER_STYLE}>
              <SortableSegmentCard
                segment={activeSegment}
                onRemove={handleRemoveSegment}
                onTogglePin={handleTogglePin}
                onSetPinState={handleSetPinState}
                onUpdateSegmentMode={handleUpdateSegmentMode}
                onUpdateSegmentAutoOff={handleUpdateSegmentAutoOff}
                {...(handleUpdateSegmentRule !== undefined
                  ? { onUpdateSegmentRule: handleUpdateSegmentRule }
                  : {})}
                isLoadingIoT={isLoadingIoT}
                parentGroupsCols={effectiveGroupsCols}
                groupMaxCols={groupMaxCols}
                groupItemsCount={groupSegments.length + groupMacros.length}
                index={Math.max(index, 0)}
                {...(animationsEnabled !== undefined ? { animationsEnabled } : {})}
                isMobilePortrait={isMobilePortrait}
                isOverlayItem
              />
            </div>
          );
        }

        if (source.type === "Group") {
          const groupId = sourceId.startsWith("group-") ? sourceId.slice(6) : sourceId;
          const groupSegments = segments.filter((segment) => (segment.group || "Test") === groupId);
          const groupMacros = getMacrosForGroup(workspaceMacros, groupId);
          const effectiveGroupsCols = resolveOverlayGroupCols(segments, groupId, groupsCols);
          const groupMaxCols = groupConfigs[groupId]?.maxCols || 3;

          return (
            <div style={OVERLAY_WRAPPER_STYLE}>
              <SortableGroup
                id={groupId}
                index={Math.max(groupsOrder.indexOf(groupId), 0)}
                items={groupSegments.map((segment) => segment.id)}
                segmentCount={groupSegments.length + groupMacros.length}
                maxCols={groupMaxCols}
                {...(groupConfigs[groupId]?.icon !== undefined
                  ? { icon: groupConfigs[groupId].icon }
                  : {})}
                parentGroupsCols={groupsCols}
                onColsChange={() => {}}
                onAddPlaceholder={() => {}}
                onDeleteGroup={() => {}}
                {...(animationsEnabled !== undefined ? { animationsEnabled } : {})}
                isOverlayItem
              >
                {groupSegments.map((segment, index) => (
                  <SortableSegmentCard
                    key={segment.id}
                    segment={segment}
                    onRemove={handleRemoveSegment}
                    onTogglePin={handleTogglePin}
                    onSetPinState={handleSetPinState}
                    onUpdateSegmentMode={handleUpdateSegmentMode}
                    onUpdateSegmentAutoOff={handleUpdateSegmentAutoOff}
                    {...(handleUpdateSegmentRule !== undefined
                      ? { onUpdateSegmentRule: handleUpdateSegmentRule }
                      : {})}
                    isLoadingIoT={isLoadingIoT}
                    parentGroupsCols={effectiveGroupsCols}
                    groupMaxCols={groupMaxCols}
                    groupItemsCount={groupSegments.length + groupMacros.length}
                    index={index}
                    {...(animationsEnabled !== undefined ? { animationsEnabled } : {})}
                    isOverlayItem
                    isMobilePortrait={isMobilePortrait}
                  />
                ))}
                {groupMacros.map((macro) => (
                  <MacroWorkspaceCard
                    key={macro.id}
                    macro={macro}
                    {...(handleExecuteMacro !== undefined ? { onExecute: handleExecuteMacro } : {})}
                  />
                ))}
              </SortableGroup>
            </div>
          );
        }

        return null;
      }}
    </DragOverlay>
  );
}
