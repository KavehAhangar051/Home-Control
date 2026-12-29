import { emptyDocument, sanitize } from "@danfessler/trellis";
import {
  createDocument,
  layout as L,
  type LayoutDocument,
  type LayoutSpec,
  type MenuEntry,
  type MenuItem,
} from "@danfessler/trellis-react";
import type { Segment } from "@/features/iot/hooks/store/types";
import { getSegmentGroups } from "@/features/iot/utils/hwModuleUtils";
import { TRELLIS_LAYOUT_VERSION } from "./trellisStorageKeys";

export {
  getTrellisPresetStorageKey,
  getTrellisStorageKey,
  isTrellisLayoutPreset,
  TRELLIS_LAYOUT_VERSION,
  type TrellisLayoutPreset,
} from "./trellisStorageKeys";

export function groupViewId(groupName: string): string {
  return `group:${groupName}`;
}

export function segmentViewId(segmentId: string): string {
  return `segment:${segmentId}`;
}

/**
 * Repairs any persisted or user-saved Trellis LayoutDocument against removed/unknown view types.
 */
export function sanitizeTrellisDocument(doc: LayoutDocument): LayoutDocument {
  return sanitize(doc, (type) => type === "group" || type === "segment");
}

function buildBalancedFractal(nodes: LayoutSpec[], primaryAxis: "x" | "y" = "x"): LayoutSpec {
  const first = nodes[0];
  if (!first) {
    throw new Error("buildBalancedFractal requires at least one node");
  }

  if (nodes.length === 1) {
    return first;
  }

  const second = nodes[1];
  if (nodes.length === 2 && second) {
    return primaryAxis === "x"
      ? L.row([first, second], [1, 1])
      : L.column([first, second], [1, 1]);
  }

  const third = nodes[2];
  if (nodes.length === 3 && second && third) {
    const sub =
      primaryAxis === "x"
        ? L.column([second, third], [1, 1])
        : L.row([second, third], [1, 1]);

    return primaryAxis === "x"
      ? L.row([first, sub], [1.1, 1])
      : L.column([first, sub], [1.1, 1]);
  }

  const midpoint = Math.ceil(nodes.length / 2);
  const firstHalf = buildBalancedFractal(nodes.slice(0, midpoint), primaryAxis === "x" ? "y" : "x");
  const secondHalf = buildBalancedFractal(nodes.slice(midpoint), primaryAxis === "x" ? "y" : "x");

  return primaryAxis === "x"
    ? L.row([firstHalf, secondHalf], [1, 1])
    : L.column([firstHalf, secondHalf], [1, 1]);
}

export function buildGroupDockDocument(groupsOrder: string[]): LayoutDocument {
  if (groupsOrder.length === 0) {
    return emptyDocument();
  }

  const groupViews: LayoutSpec[] = [];

  for (const groupName of groupsOrder) {
    groupViews.push(
      L.view("group", {
        id: groupViewId(groupName),
        params: { groupName },
        title: groupName,
      }),
    );
  }

  const rootTree = buildBalancedFractal(groupViews, "x");

  return createDocument(L.stage(rootTree), { version: TRELLIS_LAYOUT_VERSION });
}

/**
 * Builds a wall-mounted tablet preset: places the busiest primary room group on the right (62%)
 * and stacks secondary room groups vertically on the left (38%) for quick glanceable control.
 */
export function buildWallPanelDocument(groupsOrder: string[], segments: Segment[]): LayoutDocument {
  if (groupsOrder.length === 0) {
    return emptyDocument();
  }

  if (groupsOrder.length === 1) {
    return buildGroupDockDocument(groupsOrder);
  }

  const counts = new Map<string, number>();

  for (const seg of segments) {
    if (seg.type === "placeholder") continue;

    for (const key of getSegmentGroups(seg)) {
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }

  let primaryGroup = groupsOrder[0];
  if (!primaryGroup) {
    return emptyDocument();
  }
  let maxCount = counts.get(primaryGroup) ?? 0;

  for (let i = 1; i < groupsOrder.length; i++) {
    const candidate = groupsOrder[i];
    if (!candidate) continue;
    const candidateCount = counts.get(candidate) ?? 0;

    if (candidateCount > maxCount) {
      primaryGroup = candidate;
      maxCount = candidateCount;
    }
  }

  const primaryView = L.view("group", {
    id: groupViewId(primaryGroup),
    params: { groupName: primaryGroup },
    title: primaryGroup,
  });

  const secondaryViews: LayoutSpec[] = [];

  for (const groupName of groupsOrder) {
    if (groupName === primaryGroup) continue;

    secondaryViews.push(
      L.view("group", {
        id: groupViewId(groupName),
        params: { groupName },
        title: groupName,
      }),
    );
  }

  const firstSecondary = secondaryViews[0];
  const secondaryStack =
    secondaryViews.length === 1 && firstSecondary ? firstSecondary : L.column(secondaryViews);

  // Trellis workspace host is dir="ltr", so index 1 sits on the RTL visual start (right side).
  const rootTree = L.row([secondaryStack, primaryView], [0.38, 0.62]);

  return createDocument(L.stage(rootTree), { version: TRELLIS_LAYOUT_VERSION });
}

export function buildSegmentFractalDocument(
  groupsOrder: string[],
  segments: Segment[],
): LayoutDocument {
  if (segments.length === 0) {
    return emptyDocument();
  }

  const segmentsByGroup = new Map<string, Segment[]>();

  for (const groupName of groupsOrder) {
    segmentsByGroup.set(groupName, []);
  }

  for (const segment of segments) {
    for (const groupKey of getSegmentGroups(segment)) {
      const bucket = segmentsByGroup.get(groupKey);

      if (bucket) {
        bucket.push(segment);
      } else {
        segmentsByGroup.set(groupKey, [segment]);
      }
    }
  }

  const groupTrees: LayoutSpec[] = [];

  for (const [groupName, groupSegments] of segmentsByGroup.entries()) {
    if (groupSegments.length === 0) continue;

    const segmentSpecs: LayoutSpec[] = [];

    for (const seg of groupSegments) {
      const primaryGroup = seg.group || "Test";

      const viewId =
        primaryGroup === groupName
          ? segmentViewId(seg.id)
          : segmentViewId(`${groupName}::${seg.id}`);

      segmentSpecs.push(
        L.view("segment", {
          id: viewId,
          params: { segmentId: seg.id },
          title: seg.type === "placeholder" ? `جایگاه خالی (${groupName})` : seg.title,
        }),
      );
    }

    const groupTree = buildBalancedFractal(segmentSpecs, "x");

    if (groupTree.kind === "split") {
      groupTrees.push({
        ...groupTree,
        id: `split-group:${groupName}`,
      });
    } else {
      groupTrees.push(groupTree);
    }
  }

  if (groupTrees.length === 0) {
    return emptyDocument();
  }

  const rootTree = buildBalancedFractal(groupTrees, "y");

  return createDocument(L.stage(rootTree), { version: TRELLIS_LAYOUT_VERSION });
}

function getTranslatedBuiltinLabel(id: string | undefined, fallbackLabel: string): string {
  switch (id) {
    case "maximize":
      return "بزرگ‌نمایی / بازگردانی";
    case "float":
      return "شناور کردن پنل";
    case "dock":
      return "چسباندن پنل";
    case "move":
      return "انتقال برگه به";
    case "split-right":
      return "تقسیم جدید در کنار";
    case "split-below":
      return "تقسیم جدید در پایین";
    case "hide":
      return "پنهان کردن پنل";
    case "close":
      return "بستن برگه";
    case "close-others":
      return "بستن سایر برگه‌ها";
    default:
      break;
  }

  switch (fallbackLabel) {
    case "Restore size":
      return "بازگردانی اندازه";
    case "Maximize":
      return "بزرگ‌نمایی";
    case "Dock beside stage":
      return "چسباندن در فضای کار";
    default:
      return fallbackLabel;
  }
}

function translateMenuItem(item: MenuItem): MenuItem {
  const { items, ...rest } = item;
  return {
    ...rest,
    label: getTranslatedBuiltinLabel(item.id, item.label),
    ...(items !== undefined ? { items: items.map(translateMenuItem) } : {}),
  };
}

export function translateTrellisMenuEntries(entries: MenuEntry[]): MenuEntry[] {
  const result: MenuEntry[] = [];

  for (const entry of entries) {
    if (entry === "separator") {
      result.push(entry);
      continue;
    }

    result.push(translateMenuItem(entry));
  }

  return result;
}
