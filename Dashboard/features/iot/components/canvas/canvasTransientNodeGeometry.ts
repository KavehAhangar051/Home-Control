import type { CanvasNodeRect } from "./canvasTypes";

export interface CanvasTransientNodePosition {
  id: string;
  x: number;
  y: number;
}

export interface CanvasTransientNodeGeometryStore {
  subscribe: (listener: () => void) => () => void;
  getVersion: () => number;
  getServerVersion: () => number;
  getRects: () => ReadonlyMap<string, CanvasNodeRect>;
  publishPositions: (
    entries: readonly CanvasTransientNodePosition[],
    nodes: Record<string, CanvasNodeRect>,
  ) => void;
  publishRect: (
    nodeId: string,
    rect: CanvasNodeRect,
    nodes: Record<string, CanvasNodeRect>,
  ) => void;
  clear: () => void;
}

/**
 * A narrow external store for transient wire endpoints. Rectangles are reused
 * for the lifetime of a gesture so pointer frames avoid per-node object churn.
 */
export function createCanvasTransientNodeGeometryStore(): CanvasTransientNodeGeometryStore {
  const listeners = new Set<() => void>();
  const rects = new Map<string, CanvasNodeRect>();
  const activeIds = new Set<string>();
  let version = 0;

  const notify = () => {
    version++;

    for (const listener of listeners) {
      listener();
    }
  };

  const syncRect = (nodeId: string, current: CanvasNodeRect, x: number, y: number): boolean => {
    const existing = rects.get(nodeId);

    if (!existing) {
      rects.set(nodeId, {
        ...current,
        x,
        y,
      });

      return true;
    }

    const changed =
      existing.x !== x ||
      existing.y !== y ||
      existing.width !== current.width ||
      existing.height !== current.height ||
      existing.zIndex !== current.zIndex;

    existing.x = x;
    existing.y = y;
    existing.width = current.width;
    existing.height = current.height;
    existing.zIndex = current.zIndex;

    return changed;
  };

  const removeInactiveRects = (): boolean => {
    let removed = false;

    for (const nodeId of rects.keys()) {
      if (activeIds.has(nodeId)) continue;

      rects.delete(nodeId);
      removed = true;
    }

    return removed;
  };

  return {
    subscribe(listener) {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },

    getVersion: () => version,
    getServerVersion: () => 0,
    getRects: () => rects,

    publishPositions(entries, nodes) {
      const prevSize = rects.size;
      activeIds.clear();
      let changed = false;

      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        const id = entry.id;
        const current = nodes[id];

        if (!current) continue;

        activeIds.add(id);

        if (syncRect(id, current, entry.x, entry.y)) {
          changed = true;
        }
      }

      if (activeIds.size !== rects.size || rects.size !== prevSize) {
        if (removeInactiveRects()) changed = true;
      }

      if (changed) notify();
    },

    publishRect(nodeId, rect, nodes) {
      const prevSize = rects.size;
      activeIds.clear();
      const current = nodes[nodeId];
      let changed = false;

      if (current) {
        activeIds.add(nodeId);
        changed = syncRect(nodeId, current, rect.x, rect.y);
        const transient = rects.get(nodeId);

        if (transient) {
          if (transient.width !== rect.width || transient.height !== rect.height) {
            changed = true;
          }

          transient.width = rect.width;
          transient.height = rect.height;
        }
      }

      if (activeIds.size !== rects.size || rects.size !== prevSize) {
        if (removeInactiveRects()) changed = true;
      }

      if (changed) notify();
    },

    clear() {
      if (rects.size === 0) return;

      rects.clear();
      activeIds.clear();
      notify();
    },
  };
}
