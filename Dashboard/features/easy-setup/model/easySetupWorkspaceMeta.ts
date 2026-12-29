import {
  isAnalogOutputSegment,
  isLightingOutputSegment,
  isReadOnlyInputSegment,
  type Segment,
} from "@/features/iot";
import { STORAGE_KEYS } from "@/lib/contracts/storageContracts";
import type {
  EasySetupCustomGroup,
  EasySetupFrame,
  EasySetupFrameColor,
  EasySetupFrameLineStyle,
  EasySetupNode,
  EasySetupRect,
} from "./easySetupTypes";

export interface EasySetupFrameColorMeta {
  id: EasySetupFrameColor;
  label: string;
  border: string;
  background: string;
  badge: string;
  swatch: string;
}

export const EASY_SETUP_FRAME_COLORS: readonly EasySetupFrameColorMeta[] = [
  {
    id: "yellow",
    label: "زرد",
    border: "border-amber-400/90",
    background: "bg-amber-400/10",
    badge: "border-amber-400/80 bg-amber-400/20 text-amber-800 dark:text-amber-200",
    swatch: "bg-amber-400",
  },
  {
    id: "accent",
    label: "آبی",
    border: "border-accent3/85",
    background: "bg-accent3/8",
    badge: "border-accent3/70 bg-accent3/15 text-accent3",
    swatch: "bg-accent3",
  },
  {
    id: "green",
    label: "سبز",
    border: "border-success/85",
    background: "bg-success/8",
    badge: "border-success/70 bg-success/15 text-success",
    swatch: "bg-success",
  },
  {
    id: "red",
    label: "قرمز",
    border: "border-destructive/80",
    background: "bg-destructive/8",
    badge: "border-destructive/70 bg-destructive/15 text-destructive",
    swatch: "bg-destructive",
  },
  {
    id: "purple",
    label: "بنفش",
    border: "border-violet-400/85",
    background: "bg-violet-500/8",
    badge: "border-violet-400/70 bg-violet-500/15 text-violet-700 dark:text-violet-200",
    swatch: "bg-violet-500",
  },
  {
    id: "neutral",
    label: "خاکستری",
    border: "border-border-color",
    background: "bg-card-bg/35",
    badge: "border-border-color bg-card-bg-solid text-text-secondary",
    swatch: "bg-text-muted",
  },
] as const;

export const EASY_SETUP_LINE_STYLES: ReadonlyArray<{
  id: EasySetupFrameLineStyle;
  label: string;
  className: string;
}> = [
  { id: "dashed", label: "خط‌چین", className: "border-dashed" },
  { id: "dotted", label: "نقطه‌چین", className: "border-dotted" },
  { id: "solid", label: "پیوسته", className: "border-solid" },
] as const;

const VALID_COLORS = new Set<string>(EASY_SETUP_FRAME_COLORS.map((c) => c.id));
const VALID_LINE_STYLES = new Set<string>(EASY_SETUP_LINE_STYLES.map((s) => s.id));

export const FRAME_HEADER_PAD_TOP = 42;
export const FRAME_PAD_X = 24;
export const FRAME_PAD_BOTTOM = 24;
export const MIN_FRAME_WIDTH = 220;
export const MIN_FRAME_HEIGHT = 140;

export function getFrameColorMeta(color: EasySetupFrameColor): EasySetupFrameColorMeta {
  return EASY_SETUP_FRAME_COLORS.find((item) => item.id === color) ?? EASY_SETUP_FRAME_COLORS[0]!;
}

export function getFrameLineStyleClass(lineStyle: EasySetupFrameLineStyle): string {
  return EASY_SETUP_LINE_STYLES.find((item) => item.id === lineStyle)?.className ?? "border-dashed";
}

export function normalizeRect(x1: number, y1: number, x2: number, y2: number): EasySetupRect {
  return {
    x: Math.min(x1, x2),
    y: Math.min(y1, y2),
    width: Math.abs(x2 - x1),
    height: Math.abs(y2 - y1),
  };
}

export function rectsIntersect(a: EasySetupRect, b: EasySetupRect): boolean {
  return (
    a.x <= b.x + b.width && a.x + a.width >= b.x && a.y <= b.y + b.height && a.y + a.height >= b.y
  );
}

export function getNodesInMarqueeRect(
  nodes: readonly EasySetupNode[],
  rect: EasySetupRect,
): string[] {
  const selected: string[] = [];
  for (const node of nodes) {
    if (rectsIntersect(rect, { x: node.x, y: node.y, width: node.width, height: node.height })) {
      selected.push(node.id);
    }
  }
  return selected;
}

export function computeFrameBoundsForNodes(
  nodes: readonly EasySetupNode[],
  fallbackCenter: { x: number; y: number } = { x: 240, y: 120 },
): EasySetupRect {
  if (nodes.length === 0) {
    return {
      x: Math.round(fallbackCenter.x),
      y: Math.round(fallbackCenter.y),
      width: 340,
      height: 220,
    };
  }

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const node of nodes) {
    if (node.x < minX) minX = node.x;
    if (node.y < minY) minY = node.y;
    if (node.x + node.width > maxX) maxX = node.x + node.width;
    if (node.y + node.height > maxY) maxY = node.y + node.height;
  }

  return {
    x: Math.round(minX - FRAME_PAD_X),
    y: Math.round(minY - FRAME_HEADER_PAD_TOP),
    width: Math.max(MIN_FRAME_WIDTH, Math.round(maxX - minX + FRAME_PAD_X * 2)),
    height: Math.max(
      MIN_FRAME_HEIGHT,
      Math.round(maxY - minY + FRAME_HEADER_PAD_TOP + FRAME_PAD_BOTTOM),
    ),
  };
}

export function getNodeIdsInsideFrame(
  nodes: readonly EasySetupNode[],
  frame: EasySetupFrame,
): string[] {
  const inside: string[] = [];
  for (const node of nodes) {
    const cx = node.x + node.width / 2;
    const cy = node.y + node.height / 2;
    if (
      cx >= frame.x &&
      cx <= frame.x + frame.width &&
      cy >= frame.y &&
      cy <= frame.y + frame.height
    ) {
      inside.push(node.id);
    }
  }
  return inside;
}

export interface CustomGroupSummary {
  memberSegments: Segment[];
  memberCount: number;
  activeCount: number;
  allDigital: boolean;
  hasAnyLighting: boolean;
}

export function summarizeCustomGroup(
  group: EasySetupCustomGroup,
  segments: readonly Segment[],
  pinsState: ReadonlyMap<string, boolean>,
): CustomGroupSummary {
  const byId = new Map<string, Segment>();
  for (const seg of segments) {
    if (seg.type !== "placeholder" && !isReadOnlyInputSegment(seg)) {
      byId.set(seg.id, seg);
    }
  }

  const seen = new Set<string>();
  const memberSegments: Segment[] = [];
  let activeCount = 0;
  let allDigital = true;
  let hasAnyLighting = false;

  for (const id of group.memberSegmentIds) {
    if (seen.has(id)) continue;
    const seg = byId.get(id);
    if (!seg) continue;
    seen.add(id);
    memberSegments.push(seg);
    const on = pinsState.get(seg.pin) ?? Boolean(seg.state);
    if (on) activeCount += 1;
    if (isAnalogOutputSegment(seg)) allDigital = false;
    if (isLightingOutputSegment(seg)) hasAnyLighting = true;
  }

  if (memberSegments.length === 0) {
    allDigital = false;
  }

  return {
    memberSegments,
    memberCount: memberSegments.length,
    activeCount,
    allDigital,
    hasAnyLighting,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseEasySetupFrames(raw: string | null | undefined): EasySetupFrame[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const result: EasySetupFrame[] = [];
    for (const item of parsed) {
      if (!isRecord(item)) continue;
      if (
        typeof item["id"] !== "string" ||
        !item["id"].trim() ||
        typeof item["title"] !== "string" ||
        !Number.isFinite(item["x"]) ||
        !Number.isFinite(item["y"]) ||
        !Number.isFinite(item["width"]) ||
        !Number.isFinite(item["height"])
      ) {
        continue;
      }
      const color: EasySetupFrameColor =
        typeof item["color"] === "string" && VALID_COLORS.has(item["color"])
          ? (item["color"] as EasySetupFrameColor)
          : "yellow";
      const lineStyle: EasySetupFrameLineStyle =
        typeof item["lineStyle"] === "string" && VALID_LINE_STYLES.has(item["lineStyle"])
          ? (item["lineStyle"] as EasySetupFrameLineStyle)
          : "dashed";
      result.push({
        id: item["id"],
        title: item["title"].trim() || "کادر",
        color,
        lineStyle,
        x: Math.round(Number(item["x"])),
        y: Math.round(Number(item["y"])),
        width: Math.max(MIN_FRAME_WIDTH, Math.round(Number(item["width"]))),
        height: Math.max(MIN_FRAME_HEIGHT, Math.round(Number(item["height"]))),
        ...(typeof item["note"] === "string" && item["note"].trim()
          ? { note: item["note"].trim() }
          : {}),
      });
    }
    return result;
  } catch {
    return [];
  }
}

export function readEasySetupFrames(scope: string): EasySetupFrame[] {
  if (typeof window === "undefined") return [];
  try {
    return parseEasySetupFrames(
      window.localStorage.getItem(`${STORAGE_KEYS.EASY_SETUP_FRAMES}:${scope}`),
    );
  } catch {
    return [];
  }
}

export function writeEasySetupFrames(scope: string, frames: readonly EasySetupFrame[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      `${STORAGE_KEYS.EASY_SETUP_FRAMES}:${scope}`,
      JSON.stringify(frames),
    );
  } catch {
    // Ignore storage quota errors cleanly.
  }
}

export function parseEasySetupCustomGroups(raw: string | null | undefined): EasySetupCustomGroup[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const result: EasySetupCustomGroup[] = [];
    for (const item of parsed) {
      if (!isRecord(item)) continue;
      if (
        typeof item["id"] !== "string" ||
        !item["id"].trim() ||
        typeof item["title"] !== "string" ||
        !Array.isArray(item["memberSegmentIds"])
      ) {
        continue;
      }
      const memberIds: string[] = [];
      const seen = new Set<string>();
      for (const id of item["memberSegmentIds"]) {
        if (typeof id === "string" && id.trim() && !seen.has(id)) {
          seen.add(id);
          memberIds.push(id);
        }
      }
      const color: EasySetupFrameColor =
        typeof item["color"] === "string" && VALID_COLORS.has(item["color"])
          ? (item["color"] as EasySetupFrameColor)
          : "yellow";
      result.push({
        id: item["id"],
        title: item["title"].trim() || "گره گروهی",
        color,
        memberSegmentIds: memberIds,
        ...(typeof item["description"] === "string" && item["description"].trim()
          ? { description: item["description"].trim() }
          : {}),
      });
    }
    return result;
  } catch {
    return [];
  }
}

export function readEasySetupCustomGroups(scope: string): EasySetupCustomGroup[] {
  if (typeof window === "undefined") return [];
  try {
    return parseEasySetupCustomGroups(
      window.localStorage.getItem(`${STORAGE_KEYS.EASY_SETUP_CUSTOM_GROUPS}:${scope}`),
    );
  } catch {
    return [];
  }
}

export function writeEasySetupCustomGroups(
  scope: string,
  groups: readonly EasySetupCustomGroup[],
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      `${STORAGE_KEYS.EASY_SETUP_CUSTOM_GROUPS}:${scope}`,
      JSON.stringify(groups),
    );
  } catch {
    // Ignore storage quota errors cleanly.
  }
}
