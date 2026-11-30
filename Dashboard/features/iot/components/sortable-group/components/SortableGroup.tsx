"use client";

import { useSortable } from "@dnd-kit/react/sortable";
import { AnimatePresence } from "motion/react";
import React, { useCallback } from "react";
import { DEFAULT_DUST_OPTIONS, useDissolve } from "@/components/dissolve/dust";
import { Card, CardContent } from "@/components/ui/card";
import { getSegmentGridLayout } from "../../workspace/core/gridUtils";
import type { SortableGroupProps } from "../core/types";
import GroupHeader from "./GroupHeader";

type CustomGridTracksStyle = React.CSSProperties & { "--group-grid-tracks": number };

function GroupGrid({ style, children }: { style: React.CSSProperties; children: React.ReactNode }) {
  return (
    <div
      className="grid auto-rows-fr w-full min-w-0 grid-cols-1 gap-3 p-3 text-right relative z-10 @sm/group:grid-cols-2 @sm/group:gap-3.5 @md/group:grid-cols-[repeat(var(--group-grid-tracks,1),minmax(0,1fr))] @md/group:gap-4 @md/group:p-4"
      style={style}
    >
      <AnimatePresence initial={false} mode="popLayout">
        {children}
      </AnimatePresence>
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
  const { ref: dissolveRef, dissolving, dissolve } = useDissolve<HTMLDivElement>();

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
    data: { group: id },
    disabled: isOverlayItem || dissolving,
    transition: animationsEnabled
      ? { duration: 350, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
      : null,
  });

  const setGroupRef = useCallback(
    (node: HTMLDivElement | null) => {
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

  const style: React.CSSProperties = {
    zIndex: isDragging ? 0 : "auto",
    opacity: dissolving ? 0 : isDragging ? 0.35 : 1,
    pointerEvents: dissolving ? "none" : undefined,
  };

  const { gridTracks } = getSegmentGridLayout(items.length, maxCols);

  const contentStyle = React.useMemo<CustomGridTracksStyle>(
    () => ({ "--group-grid-tracks": gridTracks }),
    [gridTracks],
  );

  return (
    <div
      ref={setGroupRef}
      style={style}
      className="@container/group relative group/group-card w-full flex flex-col bezel-shell"
    >
      <Card className="w-full relative group/body flex-grow !gap-0 !overflow-visible !rounded-[calc(1.25rem-1px-0.375rem)] !border !border-border-color !bg-card-bg !py-0 !shadow-none dark:!shadow-[inset_0_1px_1px_0_oklch(1_0_0/0.08)] !ring-0 transition-colors duration-200 ease-out">
        <GroupHeader
          id={id}
          segmentCount={segmentCount}
          maxCols={maxCols}
          icon={icon}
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
    </div>
  );
}

export default React.memo(SortableGroup);
