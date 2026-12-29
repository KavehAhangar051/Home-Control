"use client";

import { useSortable } from "@dnd-kit/react/sortable";
import React, { useCallback } from "react";
import { DEFAULT_DUST_OPTIONS, useDissolve } from "@/components/dissolve/dust";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { Card, CardContent } from "@/components/ui/card";
import { usePreferencesStore } from "@/features/iot/hooks/usePreferencesStore";
import { CSS_EASE_OUT } from "@/lib/ease";
import { getSegmentGridLayout } from "../../workspace/core/gridUtils";
import type { SortableGroupProps } from "../core/types";
import GroupHeader from "./GroupHeader";

type CustomGridTracksStyle = React.CSSProperties & { "--group-grid-tracks": number };

const GROUP_SORTABLE_TRANSITION = {
  duration: 250,
  easing: CSS_EASE_OUT,
} as const;

function GroupGrid({ style, children }: { style: React.CSSProperties; children: React.ReactNode }) {
  return (
    <div
      className="grid auto-rows-fr w-full min-w-0 grid-cols-1 gap-[var(--segment-gap)] p-(--surface-padding-lg) max-[374px]:gap-2 max-[374px]:p-2 text-start relative z-10 @[340px]/group:grid-cols-2 @md/group:grid-cols-[repeat(var(--group-grid-tracks,1),minmax(0,1fr))]"
      style={style}
    >
      {children}
    </div>
  );
}

/**
 * Displays a Smart Home zone/room group container with a unified header toolbar
 * and responsive sortable grid of device segments.
 */
function SortableGroup({
  id,
  index,
  items,
  segmentCount,
  maxCols,
  onColsChange,
  onAddPlaceholder,
  onDeleteGroup,
  parentGroupsCols = 1,
  animationsEnabled = true,
  icon,
  children,
  isOverlayItem,
}: SortableGroupProps) {
  const { ref: dissolveRef, dissolving, dissolve } = useDissolve<HTMLElement>();
  const sortableData = React.useMemo(() => ({ group: id }), [id]);
  const dashboardReducedMotion = useDashboardReducedMotion();
  const reduceMotion = dashboardReducedMotion;
  const dragDropLockEnabled = usePreferencesStore((state) => state.dragDropLockEnabled);

  const {
    ref: sortableRef,
    handleRef,
    isDragging,
  } = useSortable({
    id: `group-${id}`,
    index,
    group: "groups",
    type: "Group",
    accept: "Group",
    data: sortableData,
    disabled: isOverlayItem || dissolving || dragDropLockEnabled,
    transition: animationsEnabled && !reduceMotion ? GROUP_SORTABLE_TRANSITION : null,
  });

  const setGroupRef = useCallback(
    (node: HTMLElement | null) => {
      sortableRef(node);
      dissolveRef.current = node;
    },
    [sortableRef, dissolveRef],
  );

  const handleDeleteGroupWithDust = useCallback(
    (groupId: string) => {
      void (async () => {
        await dissolve(DEFAULT_DUST_OPTIONS);
        onDeleteGroup(groupId);
      })();
    },
    [dissolve, onDeleteGroup],
  );

  const style = React.useMemo<React.CSSProperties>(
    () => ({
      zIndex: isDragging ? 0 : "auto",
      opacity: dissolving ? 0 : isDragging ? 0.35 : 1,
      pointerEvents: dissolving ? "none" : undefined,
      willChange: isDragging ? "transform" : undefined,
    }),
    [dissolving, isDragging],
  );

  const { gridTracks } = getSegmentGridLayout(Math.max(items.length, segmentCount), maxCols);

  const contentStyle = React.useMemo<CustomGridTracksStyle>(
    () => ({ "--group-grid-tracks": gridTracks }),
    [gridTracks],
  );

  return (
    <section
      ref={setGroupRef}
      style={style}
      aria-label={`گروه ${id}، ${segmentCount} مورد`}
      className="@container/group relative group/group-card w-full min-w-0 flex flex-col bezel-shell"
    >
      <Card className="w-full min-w-0 relative group/body flex-grow !gap-0 !overflow-visible !rounded-[calc(1.25rem-1px-0.375rem)] max-[374px]:!rounded-[calc(1rem-1px-0.25rem)] !border !border-border-color !bg-card-bg !py-0 !shadow-none dark:!shadow-[inset_0_1px_1px_0_var(--edge-highlight)] !ring-0 transition-colors duration-200 ease-[var(--ease-out)] motion-reduce:transition-none">
        <GroupHeader
          id={id}
          segmentCount={segmentCount}
          maxCols={maxCols}
          {...(icon !== undefined ? { icon } : {})}
          onColsChange={onColsChange}
          onAddPlaceholder={onAddPlaceholder}
          onDeleteGroup={handleDeleteGroupWithDust}
          parentGroupsCols={parentGroupsCols}
          handleRef={handleRef}
        />

        <CardContent className="!px-0 !py-0">
          <GroupGrid style={contentStyle}>{children}</GroupGrid>
        </CardContent>
      </Card>
    </section>
  );
}

export default React.memo(SortableGroup);
