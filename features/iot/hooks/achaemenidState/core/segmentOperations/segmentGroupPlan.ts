/**
 * @file features/iot/hooks/achaemenidState/core/segmentOperations/segmentGroupPlan.ts
 * @description Group config/order registration and group removal plans.
 */

import type {
  GroupsSlice,
  Segment,
} from "@/features/iot/hooks/store/types";
import {
  resolveSegmentGroup,
} from "@/features/iot/services/cloudflare/mappers";

export function planGroupConfigRegistration(
  prev: GroupsSlice["groupConfigs"],
  finalGroup: string,
  groupIcon?: string,
): GroupsSlice["groupConfigs"] {
  const current = prev[finalGroup] || { maxCols: 3 };

  if (groupIcon && !("icon" in current && current.icon)) {
    return { ...prev, [finalGroup]: { ...current, icon: groupIcon } };
  }

  if (!prev[finalGroup]) {
    return { ...prev, [finalGroup]: current };
  }

  return prev;
}

export function planGroupOrderRegistration(prev: readonly string[], finalGroup: string): string[] {
  return prev.includes(finalGroup) ? [...prev] : [...prev, finalGroup];
}

export interface RemoveGroupPlan {
  nextGroupsOrder: string[];
  nextSegments: Segment[];
}

export function planRemoveGroup(params: {
  groupsOrder: readonly string[];
  segments: readonly Segment[];
  groupId: string;
}): RemoveGroupPlan {
  const nextSegments: Segment[] = [];

  for (let i = 0; i < params.segments.length; i++) {
    const s = params.segments[i];

    if (!s || resolveSegmentGroup(s.group) === params.groupId) continue;

    if (Array.isArray(s.extraGroups) && s.extraGroups.includes(params.groupId)) {
      nextSegments.push({
        ...s,
        extraGroups: s.extraGroups.filter((g) => g !== params.groupId),
      });
    } else {
      nextSegments.push(s);
    }
  }

  return {
    nextGroupsOrder: params.groupsOrder.filter((g) => g !== params.groupId),
    nextSegments,
  };
}
