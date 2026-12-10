"use client";

import type { DragEndEvent, DragStartEvent } from "@dnd-kit/react";
import { isSortable } from "@dnd-kit/react/sortable";
import { useCallback } from "react";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";

function moveItem<T>(items: T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= items.length ||
    toIndex >= items.length
  ) {
    return items;
  }

  const next = items.slice();
  const [item] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, item);

  return next;
}

export type DragEndDecision =
  | { kind: "none" }
  | { kind: "remove_group"; groupId: string }
  | { kind: "remove_segment"; segmentId: string }
  | { kind: "reorder_group"; activeGroupId: string; overGroupId: string };

export type DragEntityType = NonNullable<DragEndEvent["operation"]["source"]>["type"] | undefined;

function resolveDragEndDecision(
  activeId: string,
  activeType: DragEntityType,
  overId: string | null,
): DragEndDecision {
  if (!overId) return { kind: "none" };

  if (overId === "trash-dropzone") {
    if (activeType === "Group") {
      return {
        kind: "remove_group",
        groupId: activeId.startsWith("group-") ? activeId.slice(6) : activeId,
      };
    }

    if (activeType === "Segment") {
      return { kind: "remove_segment", segmentId: activeId };
    }

    return { kind: "none" };
  }

  if (activeType === "Group") {
    const activeGroupId = activeId.startsWith("group-") ? activeId.slice(6) : activeId;
    const overGroupId = overId.startsWith("group-") ? overId.slice(6) : overId;

    if (activeGroupId !== overGroupId) {
      return { kind: "reorder_group", activeGroupId, overGroupId };
    }
  }

  return { kind: "none" };
}

export function useAchaemenidDnd({
  handleRemoveGroup,
  handleRemoveSegment,
}: {
  handleRemoveGroup: (groupId: string) => void;
  handleRemoveSegment: (id: string) => void;
}) {
  const setGroupsOrder = useIoTStore((state) => state.setGroupsOrder);
  const setSegmentOrderByGroup = useIoTStore((state) => state.setSegmentOrderByGroup);
  const setActiveSegmentId = useIoTStore((state) => state.setActiveSegmentId);
  const setActiveGroupId = useIoTStore((state) => state.setActiveGroupId);

  const resolveSortableSegmentId = (source: {
    id: string | number;
    data?: unknown;
  }): string => {
    const data = source.data as { segmentId?: unknown } | undefined;

    if (data && typeof data.segmentId === "string" && data.segmentId) {
      return data.segmentId;
    }

    const rawId = String(source.id);
    const sepIdx = rawId.indexOf("::");

    return sepIdx >= 0 ? rawId.slice(sepIdx + 2) : rawId;
  };

  const handleDragStart = useCallback(
    (event: DragStartEvent) => {
      const source = event.operation.source;

      if (!source) return;

      if (source.type === "Group") setActiveGroupId(String(source.id));
      else setActiveSegmentId(resolveSortableSegmentId(source));
    },
    [setActiveGroupId, setActiveSegmentId],
  );

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      setActiveSegmentId(null);
      setActiveGroupId(null);

      const { source, target } = event.operation;

      if (!source || event.canceled) return;

      const canonicalSourceId =
        source.type === "Group" ? String(source.id) : resolveSortableSegmentId(source);

      const decision = resolveDragEndDecision(
        canonicalSourceId,
        source.type,
        target ? String(target.id) : null,
      );

      if (decision.kind === "remove_group") {
        handleRemoveGroup(decision.groupId);

        return;
      }

      if (decision.kind === "remove_segment") {
        handleRemoveSegment(decision.segmentId);

        return;
      }

      if (!isSortable(source) || source.initialIndex === source.index) return;

      if (source.type === "Group") {
        setGroupsOrder((previous) => moveItem(previous, source.initialIndex, source.index));

        return;
      }

      if (
        source.type === "Segment" &&
        source.initialGroup != null &&
        source.initialGroup === source.group
      ) {
        const groupId = String(source.initialGroup);
        const store = useIoTStore.getState();

        const groupSegmentIds = store.segments
          .filter(
            (segment) =>
              (segment.group || "Test") === groupId ||
              (Array.isArray(segment.extraGroups) && segment.extraGroups.includes(groupId)),
          )
          .map((segment) => segment.id);

        const remaining = new Set(groupSegmentIds);
        const savedOrder = store.segmentOrderByGroup[groupId] ?? [];

        const currentOrder = [
          ...savedOrder.filter((id) => remaining.delete(id)),
          ...groupSegmentIds.filter((id) => remaining.delete(id)),
        ];

        setSegmentOrderByGroup((previous) => ({
          ...previous,
          [groupId]: moveItem(currentOrder, source.initialIndex, source.index),
        }));
      }
    },
    [
      handleRemoveGroup,
      handleRemoveSegment,
      setGroupsOrder,
      setSegmentOrderByGroup,
      setActiveSegmentId,
      setActiveGroupId,
    ],
  );

  return {
    handleDragStart,
    handleDragEnd,
  };
}

/** @alias */
export const useDashboardDnd = useAchaemenidDnd;
