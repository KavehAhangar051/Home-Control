/**
 * @file features/iot/utils/auxNode/auxNodeCreatePlan.ts
 * @description Pure domain planner for creating a new auxiliary ESP node with
 * its group registration and virtual placeholder slots.
 */

import type { GroupsSlice, Segment } from "@/features/iot/hooks/store/types";
import type { AuxChipType, AuxNodeConfig } from "@/features/iot/services/config/types";
import {
  AUX_NODE_NAME_MAX_BYTES,
  MAX_AUX_NODES,
  MAX_AUX_PIN_CAPACITY,
  resolveAuxChipType,
} from "./auxNodeMeta";
import { allocateNextAuxNodeId, createVirtualPlaceholder } from "./auxNodePins";
import { parseAndValidateMac, truncateUtf8String } from "./auxNodeValidation";

export interface CreateAuxNodeInput {
  name: string;
  mac: string;
  pinCapacity: number;
  chipType: AuxChipType;
  groupName?: string;
}

export type CreateAuxNodePlan =
  | { ok: false; errorMessage: string }
  | {
      ok: true;
      node: AuxNodeConfig;
      nextAuxNodes: AuxNodeConfig[];
      nextGroupsOrder: string[];
      nextGroupConfigs: GroupsSlice["groupConfigs"];
      nextSegments: Segment[];
      placeholdersCreated: number;
    };

/**
 * Pure domain planner for creating an Auxiliary ESP node:
 * validates MAC, uniqueness, nodeId capacity (1..16), pinCapacity (1..32),
 * registers the group in `groupsOrder`, and spawns `pinCapacity` virtual placeholders.
 */
export function planCreateAuxNode(params: {
  input: CreateAuxNodeInput;
  auxNodes: readonly AuxNodeConfig[];
  groupsOrder: readonly string[];
  groupConfigs: GroupsSlice["groupConfigs"];
  segments: readonly Segment[];
  createId: () => string;
}): CreateAuxNodePlan {
  const { input, auxNodes, groupsOrder, groupConfigs, segments, createId } = params;
  const trimmedName = truncateUtf8String(input.name, AUX_NODE_NAME_MAX_BYTES).trim();

  if (!trimmedName) {
    return { ok: false, errorMessage: "نام برد کمکی نمی‌تواند خالی باشد." };
  }

  const macValidation = parseAndValidateMac(input.mac);

  if (!macValidation.ok) {
    return { ok: false, errorMessage: macValidation.error };
  }

  if (auxNodes.some((n) => n.mac.toUpperCase() === macValidation.formatted)) {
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

  const nodeId = allocateNextAuxNodeId(auxNodes);

  if (nodeId === null) {
    return {
      ok: false,
      errorMessage: `حداکثر ${MAX_AUX_NODES} برد کمکی پشتیبانی می‌شود.`,
    };
  }

  const desiredGroup = (input.groupName?.trim() || trimmedName).trim();

  const groupCollision =
    groupsOrder.includes(desiredGroup) || auxNodes.some((n) => n.groupName === desiredGroup);

  if (groupCollision) {
    return {
      ok: false,
      errorMessage: `گروه «${desiredGroup}» قبلاً وجود دارد؛ نام دیگری انتخاب کن.`,
    };
  }

  const chipType = resolveAuxChipType(input.chipType);

  const node: AuxNodeConfig = {
    nodeId,
    name: trimmedName,
    mac: macValidation.formatted,
    pinCapacity: input.pinCapacity,
    chipType,
    groupName: desiredGroup,
    online: false,
  };

  const placeholders: Segment[] = [];

  for (let i = 0; i < input.pinCapacity; i++) {
    placeholders.push(createVirtualPlaceholder(nodeId, desiredGroup, createId, i + 1));
  }

  const nextGroupsOrder = groupsOrder.includes(desiredGroup)
    ? [...groupsOrder]
    : [...groupsOrder, desiredGroup];

  const existingGroupCfg = groupConfigs[desiredGroup];

  const nextGroupConfigs: GroupsSlice["groupConfigs"] = {
    ...groupConfigs,
    [desiredGroup]: {
      maxCols: existingGroupCfg?.maxCols ?? Math.min(3, Math.max(1, input.pinCapacity)),
      icon: existingGroupCfg?.icon ?? "Cpu",
    },
  };

  return {
    ok: true,
    node,
    nextAuxNodes: [...auxNodes, node],
    nextGroupsOrder,
    nextGroupConfigs,
    nextSegments: [...segments, ...placeholders],
    placeholdersCreated: placeholders.length,
  };
}
