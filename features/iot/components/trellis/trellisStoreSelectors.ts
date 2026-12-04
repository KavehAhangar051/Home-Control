import type { AuxNodeConfig, IoTStoreState, Segment } from "@/features/iot/hooks/store/types";
import {
  findAuxNodeByGroup,
  getAuxNodeActiveSegmentCount,
} from "@/features/iot/utils/auxNodeUtils";

type AuxNodeState = Pick<IoTStoreState, "auxNodes">;

type SegmentState = Pick<IoTStoreState, "segments">;

type PinState = Pick<IoTStoreState, "pinsState">;

export function createTrellisAuxNodeSelector(groupName: string) {
  let previousAuxNodes: AuxNodeState["auxNodes"] | undefined;
  let previousAuxNode: AuxNodeConfig | undefined;

  return (state: AuxNodeState): AuxNodeConfig | undefined => {
    if (state.auxNodes === previousAuxNodes) return previousAuxNode;
    previousAuxNodes = state.auxNodes;
    previousAuxNode = findAuxNodeByGroup(state.auxNodes, groupName);

    return previousAuxNode;
  };
}

export function createTrellisAuxUsedCountSelector(nodeId: number | undefined) {
  let previousSegments: SegmentState["segments"] | undefined;
  let previousCount = 0;

  return (state: SegmentState): number => {
    if (nodeId === undefined) return 0;

    if (state.segments === previousSegments) return previousCount;
    previousSegments = state.segments;
    previousCount = getAuxNodeActiveSegmentCount(state.segments, nodeId);

    return previousCount;
  };
}

export function createTrellisActiveCountSelector(groupSegments: readonly Segment[]) {
  let previousPinsState: PinState["pinsState"] | undefined;
  let previousCount = 0;

  return (state: PinState): number => {
    if (state.pinsState === previousPinsState) return previousCount;
    previousPinsState = state.pinsState;
    let count = 0;

    for (const segment of groupSegments) {
      if (segment.type !== "placeholder" && segment.pin && state.pinsState[segment.pin]) {
        count += 1;
      }
    }

    previousCount = count;

    return count;
  };
}
