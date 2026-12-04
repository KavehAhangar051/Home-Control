/**
 * @file features/iot/components/spatial/spatialStorage.ts
 * @description Independent, versioned localStorage persistence for 3D Spatial View.
 * Strictly isolated from 2D Free Canvas keys (`iot_canvas_*`) so switching, saving,
 * or resetting 3D layouts never mutates or deletes 2D Canvas data.
 */

import { cancelIdleStorageWrite, scheduleIdleStorageWrite } from "@/lib/asyncScheduler";
import { isJsonBoolean, isJsonObject } from "@/lib/json";
import {
  isValidSpatialCameraState,
  normalizeSpatialTransform,
  resolveSpatialNodeKind,
  SPATIAL_DEFAULT_FOV,
  SPATIAL_SCHEMA_VERSION,
} from "./spatialGeometry";
import type {
  SpatialCameraState,
  SpatialNodeTransform,
  SpatialSettings,
  SpatialSubMode,
  StoredSpatialCameraPayload,
  StoredSpatialLayoutPayload,
} from "./spatialTypes";

export function getSpatialLayoutStorageKey(subMode: SpatialSubMode): string {
  return `iot_spatial_layout_${subMode}_v${SPATIAL_SCHEMA_VERSION}`;
}

export function getSpatialCameraStorageKey(subMode: SpatialSubMode): string {
  return `iot_spatial_camera_${subMode}_v${SPATIAL_SCHEMA_VERSION}`;
}

export function getSpatialSettingsStorageKey(): string {
  return `iot_spatial_settings_v${SPATIAL_SCHEMA_VERSION}`;
}

const DEFAULT_SPATIAL_SETTINGS: SpatialSettings = {
  schemaVersion: SPATIAL_SCHEMA_VERSION,
  subMode: "segments",
  snapToGrid: true,
  isLocked: false,
  navMode: "orbit",
};

interface MemorySettingsCache {
  current: SpatialSettings | null;
}

const memorySettingsCache: MemorySettingsCache = { current: null };
const memoryLayoutCache = new Map<SpatialSubMode, Record<string, SpatialNodeTransform>>();
const memoryCameraCache = new Map<SpatialSubMode, SpatialCameraState>();

function getBrowserStorage(): Storage | null {
  if (typeof window === "undefined") return null;

  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readStoredSpatialSettings(): SpatialSettings {
  if (memorySettingsCache.current) return { ...memorySettingsCache.current };
  const storage = getBrowserStorage();

  if (!storage) return { ...DEFAULT_SPATIAL_SETTINGS };

  try {
    const raw = storage.getItem(getSpatialSettingsStorageKey());

    if (!raw) return { ...DEFAULT_SPATIAL_SETTINGS };

    const parsed: unknown = JSON.parse(raw);

    if (!isJsonObject(parsed)) return { ...DEFAULT_SPATIAL_SETTINGS };

    return {
      schemaVersion: SPATIAL_SCHEMA_VERSION,
      subMode: parsed.subMode === "groups" ? "groups" : "segments",
      snapToGrid: isJsonBoolean(parsed.snapToGrid) ? parsed.snapToGrid : true,
      isLocked: isJsonBoolean(parsed.isLocked) ? parsed.isLocked : false,
      navMode: parsed.navMode === "pan" ? "pan" : "orbit",
    };
  } catch {
    return { ...DEFAULT_SPATIAL_SETTINGS };
  }
}

export function writeStoredSpatialSettings(settings: SpatialSettings): void {
  const payload: SpatialSettings = {
    ...settings,
    schemaVersion: SPATIAL_SCHEMA_VERSION,
  };

  memorySettingsCache.current = payload;

  scheduleIdleStorageWrite(getSpatialSettingsStorageKey(), () => JSON.stringify(payload));
}

export function readStoredSpatialLayout(
  subMode: SpatialSubMode,
): Record<string, SpatialNodeTransform> | null {
  const cached = memoryLayoutCache.get(subMode);

  if (cached !== undefined) return cached;

  const storage = getBrowserStorage();

  if (!storage) return null;

  try {
    const raw = storage.getItem(getSpatialLayoutStorageKey(subMode));

    if (!raw) return null;

    const parsed: unknown = JSON.parse(raw);

    if (!isJsonObject(parsed) || !isJsonObject(parsed.nodes)) {
      return null;
    }

    const validated: Record<string, SpatialNodeTransform> = {};
    const entries = Object.entries(parsed.nodes);

    for (let i = 0; i < entries.length; i++) {
      const [id, rawNode] = entries[i];

      if (!isJsonObject(rawNode)) continue;

      const kind = resolveSpatialNodeKind(id);

      const fallback: SpatialNodeTransform = {
        x: 0,
        y: 0,
        z: 0,
        width: kind === "group" ? 4.32 : 2.36,
        height: kind === "group" ? 3.16 : 1.48,
        depth: kind === "group" ? 0.36 : 0.28,
        order: i + 1,
      };

      validated[id] = normalizeSpatialTransform(rawNode, kind, fallback, false);
    }

    memoryLayoutCache.set(subMode, validated);

    return validated;
  } catch {
    return null;
  }
}

export function writeStoredSpatialLayout(
  subMode: SpatialSubMode,
  nodes: Record<string, SpatialNodeTransform>,
): void {
  const snapshot = { ...nodes };
  memoryLayoutCache.set(subMode, snapshot);

  const payload: StoredSpatialLayoutPayload = {
    schemaVersion: SPATIAL_SCHEMA_VERSION,
    nodes: snapshot,
  };

  scheduleIdleStorageWrite(getSpatialLayoutStorageKey(subMode), () => JSON.stringify(payload));
}

export function readStoredSpatialCamera(subMode: SpatialSubMode): SpatialCameraState | null {
  const cached = memoryCameraCache.get(subMode);

  if (cached !== undefined) return cached;

  const storage = getBrowserStorage();

  if (!storage) return null;

  try {
    const raw = storage.getItem(getSpatialCameraStorageKey(subMode));

    if (!raw) return null;

    const parsed: unknown = JSON.parse(raw);

    if (!isJsonObject(parsed) || !isValidSpatialCameraState(parsed.camera)) {
      return null;
    }

    const valid: SpatialCameraState = {
      position: { ...parsed.camera.position },
      target: { ...parsed.camera.target },
      fov:
        parsed.camera.fov >= 24 && parsed.camera.fov <= 75
          ? parsed.camera.fov
          : SPATIAL_DEFAULT_FOV,
      preset:
        parsed.camera.preset === "top" || parsed.camera.preset === "oblique"
          ? parsed.camera.preset
          : "custom",
    };

    memoryCameraCache.set(subMode, valid);

    return valid;
  } catch {
    return null;
  }
}

export function writeStoredSpatialCamera(
  subMode: SpatialSubMode,
  camera: SpatialCameraState,
): void {
  const snapshot: SpatialCameraState = {
    position: { ...camera.position },
    target: { ...camera.target },
    fov: camera.fov,
    preset: camera.preset,
  };

  memoryCameraCache.set(subMode, snapshot);

  const payload: StoredSpatialCameraPayload = {
    schemaVersion: SPATIAL_SCHEMA_VERSION,
    camera: snapshot,
  };

  scheduleIdleStorageWrite(getSpatialCameraStorageKey(subMode), () => JSON.stringify(payload));
}

/**
 * Clears ONLY the 3D Spatial layout & camera for the active sub-mode.
 * Never touches 2D Free Canvas keys.
 */
export function clearStoredSpatialMode(subMode: SpatialSubMode): void {
  memoryLayoutCache.delete(subMode);
  memoryCameraCache.delete(subMode);

  const layoutKey = getSpatialLayoutStorageKey(subMode);
  const cameraKey = getSpatialCameraStorageKey(subMode);
  cancelIdleStorageWrite(layoutKey);
  cancelIdleStorageWrite(cameraKey);

  const storage = getBrowserStorage();

  if (!storage) return;

  try {
    storage.removeItem(layoutKey);
    storage.removeItem(cameraKey);
  } catch {
    // Ignore restricted storage removal failures
  }
}

export interface ReconcileSpatialNodesParams {
  defaults: Record<string, SpatialNodeTransform>;
  storedNodes: Record<string, SpatialNodeTransform>;
  migratedNodes: Record<string, SpatialNodeTransform>;
  prevNodes: Record<string, SpatialNodeTransform>;
  snapToGrid: boolean;
  baseTopOrder: number;
  hasEntities: boolean;
}

export interface ReconcileSpatialNodesResult {
  nodes: Record<string, SpatialNodeTransform>;
  nextTopOrder: number;
  shouldPersist: boolean;
}

/**
 * Reconciles active entity defaults against saved 3D spatial transforms (or initial 2D Free Canvas
 * migration on first entry), preserving user placement while cleanly pruning removed entities.
 */
export function reconcileSpatialNodes({
  defaults,
  storedNodes,
  migratedNodes,
  prevNodes,
  snapToGrid,
  baseTopOrder,
  hasEntities,
}: ReconcileSpatialNodesParams): ReconcileSpatialNodesResult {
  if (!hasEntities) {
    return {
      nodes: {},
      nextTopOrder: baseTopOrder,
      shouldPersist: false,
    };
  }

  const next: Record<string, SpatialNodeTransform> = {};
  let maxOrder = baseTopOrder;
  let shouldPersist = false;

  for (const key of Object.keys(storedNodes)) {
    if (!Object.hasOwn(defaults, key)) {
      shouldPersist = true;
      break;
    }
  }

  const defaultIds = Object.keys(defaults);

  for (let i = 0; i < defaultIds.length; i++) {
    const id = defaultIds[i];
    const defNode = defaults[id];
    const existing = prevNodes[id] ?? storedNodes[id] ?? migratedNodes[id];

    if (existing) {
      const kind = resolveSpatialNodeKind(id);
      const normalized = normalizeSpatialTransform(existing, kind, defNode, snapToGrid);

      if (
        !storedNodes[id] ||
        normalized.x !== existing.x ||
        normalized.y !== existing.y ||
        normalized.width !== existing.width ||
        normalized.height !== existing.height
      ) {
        shouldPersist = true;
      }

      next[id] = normalized;
      maxOrder = Math.max(maxOrder, normalized.order);
    } else {
      next[id] = { ...defNode, z: 0 };
      maxOrder = Math.max(maxOrder, defNode.order);
      shouldPersist = true;
    }
  }

  return {
    nodes: next,
    nextTopOrder: maxOrder + 1,
    shouldPersist,
  };
}
