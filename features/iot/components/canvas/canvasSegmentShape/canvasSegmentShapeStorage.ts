/**
 * @file features/iot/components/canvas/canvasSegmentShape/canvasSegmentShapeStorage.ts
 * @description Parsing and persistence of stored segment shape maps.
 */

import { scheduleIdleStorageWrite } from "@/lib/asyncScheduler";
import { STORAGE_KEYS } from "@/lib/contracts/storageContracts";
import { resolveKvStorage } from "@/lib/localDb/indexedKv";
import {
  isDefaultSegmentShapeConfig,
  normalizeSegmentShapeConfig,
} from "./canvasSegmentShapeTransforms";
import type { CanvasSegmentShapeConfig, CanvasSegmentShapesMap } from "./canvasSegmentShapeTypes";

/**
 * Safely parses a stored JSON map of segment shape configurations.
 * Invalid entries are skipped and numeric values are clamped into safe geometric ranges.
 */
export function parseCanvasSegmentShapes(raw: string | null | undefined): CanvasSegmentShapesMap {
  if (!raw) return {};

  try {
    const parsed: unknown = JSON.parse(raw);

    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};

    const result: CanvasSegmentShapesMap = {};

    for (const [nodeId, value] of Object.entries(parsed)) {
      if (!nodeId || !value || typeof value !== "object" || Array.isArray(value)) continue;

      const normalized = normalizeSegmentShapeConfig(value as Partial<CanvasSegmentShapeConfig>);

      if (!isDefaultSegmentShapeConfig(normalized)) {
        result[nodeId] = normalized;
      }
    }

    return result;
  } catch {
    return {};
  }
}

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

let memoryShapesCache: CanvasSegmentShapesMap | null = null;

function resolveStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage !== undefined) return storage;

  return typeof window !== "undefined" ? resolveKvStorage() : null;
}

export function readStoredCanvasSegmentShapes(
  storage?: StorageLike | null,
): CanvasSegmentShapesMap {
  if (storage === undefined && memoryShapesCache !== null) {
    return memoryShapesCache;
  }

  const resolved = resolveStorage(storage);

  if (!resolved) return {};

  try {
    const raw = resolved.getItem(STORAGE_KEYS.CANVAS_SEGMENT_SHAPES);
    const parsed = parseCanvasSegmentShapes(raw);

    if (storage === undefined) memoryShapesCache = parsed;

    return parsed;
  } catch {
    return {};
  }
}

export function writeStoredCanvasSegmentShapes(
  shapes: CanvasSegmentShapesMap,
  storage?: StorageLike | null,
): void {
  const cleaned: CanvasSegmentShapesMap = {};

  for (const [nodeId, cfg] of Object.entries(shapes)) {
    const normalized = normalizeSegmentShapeConfig(cfg);

    if (!isDefaultSegmentShapeConfig(normalized)) {
      cleaned[nodeId] = normalized;
    }
  }

  if (storage === undefined) {
    memoryShapesCache = cleaned;
    scheduleIdleStorageWrite(STORAGE_KEYS.CANVAS_SEGMENT_SHAPES, () => JSON.stringify(cleaned));

    return;
  }

  const resolved = resolveStorage(storage);

  if (!resolved) return;

  try {
    resolved.setItem(STORAGE_KEYS.CANVAS_SEGMENT_SHAPES, JSON.stringify(cleaned));
  } catch {
    // Ignore storage write errors
  }
}
