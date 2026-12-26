import type { AuxNodeConfig, IoTStoreState, Segment } from "@/features/iot/hooks/store/types";
import type { BezierWireGeometry } from "./canvasGeometry";
import { isReadOnlyInputSegment } from "@/features/iot/utils/analogInput";
import {
  findAuxNodeByGroup,
  getAuxNodeActiveSegmentCount,
} from "@/features/iot/utils/auxNodeUtils";

type CanvasGroupSelectorState = Pick<
  IoTStoreState,
  "auxNodes" | "groupConfigs" | "segments" | "pinsState" | "openAuxNodeModal"
>;

export function createCanvasActiveWireGeometrySelector(
  entries: readonly { pin: string; geometry: BezierWireGeometry }[],
) {
  let previousPinsState: IoTStoreState["pinsState"] | undefined;
  let previousActiveGeometries: BezierWireGeometry[] = [];

  return (state: Pick<IoTStoreState, "pinsState">): BezierWireGeometry[] => {
    if (state.pinsState === previousPinsState) return previousActiveGeometries;

    previousPinsState = state.pinsState;
    const nextActiveGeometries: BezierWireGeometry[] = [];

    for (const entry of entries) {
      if (state.pinsState[entry.pin]) nextActiveGeometries.push(entry.geometry);
    }

    previousActiveGeometries = nextActiveGeometries;

    return previousActiveGeometries;
  };
}

export interface CanvasGroupNodeSnapshot {
  groupIcon: string | undefined;
  auxNode: AuxNodeConfig | undefined;
  auxUsedCount: number;
  openAuxNodeModal: IoTStoreState["openAuxNodeModal"];
  activeCount: number;
  controllableCount: number;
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
