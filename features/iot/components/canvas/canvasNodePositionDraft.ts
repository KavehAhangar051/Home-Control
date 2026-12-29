import { snapCanvasCoordinate } from "./canvasGeometry";
import type { CanvasNodeRect } from "./canvasTypes";

export interface CanvasNodePositionSource {
  id: string;
  rect: CanvasNodeRect;
}

export interface CanvasNodePositionDraftEntry {
  readonly id: string;
  readonly startX: number;
  readonly startY: number;
  x: number;
  y: number;
}

export interface CanvasNodePositionDraft {
  readonly entries: CanvasNodePositionDraftEntry[];
  changed: boolean;
}

/** Allocate a gesture-scoped draft once; frame updates mutate fixed-shape records. */
export function createCanvasNodePositionDraft(
  nodeId: string,
  nodeRect: CanvasNodeRect,
  children: readonly CanvasNodePositionSource[],
): CanvasNodePositionDraft {
  const childCount = children.length;

  const entries: CanvasNodePositionDraftEntry[] = [
    {
      id: nodeId,
      startX: nodeRect.x,
      startY: nodeRect.y,
      x: nodeRect.x,
      y: nodeRect.y,
    },
  ];

  for (let i = 0; i < childCount; i++) {
    const child = children[i];
    if (!child) continue;
    const rect = child.rect;
    entries.push({
      id: child.id,
      startX: rect.x,
      startY: rect.y,
      x: rect.x,
      y: rect.y,
    });
  }

  return { entries, changed: false };
}

/**
 * Apply one coalesced pointer delta. Cascade children receive the same snapped
 * parent displacement, matching the previous group-drag geometry exactly.
 */
export function updateCanvasNodePositionDraft(
  draft: CanvasNodePositionDraft,
  deltaX: number,
  deltaY: number,
  snapToGrid: boolean,
): boolean {
  const entries = draft.entries;
  const count = entries.length;

  if (count === 0) return false;

  const primary = entries[0];
  if (!primary) return false;
  const nextX = snapCanvasCoordinate(primary.startX + deltaX, snapToGrid);
  const nextY = snapCanvasCoordinate(primary.startY + deltaY, snapToGrid);
  const appliedDx = nextX - primary.startX;
  const appliedDy = nextY - primary.startY;
  let changed = false;

  if (primary.x !== nextX || primary.y !== nextY) {
    primary.x = nextX;
    primary.y = nextY;
    changed = true;
  }

  if (snapToGrid) {
    for (let i = 1; i < count; i++) {
      const entry = entries[i];
      if (!entry) continue;
      const entryX = Math.round((entry.startX + appliedDx) * 0.0625) * 16;
      const entryY = Math.round((entry.startY + appliedDy) * 0.0625) * 16;

      if (entry.x === entryX && entry.y === entryY) continue;

      entry.x = entryX;
      entry.y = entryY;
      changed = true;
    }
  } else {
    for (let i = 1; i < count; i++) {
      const entry = entries[i];
      if (!entry) continue;
      const entryX = Math.round(entry.startX + appliedDx);
      const entryY = Math.round(entry.startY + appliedDy);

      if (entry.x === entryX && entry.y === entryY) continue;

      entry.x = entryX;
      entry.y = entryY;
      changed = true;
    }
  }

  if (changed) draft.changed = true;

  return changed;
}

/**
 * Merge final positions into the latest immutable node map once. This preserves
 * concurrent z-index or node metadata changes made while the gesture was active.
 */
export function commitCanvasNodePositionDraft(
  nodes: Record<string, CanvasNodeRect>,
  draft: CanvasNodePositionDraft,
): Record<string, CanvasNodeRect> {
  if (!draft.changed) return nodes;

  const entries = draft.entries;
  let nextNodes = nodes;

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (!entry) continue;
    const id = entry.id;
    const current = nextNodes[id];

    if (!current || (current.x === entry.x && current.y === entry.y)) continue;

    if (nextNodes === nodes) nextNodes = { ...nodes };

    nextNodes[id] = {
      x: entry.x,
      y: entry.y,
      width: current.width,
      height: current.height,
      zIndex: current.zIndex,
    };
  }

  return nextNodes;
}
