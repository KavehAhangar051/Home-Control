import {
  clampCanvasZoom,
  getCanvasSettingsStorageKey,
  getCanvasStorageKey,
  getCanvasViewportStorageKey,
} from "@/features/iot/components/canvas/canvasGeometry";
import {
  clearStoredCanvasMode,
  readStoredCanvasNodes,
  readStoredCanvasSettings,
  readStoredCanvasViewport,
  type StoredCanvasSettings,
  writeStoredCanvasSettings,
} from "@/features/iot/components/canvas/canvasStorage";
import type { CanvasNodeRect, CanvasViewport } from "@/features/iot/components/canvas/canvasTypes";
import {
  isValidSpatialCameraState,
  normalizeSpatialTransform,
  SPATIAL_SCHEMA_VERSION,
} from "@/features/iot/components/spatial/spatialGeometry";
import {
  clearStoredSpatialMode,
  getSpatialCameraStorageKey,
  getSpatialLayoutStorageKey,
  getSpatialSettingsStorageKey,
  readStoredSpatialCamera,
  readStoredSpatialLayout,
  readStoredSpatialSettings,
  writeStoredSpatialSettings,
} from "@/features/iot/components/spatial/spatialStorage";
import type {
  SpatialCameraState,
  SpatialNodeTransform,
  SpatialSettings,
  SpatialSubMode,
} from "@/features/iot/components/spatial/spatialTypes";
import {
  getTrellisPresetStorageKey,
  getTrellisStorageKey,
  isTrellisLayoutPreset,
  type TrellisLayoutPreset,
} from "@/features/iot/components/trellis/trellisStorageKeys";
import type { SavedTrellisLayout } from "@/features/iot/hooks/usePreferencesStore";
import type { JsonObject, JsonValue } from "@/lib/json";
import { isJsonBoolean, isJsonNumber, isJsonObject, isJsonString } from "@/lib/json";
import { readKvSync, writeKvSync } from "@/lib/localDb/indexedKv";
import type { DashboardBackupBundle } from "./configBackup.types";

function isLayoutDocument(value: unknown): value is JsonValue & SavedTrellisLayout["document"] {
  if (!isJsonObject(value)) return false;

  return (
    value["schema"] === 1 &&
    (value["version"] === undefined || isJsonString(value["version"]) || isJsonNumber(value["version"])) &&
    (value["root"] === null || isJsonObject(value["root"])) &&
    Array.isArray(value["floating"]) &&
    value["floating"].every(isJsonObject) &&
    Array.isArray(value["hidden"]) &&
    value["hidden"].every(isJsonObject) &&
    isJsonObject(value["views"])
  );
}

export function readTrellisWorkspaceBackup(): DashboardBackupBundle["trellisWorkspace"] {
  if (typeof window === "undefined") return undefined;
  const documents: Partial<Record<TrellisLayoutPreset, SavedTrellisLayout["document"]>> = {};
  const presets: TrellisLayoutPreset[] = ["groups", "segments", "wall-panel"];

  try {
    const savedPreset = readKvSync(getTrellisPresetStorageKey());
    const activePreset = isTrellisLayoutPreset(savedPreset) ? savedPreset : "groups";

    for (const preset of presets) {
      const serialized = readKvSync(getTrellisStorageKey(preset));

      if (!serialized) continue;

      try {
        const parsed: unknown = JSON.parse(serialized);

        if (isLayoutDocument(parsed)) documents[preset] = parsed;
      } catch {
        // Ignore malformed old snapshots; Trellis will use its default document.
      }
    }

    return { activePreset, documents };
  } catch {
    return undefined;
  }
}

export function parseBackupTrellisWorkspace(
  raw: JsonObject,
): DashboardBackupBundle["trellisWorkspace"] {
  if (!isJsonString(raw["activePreset"]) || !isTrellisLayoutPreset(raw["activePreset"])) return undefined;
  const documents: Partial<Record<TrellisLayoutPreset, SavedTrellisLayout["document"]>> = {};

  if (isJsonObject(raw["documents"])) {
    const presets: TrellisLayoutPreset[] = ["groups", "segments", "wall-panel"];

    for (const preset of presets) {
      const candidate = raw["documents"][preset];

      if (candidate !== undefined && isLayoutDocument(candidate)) {
        documents[preset] = candidate;
      }
    }
  }

  return { activePreset: raw["activePreset"], documents };
}

type CanvasBackupSubMode = "groups" | "segments";

const CANVAS_BACKUP_SUBMODES: CanvasBackupSubMode[] = ["groups", "segments"];
const SPATIAL_BACKUP_SUBMODES: SpatialSubMode[] = ["groups", "segments"];

export function readCanvasWorkspaceBackup(): DashboardBackupBundle["canvasWorkspace"] {
  if (typeof window === "undefined") return undefined;
  const nodes: Partial<Record<CanvasBackupSubMode, Record<string, CanvasNodeRect>>> = {};
  const viewports: Partial<Record<CanvasBackupSubMode, CanvasViewport>> = {};

  for (const subMode of CANVAS_BACKUP_SUBMODES) {
    const savedNodes = readStoredCanvasNodes(subMode);
    const savedViewport = readStoredCanvasViewport(subMode);

    if (savedNodes) nodes[subMode] = savedNodes;

    if (savedViewport) viewports[subMode] = savedViewport;
  }

  return { settings: readStoredCanvasSettings("home"), nodes, viewports };
}

function parseCanvasNodeMap(
  value: JsonValue | undefined,
): Record<string, CanvasNodeRect> | undefined {
  if (!isJsonObject(value)) return undefined;
  const result: Record<string, CanvasNodeRect> = {};

  for (const id in value) {
    if (!Object.hasOwn(value, id)) continue;

    if (!id.startsWith("group:") && !id.startsWith("segment:")) continue;

    const candidate = value[id];

    if (!isJsonObject(candidate)) continue;

    if (
      isJsonNumber(candidate["x"]) &&
      isJsonNumber(candidate["y"]) &&
      isJsonNumber(candidate["width"]) &&
      candidate["width"] > 0 &&
      isJsonNumber(candidate["height"]) &&
      candidate["height"] > 0 &&
      isJsonNumber(candidate["zIndex"])
    ) {
      result[id] = {
        x: candidate["x"],
        y: candidate["y"],
        width: candidate["width"],
        height: candidate["height"],
        zIndex: candidate["zIndex"],
      };
    }
  }

  return result;
}

function parseCanvasViewport(value: JsonValue | undefined): CanvasViewport | undefined {
  if (
    !isJsonObject(value) ||
    !isJsonNumber(value["x"]) ||
    !isJsonNumber(value["y"]) ||
    !isJsonNumber(value["zoom"])
  ) {
    return undefined;
  }

  return { x: value["x"], y: value["y"], zoom: clampCanvasZoom(value["zoom"]) };
}

export function parseBackupCanvasWorkspace(
  raw: JsonObject,
): DashboardBackupBundle["canvasWorkspace"] {
  if (!isJsonObject(raw["settings"])) return undefined;
  const source = raw["settings"];

  if (source["subMode"] !== "groups" && source["subMode"] !== "segments") return undefined;

  const settings: StoredCanvasSettings = {
    subMode: source["subMode"],
    compactView: isJsonBoolean(source["compactView"]) ? source["compactView"] : false,
    snapToGrid: isJsonBoolean(source["snapToGrid"]) ? source["snapToGrid"] : true,
    isLocked: isJsonBoolean(source["isLocked"]) ? source["isLocked"] : false,
    cascadeGroupDrag: isJsonBoolean(source["cascadeGroupDrag"]) ? source["cascadeGroupDrag"] : true,
  };

  const nodes: Partial<Record<CanvasBackupSubMode, Record<string, CanvasNodeRect>>> = {};
  const viewports: Partial<Record<CanvasBackupSubMode, CanvasViewport>> = {};

  for (const subMode of CANVAS_BACKUP_SUBMODES) {
    if (isJsonObject(raw["nodes"])) {
      const parsedNodes = parseCanvasNodeMap(raw["nodes"][subMode]);

      if (parsedNodes) nodes[subMode] = parsedNodes;
    }

    if (isJsonObject(raw["viewports"])) {
      const parsedViewport = parseCanvasViewport(raw["viewports"][subMode]);

      if (parsedViewport) viewports[subMode] = parsedViewport;
    }
  }

  return { settings, nodes, viewports };
}

export function readSpatialWorkspaceBackup(): DashboardBackupBundle["spatialWorkspace"] {
  if (typeof window === "undefined") return undefined;
  const layouts: Partial<Record<SpatialSubMode, Record<string, SpatialNodeTransform>>> = {};
  const cameras: Partial<Record<SpatialSubMode, SpatialCameraState>> = {};

  for (const subMode of SPATIAL_BACKUP_SUBMODES) {
    const layout = readStoredSpatialLayout(subMode);
    const camera = readStoredSpatialCamera(subMode);

    if (layout) layouts[subMode] = layout;

    if (camera) cameras[subMode] = camera;
  }

  return { settings: readStoredSpatialSettings(), layouts, cameras };
}

function parseSpatialNodeMap(
  value: JsonValue | undefined,
): Record<string, SpatialNodeTransform> | undefined {
  if (!isJsonObject(value)) return undefined;
  const result: Record<string, SpatialNodeTransform> = {};
  let nextOrder = 0;

  for (const id in value) {
    if (!Object.hasOwn(value, id)) continue;

    const isGroup = id.startsWith("group:");

    if (!isGroup && !id.startsWith("segment:")) continue;

    const candidate = value[id];

    if (!isJsonObject(candidate)) continue;

    nextOrder += 1;

    const fallback: SpatialNodeTransform = {
      x: 0,
      y: 0,
      z: 0,
      width: isGroup ? 4.32 : 2.36,
      height: isGroup ? 3.16 : 1.48,
      depth: isGroup ? 0.34 : 0.28,
      order: nextOrder,
    };

    result[id] = normalizeSpatialTransform(
      candidate,
      isGroup ? "group" : "segment",
      fallback,
      false,
    );
  }

  return result;
}

function parseSpatialCamera(value: JsonValue | undefined): SpatialCameraState | undefined {
  if (!isJsonObject(value) || !isValidSpatialCameraState(value)) return undefined;

  return {
    position: { ...value.position },
    target: { ...value.target },
    fov: Math.min(75, Math.max(24, value.fov)),
    preset: value.preset === "top" || value.preset === "oblique" ? value.preset : "custom",
  };
}

export function parseBackupSpatialWorkspace(
  raw: JsonObject,
): DashboardBackupBundle["spatialWorkspace"] {
  if (!isJsonObject(raw["settings"])) return undefined;
  const source = raw["settings"];

  const settings: SpatialSettings = {
    schemaVersion: SPATIAL_SCHEMA_VERSION,
    subMode: source["subMode"] === "groups" ? "groups" : "segments",
    snapToGrid: isJsonBoolean(source["snapToGrid"]) ? source["snapToGrid"] : true,
    isLocked: isJsonBoolean(source["isLocked"]) ? source["isLocked"] : false,
    navMode: source["navMode"] === "pan" ? "pan" : "orbit",
  };

  const layouts: Partial<Record<SpatialSubMode, Record<string, SpatialNodeTransform>>> = {};
  const cameras: Partial<Record<SpatialSubMode, SpatialCameraState>> = {};

  for (const subMode of SPATIAL_BACKUP_SUBMODES) {
    if (isJsonObject(raw["layouts"])) {
      const parsedLayout = parseSpatialNodeMap(raw["layouts"][subMode]);

      if (parsedLayout) layouts[subMode] = parsedLayout;
    }

    if (isJsonObject(raw["cameras"])) {
      const parsedCamera = parseSpatialCamera(raw["cameras"][subMode]);

      if (parsedCamera) cameras[subMode] = parsedCamera;
    }
  }

  return { settings, layouts, cameras };
}

export function restoreCanvasWorkspace(
  workspace: NonNullable<DashboardBackupBundle["canvasWorkspace"]>,
): void {
  if (typeof window === "undefined") return;

  for (const subMode of CANVAS_BACKUP_SUBMODES) clearStoredCanvasMode(subMode);
  writeStoredCanvasSettings("home", workspace.settings);
  void writeKvSync(getCanvasSettingsStorageKey("home"), JSON.stringify(workspace.settings));

  for (const subMode of CANVAS_BACKUP_SUBMODES) {
    const nodes = workspace.nodes[subMode];
    const viewport = workspace.viewports[subMode];

    if (nodes) void writeKvSync(getCanvasStorageKey(subMode), JSON.stringify(nodes));

    if (viewport) void writeKvSync(getCanvasViewportStorageKey(subMode), JSON.stringify(viewport));
  }
}

export function restoreSpatialWorkspace(
  workspace: NonNullable<DashboardBackupBundle["spatialWorkspace"]>,
): void {
  if (typeof window === "undefined") return;

  for (const subMode of SPATIAL_BACKUP_SUBMODES) clearStoredSpatialMode(subMode);
  writeStoredSpatialSettings(workspace.settings);
  void writeKvSync(getSpatialSettingsStorageKey(), JSON.stringify(workspace.settings));

  for (const subMode of SPATIAL_BACKUP_SUBMODES) {
    const layout = workspace.layouts[subMode];
    const camera = workspace.cameras[subMode];

    if (layout) {
      void writeKvSync(
        getSpatialLayoutStorageKey(subMode),
        JSON.stringify({
          schemaVersion: SPATIAL_SCHEMA_VERSION,
          nodes: layout,
        }),
      );
    }

    if (camera) {
      void writeKvSync(
        getSpatialCameraStorageKey(subMode),
        JSON.stringify({
          schemaVersion: SPATIAL_SCHEMA_VERSION,
          camera,
        }),
      );
    }
  }
}

export function isSavedTrellisLayout(value: unknown): value is JsonValue & SavedTrellisLayout {
  if (!isJsonObject(value)) return false;

  return (
    isJsonString(value["id"]) &&
    isJsonString(value["name"]) &&
    isJsonString(value["preset"]) &&
    isTrellisLayoutPreset(value["preset"]) &&
    isJsonNumber(value["updatedAt"]) &&
    "document" in value &&
    isLayoutDocument(value["document"])
  );
}
