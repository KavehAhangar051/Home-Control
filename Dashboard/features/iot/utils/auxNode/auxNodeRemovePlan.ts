/**
 * @file features/iot/utils/auxNode/auxNodeRemovePlan.ts
 * @description Pure domain planner for removing a segment while restoring a
 * virtual placeholder slot inside an existing auxiliary ESP node group.
 */

import type { Segment } from "@/features/iot/hooks/store/types";
import type { AuxNodeConfig } from "@/features/iot/services/config/types";
import { createVirtualPlaceholder } from "./auxNodePins";

interface RemoveSegmentWithAuxRestorePlan {
  removed: Segment | undefined;
  nextSegments: Segment[];
  restoredPlaceholder: Segment | null;
}

/**
 * Pure domain planner for removing a segment while restoring a virtual placeholder slot
 * when a virtual segment inside an existing Auxiliary ESP node group is deleted.
 */
export function planRemoveSegmentWithAuxRestore(params: {
  id: string;
  segments: readonly Segment[];
  auxNodes: readonly AuxNodeConfig[];
  createId: () => string;
}): RemoveSegmentWithAuxRestorePlan {
  const { id, segments, auxNodes, createId } = params;
  const idx = segments.findIndex((s) => s.id === id);

  if (idx === -1) {
    return { removed: undefined, nextSegments: [...segments], restoredPlaceholder: null };
  }

  const removed = segments[idx]!;

  if (removed.type !== "placeholder" && removed.isVirtual && removed.nodeId !== undefined) {
    const ownerNode = auxNodes.find((n) => n.nodeId === removed.nodeId);

    if (ownerNode) {
      const currentSlotsInGroup = segments.filter(
        (s) => s.id !== id && (s.nodeId === ownerNode.nodeId || s.group === ownerNode.groupName),
      ).length;

      if (currentSlotsInGroup < ownerNode.pinCapacity) {
        const restoredPlaceholder = createVirtualPlaceholder(
          ownerNode.nodeId,
          removed.group || ownerNode.groupName,
          createId,
        );

        const nextSegments = [...segments];
        nextSegments[idx] = restoredPlaceholder;

        return { removed, nextSegments, restoredPlaceholder };
      }
    }
  }

  return {
    removed,
    nextSegments: segments.filter((s) => s.id !== id),
    restoredPlaceholder: null,
  };
}
