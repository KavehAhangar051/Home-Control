/**
 * @file features/iot/utils/auxNode/auxNodeUpdatePlan.ts
 * @description Pure domain planner for editing an existing auxiliary ESP node,
 * keeping its group, layout config and placeholder slots in sync.
 */

import type { GroupsSlice, Segment } from "@/features/iot/hooks/store/types";
import type { AuxNodeConfig } from "@/features/iot/services/config/types";
import type { CreateAuxNodeInput } from "./auxNodeCreatePlan";
import {
  AUX_NODE_NAME_MAX_BYTES,
  MAX_AUX_PIN_CAPACITY,
  resolveAuxChipType,
} from "./auxNodeMeta";
import { createVirtualPlaceholder, getAuxNodeActiveSegmentCount } from "./auxNodePins";
import { parseAndValidateMac, truncateUtf8String } from "./auxNodeValidation";

export type UpdateAuxNodePlan =
  | { ok: false; errorMessage: string }
  | {
      ok: true;
      node: AuxNodeConfig;
      nextAuxNodes: AuxNodeConfig[];
      nextGroupsOrder: string[];
      nextGroupConfigs: GroupsSlice["groupConfigs"];
      nextSegments: Segment[];
    };

/**
 * Pure domain planner for editing an existing Auxiliary ESP node.
 * Preserves `nodeId`, prevents lowering `pinCapacity` below active virtual segment count,
 * syncs renamed groups across layout and segments, and adjusts virtual placeholder slots.
 */
export function planUpdateAuxNode(params: {
  nodeId: number;
  input: CreateAuxNodeInput;
  auxNodes: readonly AuxNodeConfig[];
  groupsOrder: readonly string[];
  groupConfigs: GroupsSlice["groupConfigs"];
  segments: readonly Segment[];
  createId: () => string;
}): UpdateAuxNodePlan {
  const { nodeId, input, auxNodes, groupsOrder, groupConfigs, segments, createId } = params;
  const existing = auxNodes.find((n) => n.nodeId === nodeId);

  if (!existing) {
    return { ok: false, errorMessage: "برد کمکی مورد نظر پیدا نشد." };
  }

  const trimmedName = truncateUtf8String(input.name, AUX_NODE_NAME_MAX_BYTES).trim();

  if (!trimmedName) {
    return { ok: false, errorMessage: "نام برد کمکی نمی‌تواند خالی باشد." };
  }

  const macValidation = parseAndValidateMac(input.mac);

  if (!macValidation.ok) {
    return { ok: false, errorMessage: macValidation.error };
  }

  if (
    auxNodes.some((n) => n.nodeId !== nodeId && n.mac.toUpperCase() === macValidation.formatted)
  ) {
    return {
      ok: false,
      errorMessage: `آدرس MAC ${macValidation.formatted} قبلاً برای برد کمکی دیگری ثبت شده است.`,
    };
  }

  if (
    !Number.isInteger(input.pinCapacity) ||
    input.pinCapacity < 1 ||
    input.pinCapacity > MAX_AUX_PIN_CAPACITY
  ) {
    return {
      ok: false,
      errorMessage: `ظرفیت پایه برد کمکی باید عددی صحیح بین 1 تا ${MAX_AUX_PIN_CAPACITY} باشد.`,
    };
  }

  const activeCount = getAuxNodeActiveSegmentCount(segments, nodeId);

  if (input.pinCapacity < activeCount) {
    return {
      ok: false,
      errorMessage: `این برد هم‌اکنون ${activeCount} قطعه فعال دارد؛ ظرفیت پایه نمی‌تواند کمتر از ${activeCount} باشد.`,
    };
  }

  const nextGroupName = (input.groupName?.trim() || trimmedName).trim();

  if (
    nextGroupName !== existing.groupName &&
    (groupsOrder.includes(nextGroupName) ||
      auxNodes.some((n) => n.nodeId !== nodeId && n.groupName === nextGroupName))
  ) {
    return {
      ok: false,
      errorMessage: `گروه «${nextGroupName}» قبلاً وجود دارد؛ نام دیگری انتخاب کن.`,
    };
  }

  const updatedNode: AuxNodeConfig = {
    ...existing,
    name: trimmedName,
    mac: macValidation.formatted,
    pinCapacity: input.pinCapacity,
    chipType: resolveAuxChipType(input.chipType),
    groupName: nextGroupName,
  };

  const nextAuxNodes = auxNodes.map((n) => (n.nodeId === nodeId ? updatedNode : n));

  const nextGroupsOrder = groupsOrder.map((g) => (g === existing.groupName ? nextGroupName : g));

  if (!nextGroupsOrder.includes(nextGroupName)) {
    nextGroupsOrder.push(nextGroupName);
  }

  const nextGroupConfigs = { ...groupConfigs };

  if (existing.groupName !== nextGroupName && nextGroupConfigs[existing.groupName]) {
    nextGroupConfigs[nextGroupName] = nextGroupConfigs[existing.groupName]!;
    delete nextGroupConfigs[existing.groupName];
  }

  // Rename group on matching segments
  let nextSegments = segments.map((s) =>
    s.group === existing.groupName || (s.isVirtual && s.nodeId === nodeId)
      ? { ...s, group: nextGroupName }
      : s,
  );

  // Sync virtual placeholder slots with updated pinCapacity
  const currentGroupSlots = nextSegments.filter(
    (s) => s.group === nextGroupName && (s.isVirtual || s.nodeId === nodeId),
  );

  const deficit = input.pinCapacity - currentGroupSlots.length;

  if (deficit > 0) {
    const added: Segment[] = [];

    for (let i = 0; i < deficit; i++) {
      added.push(createVirtualPlaceholder(nodeId, nextGroupName, createId));
    }

    nextSegments = [...nextSegments, ...added];
  } else if (deficit < 0) {
    let toTrim = -deficit;
    const trimmedReversed: Segment[] = [];

    for (let i = nextSegments.length - 1; i >= 0; i--) {
      const seg = nextSegments[i];
      if (!seg) continue;

      if (toTrim > 0 && seg.type === "placeholder" && seg.isVirtual && seg.nodeId === nodeId) {
        toTrim -= 1;
        continue;
      }

      trimmedReversed.push(seg);
    }

    trimmedReversed.reverse();
    nextSegments = trimmedReversed;
  }

  return {
    ok: true,
    node: updatedNode,
    nextAuxNodes,
    nextGroupsOrder,
    nextGroupConfigs,
    nextSegments,
  };
}
