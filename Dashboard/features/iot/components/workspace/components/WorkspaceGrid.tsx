import { LayoutGroup } from "motion/react";
import React from "react";
import {
  createGroupCompositeDevicesSelector,
  createSegmentByIdSelector,
  createVisibleGroupSegmentIdsSelector,
} from "@/features/iot/hooks/store/segmentSelectors";
import { useBridgeAuthUser } from "@/features/iot/hooks/useBridgeAuthUser";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { getMacrosForGroup } from "@/features/iot/utils/macroGroupUtils";
import type { Macro } from "@/features/iot/hooks/store/types";
import MacroWorkspaceCard from "./MacroWorkspaceCard";
import CompositeDeviceCard from "../../composite-devices/CompositeDeviceCard";
import SortableGroup from "../../sortable-group";
import SortableSegmentCard from "../../sortable-segment-card";
import type { SortableSegmentCardProps } from "../../sortable-segment-card/core/types";
import { getEffectiveGroupsCols } from "../core/gridUtils";
import type { IoTWorkspaceProps } from "../core/types";
import { useWorkspaceGrid } from "../hooks/useWorkspaceGrid";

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
  groupName: string;
  index: number;
  groupItemsCount: number;
  parentGroupsCols: number;
  groupMaxCols: number;
  animationsEnabled?: boolean;
  isMobilePortrait?: boolean;
}

const ConnectedSegmentCard = React.memo((props: ConnectedSegmentCardProps) => {
  const segmentSelector = React.useMemo(
    () => createSegmentByIdSelector(props.segmentId),
    [props.segmentId],
  );

  const segment = useIoTStore(segmentSelector);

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
  workspaceMacros: Macro[];
  handleExecuteMacro?: (macro: Macro) => void;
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
    workspaceMacros,
    handleExecuteMacro,
  } = props;

  const bridgeUser = useBridgeAuthUser();

  const segmentIdsSelector = React.useMemo(
    () => createVisibleGroupSegmentIdsSelector(groupName, bridgeUser),
    [bridgeUser, groupName],
  );

  const compositeDevicesSelector = React.useMemo(
    () => createGroupCompositeDevicesSelector(groupName, bridgeUser),
    [bridgeUser, groupName],
  );

  const segmentIds = useIoTStore(segmentIdsSelector);
  const compositeDevices = useIoTStore(compositeDevicesSelector);

  const groupMacros = React.useMemo(
    () => getMacrosForGroup(workspaceMacros, groupName),
    [groupName, workspaceMacros],
  );

  const totalVisibleCards = compositeDevices.length + segmentIds.length + groupMacros.length;

  const effectiveGroupsCols = getEffectiveGroupsCols(
    groupIndex,
    filteredGroupsOrderLength,
    groupsCols,
  );

  const handleColsChange = React.useCallback(
    (cols: number) => handleGroupColsChange(groupName, cols),
    [handleGroupColsChange, groupName],
  );

  return (
    <div className="cv-auto">
      <SortableGroup
        id={groupName}
        index={groupIndex}
        items={segmentIds}
        segmentCount={totalVisibleCards}
        maxCols={groupConfigs[groupName]?.maxCols || 3}
        {...(groupConfigs[groupName]?.icon !== undefined
          ? { icon: groupConfigs[groupName].icon }
          : {})}
        onColsChange={handleColsChange}
        onAddPlaceholder={handleAddPlaceholder}
        onDeleteGroup={handleRemoveGroup}
        parentGroupsCols={effectiveGroupsCols}
        {...(animationsEnabled !== undefined ? { animationsEnabled } : {})}
      >
        {compositeDevices.map((device) => (
          <CompositeDeviceCard
            key={device.id}
            device={device}
            {...(animationsEnabled !== undefined ? { animationsEnabled } : {})}
            compact={effectiveGroupsCols === 3}
          />
        ))}
        {segmentIds.map((id: string, index: number) => (
          <ConnectedSegmentCard
            {...segmentProps}
            key={id}
            segmentId={id}
            groupName={groupName}
            index={index}
            groupItemsCount={totalVisibleCards}
            parentGroupsCols={effectiveGroupsCols}
            groupMaxCols={groupConfigs[groupName]?.maxCols || 3}
            {...(animationsEnabled !== undefined ? { animationsEnabled } : {})}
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
  workspaceMacros = [],
  handleExecuteMacro,
}: WorkspaceGridProps) {
  const { isMobilePortrait, filteredGroupsOrder, groupsCols } = useWorkspaceGrid({
    groupsOrder,
    initialGroupsCols,
    ...(selectedGroupFilter !== undefined ? { selectedGroupFilter } : {}),
  });

  const segmentProps = React.useMemo(
    () => ({
      onRemove: handleRemoveSegment,
      onTogglePin: handleTogglePin,
      onSetPinState: handleSetPinState,
      onUpdateSegmentMode: handleUpdateSegmentMode,
      onUpdateSegmentAutoOff: handleUpdateSegmentAutoOff,
      ...(handleUpdateSegmentRule !== undefined
        ? { onUpdateSegmentRule: handleUpdateSegmentRule }
        : {}),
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
    <div className="workspace-groups" data-columns={groupsCols}>
      {filteredGroupsOrder.map((groupName, groupIndex) => (
        <LayoutGroup key={groupName} id={`group-layout-${groupName}`}>
          <ConnectedGroup
            groupName={groupName}
            groupIndex={groupIndex}
            groupConfigs={groupConfigs}
            handleGroupColsChange={handleGroupColsChange}
            handleAddPlaceholder={handleAddPlaceholder}
            handleRemoveGroup={handleRemoveGroup}
            {...(animationsEnabled !== undefined ? { animationsEnabled } : {})}
            filteredGroupsOrderLength={filteredGroupsOrder.length}
            groupsCols={groupsCols}
            isMobilePortrait={isMobilePortrait}
            segmentProps={segmentProps}
            workspaceMacros={workspaceMacros}
            {...(handleExecuteMacro !== undefined ? { handleExecuteMacro } : {})}
          />
        </LayoutGroup>
      ))}
    </div>
  );
}
