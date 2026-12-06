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
 * A narrow external store for transient wire endpoints. It lets the SVG/particle
 * layer follow moving nodes without rerendering the complete Canvas workspace.
 */
export function createCanvasTransientNodeGeometryStore(): CanvasTransientNodeGeometryStore {
  const listeners = new Set<() => void>();
  const rects = new Map<string, CanvasNodeRect>();
  let version = 0;

  const notify = () => {
    version++;

    for (const listener of listeners) {
      listener();
    }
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
      const hadRects = rects.size > 0;

      rects.clear();

      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        const current = nodes[entry.id];

        if (!current) continue;

        rects.set(entry.id, {
          ...current,
          x: entry.x,
          y: entry.y,
        });
      }

      if (rects.size > 0 || hadRects) notify();
    },

    publishRect(nodeId, rect, nodes) {
      const hadRects = rects.size > 0;
      const current = nodes[nodeId];

      rects.clear();

      if (current) {
        rects.set(nodeId, {
          ...current,
          x: rect.x,
          y: rect.y,
          width: rect.width,
          height: rect.height,
        });
      }

      if (rects.size > 0 || hadRects) notify();
    },

    clear() {
      if (rects.size === 0) return;

      rects.clear();
      notify();
    },
  };
}
