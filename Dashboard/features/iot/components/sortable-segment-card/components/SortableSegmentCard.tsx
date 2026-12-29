"use client";

import { useSortable } from "@dnd-kit/react/sortable";
import React, { useCallback, useMemo } from "react";
import { DEFAULT_DUST_OPTIONS, useDissolve } from "@/components/dissolve/dust";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { usePreferencesStore } from "@/features/iot/hooks/usePreferencesStore";
import { CSS_EASE_OUT } from "@/lib/ease";
import { getSegmentGridLayout } from "../../workspace/core/gridUtils";
import type { SortableSegmentCardProps } from "../core/types";
import { useSegmentDensity } from "../hooks/useSegmentDensity";
import ActiveCard from "./ActiveCard";
import PlaceholderCard from "./PlaceholderCard";

const SEGMENT_SPAN_CLASS = "sm:[grid-column:span_var(--segment-span,1)/span_var(--segment-span,1)]";

const SORTABLE_ANIMATED_TRANSITION = {
  duration: 240,
  easing: CSS_EASE_OUT,
} as const;

type SegmentCardStyle = React.CSSProperties & { "--segment-span": number };

function getSegmentCardStyle(
  isDragging: boolean,
  isSettingsOpen: boolean,
  segmentSpan: number,
  dissolving: boolean,
  isLongList: boolean,
  isUltraCompact: boolean,
): SegmentCardStyle {
  const canIsolate = !isDragging && !isSettingsOpen && !dissolving;

  return {
    zIndex: isDragging ? 50 : isSettingsOpen ? 40 : "auto",
    opacity: dissolving ? 0 : isDragging ? 0.35 : 1,
    pointerEvents: dissolving ? "none" : undefined,
    scale: isDragging ? 0.96 : 1,
    willChange: isDragging ? "transform" : undefined,
    contain: canIsolate ? "layout style paint" : undefined,
    contentVisibility: canIsolate && isLongList ? "auto" : undefined,
    containIntrinsicSize:
      canIsolate && isLongList ? (isUltraCompact ? "auto 78px" : "auto 108px") : undefined,
    "--segment-span": segmentSpan,
  };
}

function DraggingSegmentSkeleton({
  setNodeRef,
  style,
  isSettingsOpen,
  isUltraCompact,
}: {
  setNodeRef: (node: HTMLElement | null) => void;
  style: React.CSSProperties;
  isSettingsOpen: boolean;
  isUltraCompact: boolean;
}) {
  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`touch-none relative h-full ${SEGMENT_SPAN_CLASS} ${isSettingsOpen ? "!basis-full !max-w-full" : ""}`}
    >
      <div
        className={`size-full border-2 border-dashed border-accent3-medium/35 bg-card-bg/40 rounded-2xl ${
          isUltraCompact ? "min-h-[78px]" : "min-h-[108px]"
        } flex items-center justify-center`}
      >
        <div className="size-4 rounded-full border-2 border-accent3-medium/35 opacity-50" />
      </div>
    </div>
  );
}

function SortableSegmentCard(props: SortableSegmentCardProps) {
  const {
    segment,
    onRemove,
    parentGroupsCols = 1,
    groupMaxCols = 3,
    groupItemsCount = 1,
    index = 0,
    animationsEnabled = true,
  } = props;

  const isSettingsOpen = useIoTStore((s) => s.openSegmentMenuId === segment.id);
  const isPinOn = useIoTStore((s) => Boolean(s.pinsState[segment.pin]));
  const dragDropLockEnabled = usePreferencesStore((state) => state.dragDropLockEnabled);
  const { ref: dissolveRef, dissolving, dissolve } = useDissolve<HTMLDivElement>();

  const primaryGroup = segment.group || "Test";
  const resolvedGroup = props.groupName || primaryGroup;
  const isExtraInstance = resolvedGroup !== primaryGroup;
  const sortableId = isExtraInstance ? `${resolvedGroup}::${segment.id}` : segment.id;

  const sortableData = useMemo(
    () => ({ group: resolvedGroup, segmentId: segment.id }),
    [resolvedGroup, segment.id],
  );

  const acceptSortable = useCallback(
    (source: { type?: unknown; data?: { group?: unknown } }) =>
      source.type === "Segment" && source.data?.group === resolvedGroup,
    [resolvedGroup],
  );

  const {
    ref: sortableRef,
    handleRef,
    isDragging,
  } = useSortable({
    id: sortableId,
    index,
    group: resolvedGroup,
    type: "Segment",
    accept: acceptSortable,
    data: sortableData,
    disabled: props.isOverlayItem || dissolving || dragDropLockEnabled,
    transition: animationsEnabled ? SORTABLE_ANIMATED_TRANSITION : null,
  });

  const setCardRef = useCallback(
    (node: HTMLDivElement | null) => {
      sortableRef(node);
      dissolveRef.current = node;
    },
    [sortableRef, dissolveRef],
  );

  const handleRemoveWithDust = useCallback(
    (id: string) => {
      void (async () => {
        await dissolve(DEFAULT_DUST_OPTIONS);
        onRemove(id);
      })();
    },
    [dissolve, onRemove],
  );

  const segmentSpan = getSegmentGridLayout(groupItemsCount, groupMaxCols).getItemSpan(index);

  const { densityFactor, isUltraCompact, isCompact, isMobileTwoCol } = useSegmentDensity({
    groupMaxCols,
    groupItemsCount,
    index,
    parentGroupsCols,
    isMobilePortrait: Boolean(props.isMobilePortrait),
  });

  const isLongList = groupItemsCount > 6;

  const style = useMemo(
    () =>
      getSegmentCardStyle(
        isDragging,
        isSettingsOpen,
        segmentSpan,
        dissolving,
        isLongList,
        isUltraCompact,
      ),
    [isDragging, isSettingsOpen, segmentSpan, dissolving, isLongList, isUltraCompact],
  );

  if (props.isOverlayItem) {
    return (
      <div className="relative h-full">
        <ActiveCard
          {...props}
          isPinOn={isPinOn}
          isCompact={isCompact}
          isUltraCompact={isUltraCompact}
          isMobileTwoCol={isMobileTwoCol}
          densityFactor={densityFactor}
        />
      </div>
    );
  }

  if (isDragging) {
    return (
      <DraggingSegmentSkeleton
        setNodeRef={sortableRef}
        style={style}
        isSettingsOpen={isSettingsOpen}
        isUltraCompact={isUltraCompact}
      />
    );
  }

  if (segment.type === "placeholder") {
    return (
      <div
        ref={setCardRef}
        style={style}
        className={`relative h-full select-none ${SEGMENT_SPAN_CLASS}`}
      >
        <PlaceholderCard
          segment={segment}
          onRemove={handleRemoveWithDust}
          {...(props.onSetupPlaceholder !== undefined
            ? { onSetupPlaceholder: props.onSetupPlaceholder }
            : {})}
          handleRef={handleRef}
          isCompact={isCompact}
          isUltraCompact={isUltraCompact}
          animationsEnabled={animationsEnabled}
        />
      </div>
    );
  }

  return (
    <div
      ref={setCardRef}
      style={style}
      data-sortable-card
      className={`relative h-full ${dissolving ? "transition-none" : "transition-opacity duration-200 ease-[var(--ease-out)] motion-reduce:transition-none"} ${SEGMENT_SPAN_CLASS} ${isSettingsOpen ? "z-40" : ""}`}
    >
      <ActiveCard
        {...props}
        onRemove={handleRemoveWithDust}
        isPinOn={isPinOn}
        isCompact={isCompact}
        isUltraCompact={isUltraCompact}
        isMobileTwoCol={isMobileTwoCol}
        densityFactor={densityFactor}
        handleRef={handleRef}
      />
    </div>
  );
}

export default React.memo(SortableSegmentCard, (prevProps, nextProps) => {
  return (
    prevProps.segment === nextProps.segment &&
    prevProps.groupName === nextProps.groupName &&
    prevProps.parentGroupsCols === nextProps.parentGroupsCols &&
    prevProps.groupMaxCols === nextProps.groupMaxCols &&
    prevProps.groupItemsCount === nextProps.groupItemsCount &&
    prevProps.index === nextProps.index &&
    prevProps.animationsEnabled === nextProps.animationsEnabled &&
    prevProps.isOverlayItem === nextProps.isOverlayItem &&
    prevProps.isMobilePortrait === nextProps.isMobilePortrait
  );
});
