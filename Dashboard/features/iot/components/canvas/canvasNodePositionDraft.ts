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
  const entries: CanvasNodePositionDraftEntry[] = [
    {
      id: nodeId,
      startX: nodeRect.x,
      startY: nodeRect.y,
      x: nodeRect.x,
      y: nodeRect.y,
    },
  ];

  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    entries.push({
      id: child.id,
      startX: child.rect.x,
      startY: child.rect.y,
      x: child.rect.x,
      y: child.rect.y,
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
  const primary = draft.entries[0];

  if (!primary) return false;

  const nextX = snapCanvasCoordinate(primary.startX + deltaX, snapToGrid);
  const nextY = snapCanvasCoordinate(primary.startY + deltaY, snapToGrid);
  const appliedDx = nextX - primary.startX;
  const appliedDy = nextY - primary.startY;
  let changed = false;

  for (let i = 0; i < draft.entries.length; i++) {
    const entry = draft.entries[i];

    const entryX =
      i === 0 ? nextX : snapCanvasCoordinate(entry.startX + appliedDx, snapToGrid);

    const entryY =
      i === 0 ? nextY : snapCanvasCoordinate(entry.startY + appliedDy, snapToGrid);

    if (entry.x === entryX && entry.y === entryY) continue;

    entry.x = entryX;
    entry.y = entryY;
    changed = true;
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

  let nextNodes = nodes;

  for (let i = 0; i < draft.entries.length; i++) {
    const entry = draft.entries[i];
    const current = nextNodes[entry.id];

    if (!current || (current.x === entry.x && current.y === entry.y)) continue;

    if (nextNodes === nodes) nextNodes = { ...nodes };

    nextNodes[entry.id] = {
      ...current,
      x: entry.x,
      y: entry.y,
    };
  }

  return nextNodes;
}
