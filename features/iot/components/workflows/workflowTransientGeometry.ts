export interface ConnectingWireDraft {
  sourceId: string;
  pointerWorldX: number;
  pointerWorldY: number;
  magneticTargetId?: string | null;
}

export interface WorkflowTransientRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface WorkflowTransientPosition {
  id: string;
  x: number;
  y: number;
}

export interface WorkflowTransientGeometryStore {
  subscribeNodes: (listener: () => void) => () => void;
  getNodesVersion: () => number;
  getServerVersion: () => number;
  getRects: () => ReadonlyMap<string, WorkflowTransientRect>;
  publishPositions: (
    entries: readonly WorkflowTransientPosition[],
    nodesById: ReadonlyMap<string, WorkflowTransientRect>,
  ) => void;
  publishRect: (nodeId: string, rect: WorkflowTransientRect) => void;
  clearNodes: () => void;
  subscribeDraft: (listener: () => void) => () => void;
  getDraftVersion: () => number;
  getDraft: () => ConnectingWireDraft | null;
  publishDraft: (draft: ConnectingWireDraft | null) => void;
}

/**
 * Narrow external store isolating 60-240Hz workflow drag/resize coordinates and draft
 * connection wire pointer motion from React component tree re-renders.
 */
export function createWorkflowTransientGeometryStore(): WorkflowTransientGeometryStore {
  const nodeListeners = new Set<() => void>();
  const draftListeners = new Set<() => void>();
  const rects = new Map<string, WorkflowTransientRect>();
  let nodesVersion = 0;
  let draftVersion = 0;
  let draft: ConnectingWireDraft | null = null;

  const notifyNodes = () => {
    nodesVersion++;

    for (const listener of nodeListeners) {
      listener();
    }
  };

  const notifyDraft = () => {
    draftVersion++;

    for (const listener of draftListeners) {
      listener();
    }
  };

  return {
    subscribeNodes(listener) {
      nodeListeners.add(listener);

      return () => {
        nodeListeners.delete(listener);
      };
    },

    getNodesVersion: () => nodesVersion,
    getServerVersion: () => 0,
    getRects: () => rects,

    publishPositions(entries, nodesById) {
      const hadRects = rects.size > 0;
      rects.clear();

      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        if (!entry) continue;
        const base = nodesById.get(entry.id);

        if (!base) continue;

        rects.set(entry.id, {
          x: entry.x,
          y: entry.y,
          width: base.width,
          height: base.height,
        });
      }

      if (rects.size > 0 || hadRects) notifyNodes();
    },

    publishRect(nodeId, rect) {
      rects.clear();
      rects.set(nodeId, rect);
      notifyNodes();
    },

    clearNodes() {
      if (rects.size === 0) return;

      rects.clear();
      notifyNodes();
    },

    subscribeDraft(listener) {
      draftListeners.add(listener);

      return () => {
        draftListeners.delete(listener);
      };
    },

    getDraftVersion: () => draftVersion,
    getDraft: () => draft,

    publishDraft(nextDraft) {
      if (
        draft === nextDraft ||
        (draft &&
          nextDraft &&
          draft.sourceId === nextDraft.sourceId &&
          draft.pointerWorldX === nextDraft.pointerWorldX &&
          draft.pointerWorldY === nextDraft.pointerWorldY &&
          draft.magneticTargetId === nextDraft.magneticTargetId)
      ) {
        return;
      }

      draft = nextDraft;
      notifyDraft();
    },
  };
}
