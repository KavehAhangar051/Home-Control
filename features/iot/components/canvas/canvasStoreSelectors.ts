import type { AuxNodeConfig, IoTStoreState, Segment } from "@/features/iot/hooks/store/types";
import { isReadOnlyInputSegment } from "@/features/iot/utils/analogInput";
import {
  findAuxNodeByGroup,
  getAuxNodeActiveSegmentCount,
} from "@/features/iot/utils/auxNodeUtils";
import type { CanvasWireConnection } from "./canvasTypes";

type CanvasWireSelectorState = Pick<IoTStoreState, "pinsState">;

type CanvasGroupSelectorState = Pick<
  IoTStoreState,
  "auxNodes" | "groupConfigs" | "segments" | "pinsState" | "openAuxNodeModal"
>;

export interface CanvasGroupNodeSnapshot {
  groupIcon: string | undefined;
  auxNode: AuxNodeConfig | undefined;
  auxUsedCount: number;
  openAuxNodeModal: IoTStoreState["openAuxNodeModal"];
  activeCount: number;
  controllableCount: number;
}

/**
 * Reuses the derived pin-activity array until the immutable pinsState reference changes.
 * Zustand still checks the selector on every store update, but unrelated UI/theme updates
 * no longer allocate and map a new array for every Canvas wire.
 */
export function createCanvasWireActivitySelector(connections: readonly CanvasWireConnection[]) {
  let previousPinsState: CanvasWireSelectorState["pinsState"] | undefined;
  let previousActiveStates: boolean[] = [];

  return (state: CanvasWireSelectorState): boolean[] => {
    if (state.pinsState === previousPinsState) {
      return previousActiveStates;
    }

    previousPinsState = state.pinsState;
    previousActiveStates = connections.map((connection) =>
      connection.pin ? Boolean(state.pinsState[connection.pin]) : false,
    );

    return previousActiveStates;
  };
}

function countGroupSegments(
  groupSegments: readonly Segment[],
  pinsState: CanvasGroupSelectorState["pinsState"],
): Pick<CanvasGroupNodeSnapshot, "activeCount" | "controllableCount"> {
  let activeCount = 0;
  let controllableCount = 0;

  for (const segment of groupSegments) {
    if (segment.type !== "placeholder" && segment.pin) {
      if (!isReadOnlyInputSegment(segment)) controllableCount += 1;

      if (pinsState[segment.pin]) activeCount += 1;
    }
  }

  return { activeCount, controllableCount };
}

/**
 * Caches each derived group value against only the store slice it depends on.
 * Unrelated Zustand updates skip auxiliary-node searches, segment counts and pin scans.
 */
export function createCanvasGroupNodeSelector(
  groupName: string,
  groupSegments: readonly Segment[],
) {
  let previousAuxNodes: CanvasGroupSelectorState["auxNodes"] | undefined;
  let previousGroupConfigs: CanvasGroupSelectorState["groupConfigs"] | undefined;
  let previousSegments: CanvasGroupSelectorState["segments"] | undefined;
  let previousPinsState: CanvasGroupSelectorState["pinsState"] | undefined;
  let previousSnapshot: CanvasGroupNodeSnapshot | undefined;

  let auxNode: AuxNodeConfig | undefined;
  let auxUsedCount = 0;
  let groupIcon: string | undefined;
  let activeCount = 0;
  let controllableCount = 0;

  return (state: CanvasGroupSelectorState): CanvasGroupNodeSnapshot => {
    const auxNodesChanged = state.auxNodes !== previousAuxNodes;
    const groupConfigsChanged = state.groupConfigs !== previousGroupConfigs;
    const segmentsChanged = state.segments !== previousSegments;
    const pinsStateChanged = state.pinsState !== previousPinsState;
    const modalActionChanged = state.openAuxNodeModal !== previousSnapshot?.openAuxNodeModal;

    if (
      !previousSnapshot ||
      auxNodesChanged ||
      groupConfigsChanged ||
      segmentsChanged ||
      pinsStateChanged ||
      modalActionChanged
    ) {
      if (auxNodesChanged) {
        auxNode = findAuxNodeByGroup(state.auxNodes, groupName);
        previousAuxNodes = state.auxNodes;
      }

      if (auxNodesChanged || segmentsChanged) {
        auxUsedCount = auxNode ? getAuxNodeActiveSegmentCount(state.segments, auxNode.nodeId) : 0;
        previousSegments = state.segments;
      }

      if (groupConfigsChanged) {
        groupIcon = state.groupConfigs[groupName]?.icon;
        previousGroupConfigs = state.groupConfigs;
      }

      if (pinsStateChanged) {
        const counts = countGroupSegments(groupSegments, state.pinsState);
        activeCount = counts.activeCount;
        controllableCount = counts.controllableCount;
        previousPinsState = state.pinsState;
      }

      previousSnapshot = {
        groupIcon,
        auxNode,
        auxUsedCount,
        openAuxNodeModal: state.openAuxNodeModal,
        activeCount,
        controllableCount,
      };
    }

    return previousSnapshot;
  };
}
