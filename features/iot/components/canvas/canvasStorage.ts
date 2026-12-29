import { cancelIdleStorageWrite, scheduleIdleStorageWrite } from "@/lib/asyncScheduler";
import { resolveKvStorage } from "@/lib/localDb/indexedKv";
import {
  clampCanvasZoom,
  getCanvasSettingsStorageKey,
  getCanvasStorageKey,
  getCanvasViewportStorageKey,
  snapNodeRectToGrid,
} from "./canvasGeometry";
import type { CanvasNodeRect, CanvasSubMode, CanvasViewport } from "./canvasTypes";

export type CanvasWorkspaceScope = "home" | "workflows";

export interface StoredCanvasSettings {
  subMode: CanvasSubMode;
  snapToGrid: boolean;
  isLocked: boolean;
  cascadeGroupDrag: boolean;
  compactView: boolean;
}

export type CanvasStorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const memorySettingsCache = new Map<CanvasWorkspaceScope, StoredCanvasSettings>();
const memoryNodesCache = new Map<CanvasSubMode, Record<string, CanvasNodeRect>>();
const memoryViewportCache = new Map<CanvasSubMode, CanvasViewport>();

function resolveCanvasStorage(storage?: CanvasStorageLike | null): CanvasStorageLike | null {
  if (storage !== undefined) return storage;

  return typeof window !== "undefined" ? resolveKvStorage() : null;
}

/**
 * Reads persisted canvas settings for a workspace scope (`home` or `workflows`),
 * falling back to safe defaults on SSR or malformed storage data.
 */
export function readStoredCanvasSettings(
  scope: CanvasWorkspaceScope,
  storage?: CanvasStorageLike | null,
): StoredCanvasSettings {
  const defaultSubMode: CanvasSubMode = scope === "workflows" ? "graph" : "groups";
  const cached = storage === undefined ? memorySettingsCache.get(scope) : undefined;

  if (cached) return { ...cached };
  const resolvedStorage = resolveCanvasStorage(storage);

  if (!resolvedStorage) {
    return {
      subMode: defaultSubMode,
      snapToGrid: true,
      isLocked: true,
      cascadeGroupDrag: true,
      compactView: false,
    };
  }

  try {
    const raw = resolvedStorage.getItem(getCanvasSettingsStorageKey(scope));

    if (raw) {
      // SAFETY: JSON.parse output is validated field-by-field below
      const parsed = JSON.parse(raw) as Partial<StoredCanvasSettings>;

      const subMode: CanvasSubMode =
        scope === "workflows"
          ? "graph"
          : parsed.subMode === "segments" || parsed.subMode === "groups"
            ? parsed.subMode
            : "groups";

      return {
        subMode,
        snapToGrid: parsed.snapToGrid ?? true,
        isLocked: parsed.isLocked ?? true,
        cascadeGroupDrag: parsed.cascadeGroupDrag ?? true,
        compactView: parsed.compactView === true,
      };
    }
  } catch {
    // Ignore storage read errors
  }

  return {
    subMode: defaultSubMode,
    snapToGrid: true,
    isLocked: true,
    cascadeGroupDrag: true,
    compactView: false,
  };
}

export function writeStoredCanvasSettings(
  scope: CanvasWorkspaceScope,
  settings: StoredCanvasSettings,
  storage?: CanvasStorageLike | null,
): void {
  const key = getCanvasSettingsStorageKey(scope);

  if (storage === undefined) {
    memorySettingsCache.set(scope, { ...settings });
    scheduleIdleStorageWrite(key, () => JSON.stringify(settings));

    return;
  }

  const resolvedStorage = resolveCanvasStorage(storage);

  if (!resolvedStorage) return;

  try {
    resolvedStorage.setItem(key, JSON.stringify(settings));
  } catch {
    // Ignore storage write failures
  }
}

export function readStoredCanvasNodes(
  subMode: CanvasSubMode,
  storage?: CanvasStorageLike | null,
): Record<string, CanvasNodeRect> | null {
  const cached = storage === undefined ? memoryNodesCache.get(subMode) : undefined;

  if (cached !== undefined) return cached;

  const resolvedStorage = resolveCanvasStorage(storage);

  if (!resolvedStorage) return null;

  try {
    const raw = resolvedStorage.getItem(getCanvasStorageKey(subMode));

    if (!raw) return null;

    // SAFETY: localStorage payload is serialized from Record<string, CanvasNodeRect>
    const parsed = JSON.parse(raw) as Record<string, CanvasNodeRect>;

    if (parsed && !Array.isArray(parsed)) {
      if (storage === undefined) memoryNodesCache.set(subMode, parsed);

      return parsed;
    }
  } catch {
    // Ignore storage read errors
  }

  return null;
}

export function replaceStoredCanvasNodes(
  subMode: CanvasSubMode,
  nextNodes: Record<string, CanvasNodeRect>,
  storage?: CanvasStorageLike | null,
): void {
  const snapshot = { ...nextNodes };

  if (storage === undefined) memoryNodesCache.set(subMode, snapshot);

  const key = getCanvasStorageKey(subMode);

  if (storage === undefined) {
    scheduleIdleStorageWrite(key, () => JSON.stringify(snapshot));

    return;
  }

  const resolvedStorage = resolveCanvasStorage(storage);

  if (!resolvedStorage) return;

  try {
    resolvedStorage.setItem(key, JSON.stringify(snapshot));
  } catch {
    // Ignore storage write errors
  }
}

export interface ReconcileCanvasNodesParams {
  subMode: CanvasSubMode;
  defaults: Record<string, CanvasNodeRect>;
  storedNodes: Record<string, CanvasNodeRect>;
  prevNodes: Record<string, CanvasNodeRect>;
  snapToGrid: boolean;
  baseTopZIndex: number;
  hasEntities: boolean;
}

export interface ReconcileCanvasNodesResult {
  nodes: Record<string, CanvasNodeRect>;
  nextTopZIndex: number;
  shouldPersist: boolean;
}

/**
 * Reconciles persisted canvas node rects against the active entity defaults,
 * pruning deleted group/segment keys and preserving user-positioned geometry.
 */
export function reconcileCanvasNodes({
  subMode,
  defaults,
  storedNodes,
  prevNodes,
  snapToGrid,
  baseTopZIndex,
  hasEntities,
}: ReconcileCanvasNodesParams): ReconcileCanvasNodesResult {
  if (!hasEntities) {
    return {
      nodes: {},
      nextTopZIndex: baseTopZIndex,
      shouldPersist: false,
    };
  }

  const next: Record<string, CanvasNodeRect> = {};
  let maxZ = baseTopZIndex;
  let shouldPersist = false;

  for (const key of Object.keys(storedNodes)) {
    if (!Object.hasOwn(defaults, key)) {
      shouldPersist = true;
      break;
    }
  }

  if (!shouldPersist) {
    for (const key of Object.keys(prevNodes)) {
      if (!Object.hasOwn(defaults, key)) {
        shouldPersist = true;
        break;
      }
    }
  }

  const defaultIds = Object.keys(defaults);

  for (let i = 0; i < defaultIds.length; i++) {
    const id = defaultIds[i];
    if (!id) continue;
    const defRect = defaults[id];
    const existing = prevNodes[id] ?? storedNodes[id];

    if (existing) {
      const nodeKind = id.startsWith("group:") ? "group" : "segment";
      const resolved = snapToGrid ? snapNodeRectToGrid(existing, nodeKind, subMode) : existing;

      if (
        resolved.x !== existing.x ||
        resolved.y !== existing.y ||
        resolved.width !== existing.width ||
        resolved.height !== existing.height
      ) {
        shouldPersist = true;
      }

      next[id] = resolved;
      maxZ = Math.max(maxZ, Number.isFinite(resolved.zIndex) ? resolved.zIndex : 1);
    } else if (defRect) {
      next[id] = defRect;
      maxZ = Math.max(maxZ, Number.isFinite(defRect.zIndex) ? defRect.zIndex : 1);
      shouldPersist = true;
    }
  }

  return {
    nodes: next,
    nextTopZIndex: maxZ + 1,
    shouldPersist,
  };
}

export function readStoredCanvasViewport(
  subMode: CanvasSubMode,
  storage?: CanvasStorageLike | null,
): CanvasViewport | null {
  const cached = storage === undefined ? memoryViewportCache.get(subMode) : undefined;

  if (cached !== undefined) return cached;

  const resolvedStorage = resolveCanvasStorage(storage);

  if (!resolvedStorage) return null;

  try {
    const raw = resolvedStorage.getItem(getCanvasViewportStorageKey(subMode));

    if (!raw) return null;

    // SAFETY: JSON.parse output is validated with Number.isFinite checks below
    const parsed = JSON.parse(raw) as Partial<CanvasViewport>;

    if (
      parsed.x !== undefined &&
      parsed.y !== undefined &&
      parsed.zoom !== undefined &&
      Number.isFinite(parsed.x) &&
      Number.isFinite(parsed.y) &&
      Number.isFinite(parsed.zoom)
    ) {
      const valid: CanvasViewport = {
        x: Math.round(parsed.x),
        y: Math.round(parsed.y),
        zoom: clampCanvasZoom(parsed.zoom),
      };

      if (storage === undefined) memoryViewportCache.set(subMode, valid);

      return valid;
    }
  } catch {
    // Ignore storage read errors
  }

  return null;
}

export function writeStoredCanvasViewport(
  subMode: CanvasSubMode,
  vp: CanvasViewport,
  storage?: CanvasStorageLike | null,
): void {
  if (storage === undefined) memoryViewportCache.set(subMode, vp);

  const key = getCanvasViewportStorageKey(subMode);

  if (storage === undefined) {
    scheduleIdleStorageWrite(key, () => JSON.stringify(vp));

    return;
  }

  const resolvedStorage = resolveCanvasStorage(storage);

  if (!resolvedStorage) return;

  try {
    resolvedStorage.setItem(key, JSON.stringify(vp));
  } catch {
    // Ignore storage write errors
  }
}

export function clearStoredCanvasMode(
  subMode: CanvasSubMode,
  storage?: CanvasStorageLike | null,
): void {
  if (storage === undefined) {
    memoryNodesCache.delete(subMode);
    memoryViewportCache.delete(subMode);
  }

  const nodesKey = getCanvasStorageKey(subMode);
  const viewportKey = getCanvasViewportStorageKey(subMode);

  if (storage === undefined) {
    cancelIdleStorageWrite(nodesKey);
    cancelIdleStorageWrite(viewportKey);
  }

  const resolvedStorage = resolveCanvasStorage(storage);

  if (!resolvedStorage) return;

  try {
    resolvedStorage.removeItem(nodesKey);
    resolvedStorage.removeItem(viewportKey);
  } catch {
    // Ignore storage remove errors
  }
}
