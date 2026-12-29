import type { CompositeDevice, IoTStoreState, Segment } from "@/features/iot/hooks/store/types";
import {
  collectHiddenCompositeSegmentIds,
  getCompositeDevicesForGroup,
} from "@/features/iot/utils/compositeDevices";
import {
  type BridgeAuthUserSnapshot,
  isCompositeVisibleForBridgeUser,
  isSegmentVisibleForBridgeUser,
} from "@/lib/authSessionBridge";

type SegmentState = Pick<IoTStoreState, "segments">;

type GroupState = Pick<IoTStoreState, "segments" | "segmentOrderByGroup">;

type CompositeGroupState = Pick<IoTStoreState, "compositeDevices">;

type VisibleGroupState = Pick<
  IoTStoreState,
  "segments" | "segmentOrderByGroup" | "compositeDevices"
>;

interface SegmentIndex {
  byId: Map<string, Segment>;
  byGroup: Map<string, Segment[]>;
  idsByGroup: Map<string, string[]>;
}

const EMPTY_SEGMENTS: Segment[] = [];
const EMPTY_IDS: string[] = [];
const EMPTY_ORDER: string[] = [];
const EMPTY_COMPOSITES: CompositeDevice[] = [];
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

    if (Array.isArray(segment.extraGroups)) {
      for (let i = 0; i < segment.extraGroups.length; i++) {
        const extra = segment.extraGroups[i]?.trim();

        if (!extra || extra === groupName) continue;

        let extraSegments = index.byGroup.get(extra);
        let extraIds = index.idsByGroup.get(extra);

        if (!extraSegments) {
          extraSegments = [];
          extraIds = [];
          index.byGroup.set(extra, extraSegments);
          index.idsByGroup.set(extra, extraIds);
        }

        if (!extraIds?.includes(segment.id)) {
          extraSegments.push(segment);
          extraIds?.push(segment.id);
        }
      }
    }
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
function createGroupSegmentIdsSelector(groupName: string) {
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

/** Keeps composite devices belonging to a single group referentially stable and RBAC-filtered. */
export function createGroupCompositeDevicesSelector(
  groupName: string,
  bridgeUser: BridgeAuthUserSnapshot | null = null,
) {
  let previousDevices: CompositeDevice[] | undefined;
  let previousResult: CompositeDevice[] = EMPTY_COMPOSITES;

  return (state: CompositeGroupState): CompositeDevice[] => {
    if (state.compositeDevices === previousDevices) return previousResult;
    previousDevices = state.compositeDevices;

    const matched = getCompositeDevicesForGroup(state.compositeDevices, groupName).filter(
      (device) => isCompositeVisibleForBridgeUser(bridgeUser, device.id, device.group || groupName),
    );

    previousResult = matched.length > 0 ? matched : EMPTY_COMPOSITES;

    return previousResult;
  };
}

/**
 * Returns ordered segment IDs for a group while excluding segments encapsulated inside
 * composite devices that have `hideMemberSegments` enabled, as well as segments blocked by RBAC.
 */
export function createVisibleGroupSegmentIdsSelector(
  groupName: string,
  bridgeUser: BridgeAuthUserSnapshot | null = null,
) {
  const baseSelector = createGroupSegmentIdsSelector(groupName);
  let previousBaseIds: string[] | undefined;
  let previousDevices: CompositeDevice[] | undefined;
  let previousVisible: string[] = EMPTY_IDS;

  return (state: VisibleGroupState): string[] => {
    const baseIds = baseSelector(state);

    if (baseIds === previousBaseIds && state.compositeDevices === previousDevices) {
      return previousVisible;
    }

    previousBaseIds = baseIds;
    previousDevices = state.compositeDevices;

    if (baseIds.length === 0) {
      previousVisible = baseIds;

      return previousVisible;
    }

    const hiddenIds =
      state.compositeDevices.length > 0
        ? collectHiddenCompositeSegmentIds(state.compositeDevices)
        : null;

    const visible: string[] = [];

    for (let i = 0; i < baseIds.length; i++) {
      const segId = baseIds[i];

      if (!segId || hiddenIds?.has(segId)) continue;

      if (bridgeUser && !isSegmentVisibleForBridgeUser(bridgeUser, segId, groupName)) {
        continue;
      }

      visible.push(segId);
    }

    previousVisible = visible.length > 0 ? visible : EMPTY_IDS;

    return previousVisible;
  };
}
