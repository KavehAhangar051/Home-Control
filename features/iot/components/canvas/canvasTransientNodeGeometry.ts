import type { CanvasNodeRect } from "./canvasTypes";

export interface CanvasTransientNodePosition {
  id: string;
  x: number;
  y: number;
}

export interface CanvasTransientNodeGeometryStore {
  subscribe: (listener: () => void) => () => void;
  subscribeNode: (nodeId: string, listener: () => void) => () => void;
  getVersion: () => number;
  getServerVersion: () => number;
  getNodeVersion: (nodeId: string) => number;
  getRect: (nodeId: string) => CanvasNodeRect | undefined;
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
 * Per-node subscriptions keep unrelated SVG edges out of the drag render path.
 */
export function createCanvasTransientNodeGeometryStore(): CanvasTransientNodeGeometryStore {
  const listeners = new Set<() => void>();
  const nodeListeners = new Map<string, Set<() => void>>();
  const nodeVersions = new Map<string, number>();
  const rects = new Map<string, CanvasNodeRect>();
  const activeIds = new Set<string>();
  let version = 0;

  const notifyNode = (nodeId: string) => {
    const subscribers = nodeListeners.get(nodeId);

    if (!subscribers) return;

    nodeVersions.set(nodeId, (nodeVersions.get(nodeId) ?? 0) + 1);

    for (const listener of subscribers) listener();
  };

  const notify = () => {
    version++;

    for (const listener of listeners) listener();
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
      notifyNode(nodeId);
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

    subscribeNode(nodeId, listener) {
      let subscribers = nodeListeners.get(nodeId);

      if (!subscribers) {
        subscribers = new Set<() => void>();
        nodeListeners.set(nodeId, subscribers);
      }

      subscribers.add(listener);

      return () => {
        subscribers.delete(listener);

        if (subscribers.size === 0) {
          nodeListeners.delete(nodeId);

          nodeVersions.delete(nodeId);
        }
      };
    },

    getVersion: () => version,
    getServerVersion: () => 0,
    getNodeVersion: (nodeId) => nodeVersions.get(nodeId) ?? 0,
    getRect: (nodeId) => rects.get(nodeId),
    getRects: () => rects,

    publishPositions(entries, nodes) {
      const prevSize = rects.size;
      activeIds.clear();
      let changed = false;

      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        if (!entry) continue;
        const id = entry.id;
        const current = nodes[id];

        if (!current) continue;

        activeIds.add(id);

        if (syncRect(id, current, entry.x, entry.y)) {
          notifyNode(id);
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

        if (changed) notifyNode(nodeId);
      }

      if (activeIds.size !== rects.size || rects.size !== prevSize) {
        if (removeInactiveRects()) changed = true;
      }

      if (changed) notify();
    },

    clear() {
      if (rects.size === 0) return;

      const clearedNodeIds = Array.from(rects.keys());
      rects.clear();
      activeIds.clear();

      for (const nodeId of clearedNodeIds) notifyNode(nodeId);

      notify();
    },
  };
}
