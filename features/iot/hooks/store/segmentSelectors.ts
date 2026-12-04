import type { IoTStoreState, Segment } from "@/features/iot/hooks/store/types";

type SegmentState = Pick<IoTStoreState, "segments">;

type GroupState = Pick<IoTStoreState, "segments" | "segmentOrderByGroup">;

interface SegmentIndex {
  byId: Map<string, Segment>;
  byGroup: Map<string, Segment[]>;
  idsByGroup: Map<string, string[]>;
}

const EMPTY_SEGMENTS: Segment[] = [];
const EMPTY_IDS: string[] = [];
const EMPTY_ORDER: string[] = [];
const segmentIndexes = new WeakMap<Segment[], SegmentIndex>();

function getSegmentIndex(segments: Segment[]): SegmentIndex {
  const cached = segmentIndexes.get(segments);

  if (cached) return cached;

  const index: SegmentIndex = {
    byId: new Map(),
    byGroup: new Map(),
    idsByGroup: new Map(),
  };

  for (const segment of segments) {
    const groupName = segment.group || "Test";
    index.byId.set(segment.id, segment);
    let groupSegments = index.byGroup.get(groupName);
    let groupIds = index.idsByGroup.get(groupName);

    if (!groupSegments) {
      groupSegments = [];
      groupIds = [];
      index.byGroup.set(groupName, groupSegments);
      index.idsByGroup.set(groupName, groupIds);
    }

    groupSegments.push(segment);
    groupIds?.push(segment.id);
  }

  segmentIndexes.set(segments, index);

  return index;
}

/** Shares one immutable segment index across Grid and Trellis selectors. */
export function createSegmentByIdSelector(segmentId: string) {
  return (state: SegmentState): Segment | undefined =>
    getSegmentIndex(state.segments).byId.get(segmentId);
}

/** Keeps the selected group array stable until the canonical segment array changes. */
export function createSegmentsByGroupSelector(groupName: string) {
  let previousSegments: Segment[] | undefined;
  let previousGroup: Segment[] = EMPTY_SEGMENTS;

  return (state: SegmentState): Segment[] => {
    if (state.segments === previousSegments) return previousGroup;
    previousSegments = state.segments;
    previousGroup = getSegmentIndex(state.segments).byGroup.get(groupName) ?? EMPTY_SEGMENTS;

    return previousGroup;
  };
}

/**
 * Rebuilds display order only when the segment list or this group's saved order changes.
 * The stored segment array remains canonical and is never reordered or mutated.
 */
export function createGroupSegmentIdsSelector(groupName: string) {
  let previousSegments: Segment[] | undefined;
  let previousSavedOrder: string[] | undefined;
  let previousIds: string[] = EMPTY_IDS;

  return (state: GroupState): string[] => {
    const savedOrder = state.segmentOrderByGroup[groupName] ?? EMPTY_ORDER;

    if (state.segments === previousSegments && savedOrder === previousSavedOrder) {
      return previousIds;
    }

    previousSegments = state.segments;
    previousSavedOrder = savedOrder;
    const groupIds = getSegmentIndex(state.segments).idsByGroup.get(groupName) ?? EMPTY_IDS;

    if (savedOrder.length === 0 || groupIds.length === 0) {
      previousIds = groupIds;

      return previousIds;
    }

    const remaining = new Set(groupIds);
    const ordered: string[] = [];

    for (const id of savedOrder) {
      if (remaining.delete(id)) ordered.push(id);
    }

    for (const id of groupIds) {
      if (remaining.delete(id)) ordered.push(id);
    }

    previousIds = ordered;

    return previousIds;
  };
}
