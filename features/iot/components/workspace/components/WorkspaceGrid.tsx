import { LayoutGroup } from "motion/react";
import React from "react";
import { useShallow } from "zustand/react/shallow";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import SortableGroup from "../../SortableGroup";
import SortableSegmentCard from "../../SortableSegmentCard";
import type { SortableSegmentCardProps } from "../../sortable-segment-card/core/types";
import { getEffectiveGroupsCols } from "../core/gridUtils";
import type { IoTWorkspaceProps } from "../core/types";
import { useWorkspaceGrid } from "../hooks/useWorkspaceGrid";

const GROUP_STYLE_LUT = {
  1: { flexBasis: "100%" },
  2: { flexBasis: "calc(50% - 1rem - 0.1px)" },
  3: { flexBasis: "calc(33.3333% - 1.3333rem - 0.1px)" },
};

type SharedSegmentHandlers = Omit<
  SortableSegmentCardProps,
  | "segment"
  | "index"
  | "groupItemsCount"
  | "parentGroupsCols"
  | "groupMaxCols"
  | "animationsEnabled"
  | "isMobilePortrait"
>;

interface ConnectedSegmentCardProps extends SharedSegmentHandlers {
  segmentId: string;
  index: number;
  groupItemsCount: number;
  parentGroupsCols: number;
  groupMaxCols: number;
  animationsEnabled?: boolean;
  isMobilePortrait?: boolean;
}

const ConnectedSegmentCard = React.memo((props: ConnectedSegmentCardProps) => {
  const segment = useIoTStore(
    React.useCallback(
      (s) => s.segments.find((seg) => seg.id === props.segmentId),
      [props.segmentId],
    ),
  );

  if (!segment) return null;

  return <SortableSegmentCard segment={segment} {...props} />;
});

interface ConnectedGroupProps {
  groupName: string;
  groupIndex: number;
  groupConfigs: Record<string, { maxCols: number; icon?: string }>;
  handleGroupColsChange: (groupName: string, cols: number) => void;
  handleAddPlaceholder: (groupId: string) => void;
  handleRemoveGroup: (groupId: string) => void;
  animationsEnabled?: boolean;
  filteredGroupsOrderLength: number;
  groupsCols: number;
  isMobilePortrait: boolean;
  segmentProps: SharedSegmentHandlers;
}

const ConnectedGroup = React.memo((props: ConnectedGroupProps) => {
  const {
    groupName,
    groupIndex,
    groupConfigs,
    handleGroupColsChange,
    handleAddPlaceholder,
    handleRemoveGroup,
    animationsEnabled,
    filteredGroupsOrderLength,
    groupsCols,
    isMobilePortrait,
    segmentProps,
  } = props;

  const segmentIds = useIoTStore(
    useShallow((state) => {
      const ids: string[] = [];
      const len = state.segments.length;

      for (let i = 0; i < len; i++) {
        const seg = state.segments[i];

        if ((seg.group || "Test") === groupName) {
          ids.push(seg.id);
        }
      }

      // The canonical segment list stays shared; only this browser's display
      // order is applied when building the sortable group.
      const savedOrder = state.segmentOrderByGroup[groupName] ?? [];

      if (savedOrder.length === 0) return ids;

      const remaining = new Set(ids);
      const ordered = savedOrder.filter((id) => remaining.delete(id));

      for (const id of ids) {
        if (remaining.delete(id)) ordered.push(id);
      }

      return ordered;
    }),
  );

  const effectiveGroupsCols = getEffectiveGroupsCols(
    groupIndex,
    filteredGroupsOrderLength,
    groupsCols,
  );

  const style =
    isMobilePortrait || groupsCols === 1
      ? GROUP_STYLE_LUT[1]
      : groupsCols === 2
        ? GROUP_STYLE_LUT[2]
        : GROUP_STYLE_LUT[3];

  const handleColsChange = React.useCallback(
    (cols: number) => handleGroupColsChange(groupName, cols),
    [handleGroupColsChange, groupName],
  );

  const baseClasses = "cv-auto flex-grow flex-shrink-0 min-w-0 max-w-full";

  return (
    <div className={baseClasses} style={style}>
      <SortableGroup
        id={groupName}
        index={groupIndex}
        items={segmentIds}
        segmentCount={segmentIds.length}
        maxCols={groupConfigs[groupName]?.maxCols || 3}
        icon={groupConfigs[groupName]?.icon}
        onColsChange={handleColsChange}
        onAddPlaceholder={handleAddPlaceholder}
        onDeleteGroup={handleRemoveGroup}
        parentGroupsCols={effectiveGroupsCols}
        animationsEnabled={animationsEnabled}
      >
        {segmentIds.map((id: string, index: number) => (
          <ConnectedSegmentCard
            {...segmentProps}
            key={id}
            segmentId={id}
            index={index}
            groupItemsCount={segmentIds.length}
            parentGroupsCols={effectiveGroupsCols}
            groupMaxCols={groupConfigs[groupName]?.maxCols || 3}
            animationsEnabled={animationsEnabled}
            isMobilePortrait={isMobilePortrait}
          />
        ))}
      </SortableGroup>
    </div>
  );
});

type WorkspaceGridProps = Omit<
  IoTWorkspaceProps,
  "sensors" | "activeSegmentId" | "activeGroupId"
> & {
  selectedGroupFilter?: string | null;
};

export default function WorkspaceGrid({
  groupsOrder,
  groupsCols: initialGroupsCols,
  groupConfigs,
  animationsEnabled,
  selectedGroupFilter,
  handleGroupColsChange,
  handleAddPlaceholder,
  handleRemoveGroup,
  handleRemoveSegment,
  handleTogglePin,
  handleSetPinState,
  handleUpdateSegmentMode,
  handleUpdateSegmentAutoOff,
  handleUpdateSegmentRule,
  handleSetupPlaceholder,
}: WorkspaceGridProps) {
  const { isMobilePortrait, filteredGroupsOrder, groupsCols } = useWorkspaceGrid({
    groupsOrder,
    initialGroupsCols,
    selectedGroupFilter,
  });

  const segmentProps = React.useMemo(
    () => ({
      onRemove: handleRemoveSegment,
      onTogglePin: handleTogglePin,
      onSetPinState: handleSetPinState,
      onUpdateSegmentMode: handleUpdateSegmentMode,
      onUpdateSegmentAutoOff: handleUpdateSegmentAutoOff,
      onUpdateSegmentRule: handleUpdateSegmentRule,
      isLoadingIoT: false,
      onSetupPlaceholder: handleSetupPlaceholder,
    }),
    [
      handleRemoveSegment,
      handleTogglePin,
      handleSetPinState,
      handleUpdateSegmentMode,
      handleUpdateSegmentAutoOff,
      handleUpdateSegmentRule,
      handleSetupPlaceholder,
    ],
  );

  return (
    <div className="flex flex-wrap gap-8 w-full items-start">
      {filteredGroupsOrder.map((groupName, groupIndex) => (
        <LayoutGroup key={groupName} id={`group-layout-${groupName}`}>
          <ConnectedGroup
            groupName={groupName}
            groupIndex={groupIndex}
            groupConfigs={groupConfigs}
            handleGroupColsChange={handleGroupColsChange}
            handleAddPlaceholder={handleAddPlaceholder}
            handleRemoveGroup={handleRemoveGroup}
            animationsEnabled={animationsEnabled}
            filteredGroupsOrderLength={filteredGroupsOrder.length}
            groupsCols={groupsCols}
            isMobilePortrait={isMobilePortrait}
            segmentProps={segmentProps}
          />
        </LayoutGroup>
      ))}
    </div>
  );
}
