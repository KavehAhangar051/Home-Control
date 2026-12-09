import {
  readStoredWorkflowState,
  writeStoredWorkflowState,
} from "@/features/iot/components/workflows/workflowStorage";
import type {
  WorkflowDefinition,
  WorkflowEdge,
  WorkflowNode,
  WorkflowStudioState,
} from "@/features/iot/components/workflows/workflowTypes";
import {
  buildEspConfig,
  persistStoreConfigToCloudflare,
} from "@/features/iot/hooks/achaemenidState/core/buildEspConfig";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import {
  type PreferencesStoreState,
  type SavedTrellisLayout,
  usePreferencesStore,
} from "@/features/iot/hooks/usePreferencesStore";
import {
  type CloudflareRawPayload,
  deserializeFromCloudflare,
} from "@/features/iot/services/cloudflare/mappers";
import {
  getCloudflareWorkerUrl,
  isCloudflareEnabled,
  normalizeCloudflareWorkerUrl,
  setCloudflareWorkerUrl,
} from "@/features/iot/services/cloudflareService";
import type { EspConfig } from "@/features/iot/services/esp32Config";
import { THEME_VARIANTS } from "@/components/motion/theme-toggle-config";
import { FEATURE_FLAGS } from "@/lib/featureFlags";
import {
  canBridgeUserEditHardwareConfig,
  getActiveAuthUserSnapshot,
  reportAuthAuditEvent,
} from "@/lib/authSessionBridge";
import {
  isJsonBoolean,
  isJsonNumber,
  isJsonObject,
  isJsonString,
  type JsonValue,
  type JsonObject,
} from "@/lib/json";
import { resolveDashboardFontId } from "@/lib/fonts";
import { resolveSliderStyle } from "@/lib/sliderStyles";
import {
  getTrellisPresetStorageKey,
  getTrellisStorageKey,
  isTrellisLayoutPreset,
  type TrellisLayoutPreset,
} from "@/features/iot/components/trellis/trellisStorageKeys";
import type { IoTStoreState } from "@/features/iot/hooks/store/types";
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
  writeStoredCanvasSettings,
  type StoredCanvasSettings,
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
import { DASHBOARD_PRESENTATION_RESTORED_EVENT } from "@/features/iot/services/dashboardPresentationEvents";

export const DASHBOARD_BACKUP_SCHEMA = "home-control-backup-v4";
const PREVIOUS_DASHBOARD_BACKUP_SCHEMA = "home-control-backup-v3";
const LEGACY_V2_DASHBOARD_BACKUP_SCHEMA = "home-control-backup-v2";
const LEGACY_DASHBOARD_BACKUP_SCHEMA = "home-control-backup-v1";
export const WORKFLOWS_UPDATED_EVENT = "iot-workflows-updated";

type BackupPreferences = Pick<
  PreferencesStoreState,
  | "groupsOrder"
  | "segmentOrderByGroup"
  | "groupConfigs"
  | "groupsCols"
  | "workspaceDisplayMode"
  | "isDark"
  | "accent3"
  | "accent4"
  | "darkBlackness"
  | "lightWhiteness"
  | "animationsEnabled"
  | "showSegmentSettingsMenus"
  | "themeTransitionVariant"
  | "headerTitle"
  | "selectedFont"
  | "isSidebarCollapsed"
  | "manualSaveMode"
  | "hasMigratedLegacyDashboardSettings"
  | "hapticsEnabled"
  | "wakeLockEnabled"
  | "sliderStyle"
  | "savedTrellisLayouts"
>;

export interface DashboardBackupBundle {
  schema: typeof DASHBOARD_BACKUP_SCHEMA;
  exportedAt: string;
  espConfig: EspConfig;
  preferences?: Partial<BackupPreferences>;
  connection?: { cloudflareWorkerUrl?: string };
  trellisWorkspace?: {
    activePreset: TrellisLayoutPreset;
    documents: Partial<Record<TrellisLayoutPreset, SavedTrellisLayout["document"]>>;
  };
  canvasWorkspace?: {
    settings: StoredCanvasSettings;
    nodes: Partial<Record<"groups" | "segments", Record<string, CanvasNodeRect>>>;
    viewports: Partial<Record<"groups" | "segments", CanvasViewport>>;
  };
  spatialWorkspace?: {
    settings: SpatialSettings;
    layouts: Partial<Record<SpatialSubMode, Record<string, SpatialNodeTransform>>>;
    cameras: Partial<Record<SpatialSubMode, SpatialCameraState>>;
  };
  workflows?: WorkflowStudioState;
}

export interface RestoreDashboardResult {
  segmentsCount: number;
  automationsCount: number;
  workflowsCount: number;
  layoutsCount: number;
}

interface BackupConnectionConfig {
  cloudflareWorkerUrl?: string;
}

function parseBackupConnection(raw: JsonObject): BackupConnectionConfig {
  const candidate = raw.cloudflareWorkerUrl;

  if (!isJsonString(candidate)) return {};

  const normalized = normalizeCloudflareWorkerUrl(candidate);

  if (candidate.trim() && !normalized) {
    throw new Error("آدرس دیتابیس موجود در فایل پشتیبان معتبر نیست.");
  }

  return { cloudflareWorkerUrl: normalized };
}

const THEME_VARIANT_SET = new Set<string>(THEME_VARIANTS);

function parseBackupPreferences(raw: JsonObject): Partial<BackupPreferences> {
  const result: Partial<BackupPreferences> = {};

  if (Array.isArray(raw.groupsOrder)) {
    const groupsOrder: string[] = [];

    for (let i = 0; i < raw.groupsOrder.length; i++) {
      const item = raw.groupsOrder[i];

      if (isJsonString(item)) groupsOrder.push(item);
    }

    result.groupsOrder = groupsOrder;
  }

  if (isJsonObject(raw.segmentOrderByGroup)) {
    const segOrder: Record<string, string[]> = {};

    for (const key in raw.segmentOrderByGroup) {
      if (!Object.hasOwn(raw.segmentOrderByGroup, key)) continue;
      const value = raw.segmentOrderByGroup[key];

      if (Array.isArray(value)) {
        const clean: string[] = [];

        for (let i = 0; i < value.length; i++) {
          const entry = value[i];

          if (isJsonString(entry)) clean.push(entry);
        }

        segOrder[key] = clean;
      } else {
        segOrder[key] = [];
      }
    }

    result.segmentOrderByGroup = segOrder;
  }

  if (isJsonObject(raw.groupConfigs)) {
    const configs: BackupPreferences["groupConfigs"] = {};

    for (const key in raw.groupConfigs) {
      if (!Object.hasOwn(raw.groupConfigs, key)) continue;
      const value = raw.groupConfigs[key];

      if (!isJsonObject(value) || !isJsonNumber(value.maxCols)) continue;

      const groupConfig: BackupPreferences["groupConfigs"][string] = {
        maxCols: value.maxCols,
      };

      if (isJsonString(value.icon)) {
        groupConfig.icon = value.icon;
      }

      configs[key] = groupConfig;
    }

    result.groupConfigs = configs;
  }

  if (isJsonBoolean(raw.isDark)) result.isDark = raw.isDark;

  if (isJsonBoolean(raw.animationsEnabled)) result.animationsEnabled = raw.animationsEnabled;

  if (isJsonBoolean(raw.showSegmentSettingsMenus)) {
    result.showSegmentSettingsMenus = raw.showSegmentSettingsMenus;
  }

  if (isJsonBoolean(raw.isSidebarCollapsed)) result.isSidebarCollapsed = raw.isSidebarCollapsed;

  if (isJsonBoolean(raw.manualSaveMode)) result.manualSaveMode = raw.manualSaveMode;

  if (isJsonBoolean(raw.hasMigratedLegacyDashboardSettings)) {
    result.hasMigratedLegacyDashboardSettings = raw.hasMigratedLegacyDashboardSettings;
  }

  if (isJsonBoolean(raw.hapticsEnabled)) result.hapticsEnabled = raw.hapticsEnabled;

  if (isJsonBoolean(raw.wakeLockEnabled)) result.wakeLockEnabled = raw.wakeLockEnabled;

  if (isJsonNumber(raw.groupsCols)) result.groupsCols = raw.groupsCols;

  if (isJsonNumber(raw.darkBlackness)) result.darkBlackness = raw.darkBlackness;

  if (isJsonNumber(raw.lightWhiteness)) result.lightWhiteness = raw.lightWhiteness;

  if (isJsonString(raw.accent3)) result.accent3 = raw.accent3;

  if (isJsonString(raw.accent4)) result.accent4 = raw.accent4;

  if (isJsonString(raw.headerTitle)) result.headerTitle = raw.headerTitle;

  if (isJsonString(raw.selectedFont)) {
    result.selectedFont = resolveDashboardFontId(raw.selectedFont);
  }

  switch (raw.workspaceDisplayMode) {
    case "grid":
    case "trellis":
    case "canvas":
    case "spatial":
      result.workspaceDisplayMode = raw.workspaceDisplayMode;
      break;
  }

  if (
    isJsonString(raw.themeTransitionVariant) &&
    THEME_VARIANT_SET.has(raw.themeTransitionVariant)
  ) {
    // SAFETY: THEME_VARIANT_SET contains exactly the literal members of BackupPreferences["themeTransitionVariant"].
    result.themeTransitionVariant =
      raw.themeTransitionVariant as BackupPreferences["themeTransitionVariant"];
  }

  if (isJsonString(raw.sliderStyle)) {
    result.sliderStyle = resolveSliderStyle(raw.sliderStyle);
  }

  if (Array.isArray(raw.savedTrellisLayouts)) {
    const saved: SavedTrellisLayout[] = [];

    for (let i = 0; i < raw.savedTrellisLayouts.length && saved.length < 12; i++) {
      const item = raw.savedTrellisLayouts[i];

      if (isSavedTrellisLayout(item)) saved.push(item);
    }

    result.savedTrellisLayouts = saved;
  }

  return result;
}

function applyBackupPreferencesToLiveStore(preferences: Partial<BackupPreferences>): void {
  type LivePreferenceKeys = Pick<
    IoTStoreState,
    | "groupsOrder"
    | "segmentOrderByGroup"
    | "groupConfigs"
    | "groupsCols"
    | "isDark"
    | "accent3"
    | "accent4"
    | "darkBlackness"
    | "lightWhiteness"
    | "animationsEnabled"
    | "headerTitle"
    | "isSidebarCollapsed"
    | "manualSaveMode"
  >;

  const patch: Partial<LivePreferenceKeys> = {};

  if (preferences.groupsOrder !== undefined) patch.groupsOrder = preferences.groupsOrder;

  if (preferences.segmentOrderByGroup !== undefined)
    patch.segmentOrderByGroup = preferences.segmentOrderByGroup;

  if (preferences.groupConfigs !== undefined) patch.groupConfigs = preferences.groupConfigs;

  if (preferences.groupsCols !== undefined) patch.groupsCols = preferences.groupsCols;

  if (preferences.isDark !== undefined) patch.isDark = preferences.isDark;

  if (preferences.accent3 !== undefined) patch.accent3 = preferences.accent3;

  if (preferences.accent4 !== undefined) patch.accent4 = preferences.accent4;

  if (preferences.darkBlackness !== undefined) patch.darkBlackness = preferences.darkBlackness;

  if (preferences.lightWhiteness !== undefined) patch.lightWhiteness = preferences.lightWhiteness;

  if (preferences.animationsEnabled !== undefined)
    patch.animationsEnabled = preferences.animationsEnabled;

  if (preferences.headerTitle !== undefined) patch.headerTitle = preferences.headerTitle;

  if (preferences.isSidebarCollapsed !== undefined)
    patch.isSidebarCollapsed = preferences.isSidebarCollapsed;

  if (preferences.manualSaveMode !== undefined) patch.manualSaveMode = preferences.manualSaveMode;

  useIoTStore.setState(patch);

  if (preferences.selectedFont !== undefined) {
    useIoTStore.getState().setSelectedFont(preferences.selectedFont);
  }

  if (preferences.workspaceDisplayMode !== undefined) {
    useIoTStore.getState().setWorkspaceDisplayMode(preferences.workspaceDisplayMode);
  }
}

function isObjectRecord(value: JsonValue): value is JsonObject {
  return isJsonObject(value);
}

function isLayoutDocument(value: unknown): value is JsonValue & SavedTrellisLayout["document"] {
  if (!isJsonObject(value)) return false;

  return (
    value.schema === 1 &&
    (value.version === undefined || isJsonString(value.version) || isJsonNumber(value.version)) &&
    (value.root === null || isJsonObject(value.root)) &&
    Array.isArray(value.floating) &&
    value.floating.every(isJsonObject) &&
    Array.isArray(value.hidden) &&
    value.hidden.every(isJsonObject) &&
    isJsonObject(value.views)
  );
}

function readTrellisWorkspaceBackup(): DashboardBackupBundle["trellisWorkspace"] {
  if (typeof window === "undefined") return undefined;
  const documents: Partial<Record<TrellisLayoutPreset, SavedTrellisLayout["document"]>> = {};
  const presets: TrellisLayoutPreset[] = ["groups", "segments", "wall-panel"];

  try {
    const savedPreset = window.localStorage.getItem(getTrellisPresetStorageKey());
    const activePreset = isTrellisLayoutPreset(savedPreset) ? savedPreset : "groups";

    for (const preset of presets) {
      const serialized = window.localStorage.getItem(getTrellisStorageKey(preset));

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

function parseBackupTrellisWorkspace(raw: JsonObject): DashboardBackupBundle["trellisWorkspace"] {
  if (!isJsonString(raw.activePreset) || !isTrellisLayoutPreset(raw.activePreset)) return undefined;
  const documents: Partial<Record<TrellisLayoutPreset, SavedTrellisLayout["document"]>> = {};

  if (isJsonObject(raw.documents)) {
    const presets: TrellisLayoutPreset[] = ["groups", "segments", "wall-panel"];

    for (const preset of presets) {
      const candidate = raw.documents[preset];

      if (candidate !== undefined && isLayoutDocument(candidate)) {
        documents[preset] = candidate;
      }
    }
  }

  return { activePreset: raw.activePreset, documents };
}

type CanvasBackupSubMode = "groups" | "segments";

const CANVAS_BACKUP_SUBMODES: CanvasBackupSubMode[] = ["groups", "segments"];
const SPATIAL_BACKUP_SUBMODES: SpatialSubMode[] = ["groups", "segments"];

function readCanvasWorkspaceBackup(): DashboardBackupBundle["canvasWorkspace"] {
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
      isJsonNumber(candidate.x) &&
      isJsonNumber(candidate.y) &&
      isJsonNumber(candidate.width) &&
      candidate.width > 0 &&
      isJsonNumber(candidate.height) &&
      candidate.height > 0 &&
      isJsonNumber(candidate.zIndex)
    ) {
      result[id] = {
        x: candidate.x,
        y: candidate.y,
        width: candidate.width,
        height: candidate.height,
        zIndex: candidate.zIndex,
      };
    }
  }

  return result;
}

function parseCanvasViewport(value: JsonValue | undefined): CanvasViewport | undefined {
  if (
    !isJsonObject(value) ||
    !isJsonNumber(value.x) ||
    !isJsonNumber(value.y) ||
    !isJsonNumber(value.zoom)
  ) {
    return undefined;
  }

  return { x: value.x, y: value.y, zoom: clampCanvasZoom(value.zoom) };
}

function parseBackupCanvasWorkspace(raw: JsonObject): DashboardBackupBundle["canvasWorkspace"] {
  if (!isJsonObject(raw.settings)) return undefined;
  const source = raw.settings;

  if (source.subMode !== "groups" && source.subMode !== "segments") return undefined;

  const settings: StoredCanvasSettings = {
    subMode: source.subMode,
    compactView: isJsonBoolean(source.compactView) ? source.compactView : false,
    snapToGrid: isJsonBoolean(source.snapToGrid) ? source.snapToGrid : true,
    isLocked: isJsonBoolean(source.isLocked) ? source.isLocked : false,
    cascadeGroupDrag: isJsonBoolean(source.cascadeGroupDrag) ? source.cascadeGroupDrag : true,
  };

  const nodes: Partial<Record<CanvasBackupSubMode, Record<string, CanvasNodeRect>>> = {};
  const viewports: Partial<Record<CanvasBackupSubMode, CanvasViewport>> = {};

  for (const subMode of CANVAS_BACKUP_SUBMODES) {
    if (isJsonObject(raw.nodes)) {
      const parsedNodes = parseCanvasNodeMap(raw.nodes[subMode]);

      if (parsedNodes) nodes[subMode] = parsedNodes;
    }

    if (isJsonObject(raw.viewports)) {
      const parsedViewport = parseCanvasViewport(raw.viewports[subMode]);

      if (parsedViewport) viewports[subMode] = parsedViewport;
    }
  }

  return { settings, nodes, viewports };
}

function readSpatialWorkspaceBackup(): DashboardBackupBundle["spatialWorkspace"] {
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

function parseBackupSpatialWorkspace(raw: JsonObject): DashboardBackupBundle["spatialWorkspace"] {
  if (!isJsonObject(raw.settings)) return undefined;
  const source = raw.settings;

  const settings: SpatialSettings = {
    schemaVersion: SPATIAL_SCHEMA_VERSION,
    subMode: source.subMode === "groups" ? "groups" : "segments",
    snapToGrid: isJsonBoolean(source.snapToGrid) ? source.snapToGrid : true,
    isLocked: isJsonBoolean(source.isLocked) ? source.isLocked : false,
    navMode: source.navMode === "pan" ? "pan" : "orbit",
  };

  const layouts: Partial<Record<SpatialSubMode, Record<string, SpatialNodeTransform>>> = {};
  const cameras: Partial<Record<SpatialSubMode, SpatialCameraState>> = {};

  for (const subMode of SPATIAL_BACKUP_SUBMODES) {
    if (isJsonObject(raw.layouts)) {
      const parsedLayout = parseSpatialNodeMap(raw.layouts[subMode]);

      if (parsedLayout) layouts[subMode] = parsedLayout;
    }

    if (isJsonObject(raw.cameras)) {
      const parsedCamera = parseSpatialCamera(raw.cameras[subMode]);

      if (parsedCamera) cameras[subMode] = parsedCamera;
    }
  }

  return { settings, layouts, cameras };
}

function restoreCanvasWorkspace(
  workspace: NonNullable<DashboardBackupBundle["canvasWorkspace"]>,
): void {
  if (typeof window === "undefined") return;

  for (const subMode of CANVAS_BACKUP_SUBMODES) clearStoredCanvasMode(subMode);
  writeStoredCanvasSettings("home", workspace.settings);
  window.localStorage.setItem(
    getCanvasSettingsStorageKey("home"),
    JSON.stringify(workspace.settings),
  );

  for (const subMode of CANVAS_BACKUP_SUBMODES) {
    const nodes = workspace.nodes[subMode];
    const viewport = workspace.viewports[subMode];

    if (nodes) window.localStorage.setItem(getCanvasStorageKey(subMode), JSON.stringify(nodes));

    if (viewport)
      window.localStorage.setItem(getCanvasViewportStorageKey(subMode), JSON.stringify(viewport));
  }
}

function restoreSpatialWorkspace(
  workspace: NonNullable<DashboardBackupBundle["spatialWorkspace"]>,
): void {
  if (typeof window === "undefined") return;

  for (const subMode of SPATIAL_BACKUP_SUBMODES) clearStoredSpatialMode(subMode);
  writeStoredSpatialSettings(workspace.settings);
  window.localStorage.setItem(getSpatialSettingsStorageKey(), JSON.stringify(workspace.settings));

  for (const subMode of SPATIAL_BACKUP_SUBMODES) {
    const layout = workspace.layouts[subMode];
    const camera = workspace.cameras[subMode];

    if (layout) {
      window.localStorage.setItem(
        getSpatialLayoutStorageKey(subMode),
        JSON.stringify({
          schemaVersion: SPATIAL_SCHEMA_VERSION,
          nodes: layout,
        }),
      );
    }

    if (camera) {
      window.localStorage.setItem(
        getSpatialCameraStorageKey(subMode),
        JSON.stringify({
          schemaVersion: SPATIAL_SCHEMA_VERSION,
          camera,
        }),
      );
    }
  }
}

function isSavedTrellisLayout(value: unknown): value is JsonValue & SavedTrellisLayout {
  if (!isJsonObject(value)) return false;

  return (
    isJsonString(value.id) &&
    isJsonString(value.name) &&
    isJsonString(value.preset) &&
    isTrellisLayoutPreset(value.preset) &&
    isJsonNumber(value.updatedAt) &&
    "document" in value &&
    isLayoutDocument(value.document)
  );
}

const WORKFLOW_NODE_KINDS = new Set<string>([
  "trigger_manual",
  "trigger_schedule",
  "segment",
  "group",
  "logic_and",
  "logic_or",
  "logic_not",
  "timer",
]);

const WORKFLOW_ACTION_MODES = new Set<string>(["condition_only", "turn_on", "turn_off", "toggle"]);

const WORKFLOW_GROUP_EVAL_MODES = new Set<string>(["any_on", "all_on"]);
const WORKFLOW_TIMER_MODES = new Set<string>(["delay", "hold"]);

function isWorkflowNode(value: unknown): value is WorkflowNode {
  if (!isJsonObject(value)) return false;

  return (
    isJsonString(value.id) &&
    isJsonString(value.kind) &&
    WORKFLOW_NODE_KINDS.has(value.kind) &&
    isJsonNumber(value.x) &&
    isJsonNumber(value.y) &&
    isJsonNumber(value.width) &&
    isJsonNumber(value.height) &&
    isJsonNumber(value.zIndex) &&
    isJsonString(value.label) &&
    (!("segmentId" in value) || isJsonString(value.segmentId)) &&
    (!("actionMode" in value) ||
      (isJsonString(value.actionMode) && WORKFLOW_ACTION_MODES.has(value.actionMode))) &&
    (!("groupName" in value) || isJsonString(value.groupName)) &&
    (!("isCustomGroup" in value) || isJsonBoolean(value.isCustomGroup)) &&
    (!("memberSegmentIds" in value) ||
      (Array.isArray(value.memberSegmentIds) &&
        value.memberSegmentIds.every((item) => isJsonString(item)))) &&
    (!("groupEvalMode" in value) ||
      (isJsonString(value.groupEvalMode) && WORKFLOW_GROUP_EVAL_MODES.has(value.groupEvalMode))) &&
    (!("timerSeconds" in value) || isJsonNumber(value.timerSeconds)) &&
    (!("timerMode" in value) ||
      (isJsonString(value.timerMode) && WORKFLOW_TIMER_MODES.has(value.timerMode))) &&
    (!("scheduleTime" in value) || isJsonString(value.scheduleTime)) &&
    (!("scheduleDays" in value) ||
      (Array.isArray(value.scheduleDays) &&
        value.scheduleDays.every((day) => isJsonNumber(day)))) &&
    (!("inputCount" in value) || isJsonNumber(value.inputCount)) &&
    (!("parentGroupId" in value) || isJsonString(value.parentGroupId))
  );
}

function isWorkflowEdge(value: unknown): value is WorkflowEdge {
  if (!isJsonObject(value)) return false;

  return (
    isJsonString(value.id) &&
    isJsonString(value.sourceId) &&
    isJsonString(value.targetId) &&
    (!("targetPortIndex" in value) || isJsonNumber(value.targetPortIndex))
  );
}

function isWorkflowDefinition(value: unknown): value is WorkflowDefinition {
  if (!isJsonObject(value) || !isJsonObject(value.viewport)) return false;

  return (
    isJsonString(value.id) &&
    isJsonString(value.name) &&
    isJsonBoolean(value.enabled) &&
    Array.isArray(value.nodes) &&
    value.nodes.every(isWorkflowNode) &&
    Array.isArray(value.edges) &&
    value.edges.every(isWorkflowEdge) &&
    isJsonNumber(value.viewport.x) &&
    isJsonNumber(value.viewport.y) &&
    isJsonNumber(value.viewport.zoom) &&
    isJsonNumber(value.updatedAt)
  );
}

function isWorkflowStudioState(value: unknown): value is WorkflowStudioState {
  if (!isJsonObject(value)) return false;

  return (
    Array.isArray(value.workflows) &&
    value.workflows.every(isWorkflowDefinition) &&
    (isJsonString(value.activeWorkflowId) || value.activeWorkflowId === null)
  );
}

/**
 * Snapshots the complete dashboard state into a single portable JSON bundle:
 * - Canonical `EspConfig` (segments, groups, automations, macros, voice commands, Wi-Fi, MQTT, theme)
 * - Browser-local preferences (`hapticsEnabled`, `savedTrellisLayouts`)
 * - Visual Workflow Studio graphs (`workflows`, `activeWorkflowId`)
 */
export function buildDashboardBackupBundle(): DashboardBackupBundle {
  const iotState = useIoTStore.getState();
  const prefsState = usePreferencesStore.getState();
  const workflowsState = readStoredWorkflowState();

  return {
    schema: DASHBOARD_BACKUP_SCHEMA,
    exportedAt: new Date().toISOString(),
    espConfig: buildEspConfig(iotState),
    preferences: {
      groupsOrder: prefsState.groupsOrder,
      segmentOrderByGroup: prefsState.segmentOrderByGroup,
      groupConfigs: prefsState.groupConfigs,
      groupsCols: prefsState.groupsCols,
      workspaceDisplayMode: prefsState.workspaceDisplayMode,
      isDark: prefsState.isDark,
      accent3: prefsState.accent3,
      accent4: prefsState.accent4,
      darkBlackness: prefsState.darkBlackness,
      lightWhiteness: prefsState.lightWhiteness,
      animationsEnabled: prefsState.animationsEnabled,
      showSegmentSettingsMenus: prefsState.showSegmentSettingsMenus,
      themeTransitionVariant: prefsState.themeTransitionVariant,
      headerTitle: prefsState.headerTitle,
      selectedFont: prefsState.selectedFont,
      isSidebarCollapsed: prefsState.isSidebarCollapsed,
      manualSaveMode: prefsState.manualSaveMode,
      hasMigratedLegacyDashboardSettings: prefsState.hasMigratedLegacyDashboardSettings,
      hapticsEnabled: prefsState.hapticsEnabled,
      wakeLockEnabled: prefsState.wakeLockEnabled,
      sliderStyle: prefsState.sliderStyle,
      savedTrellisLayouts: prefsState.savedTrellisLayouts,
    },
    connection: { cloudflareWorkerUrl: getCloudflareWorkerUrl() },
    trellisWorkspace: readTrellisWorkspaceBackup(),
    canvasWorkspace: readCanvasWorkspaceBackup(),
    spatialWorkspace: readSpatialWorkspaceBackup(),
    workflows: workflowsState,
  };
}

/**
 * Validates and normalizes an imported JSON object.
 * Accepts either a full `DashboardBackupBundle` (`home-control-backup-v1`)
 * or a standalone `EspConfig` / `CloudflareSerializedConfig` file.
 */
function parseDashboardBackupPayload(raw: JsonValue): DashboardBackupBundle {
  if (!isObjectRecord(raw)) {
    throw new Error("ساختار فایل JSON معتبر نیست.");
  }

  if (
    (raw.schema === DASHBOARD_BACKUP_SCHEMA ||
      raw.schema === PREVIOUS_DASHBOARD_BACKUP_SCHEMA ||
      raw.schema === LEGACY_V2_DASHBOARD_BACKUP_SCHEMA ||
      raw.schema === LEGACY_DASHBOARD_BACKUP_SCHEMA) &&
    isObjectRecord(raw.espConfig)
  ) {
    // SAFETY: isObjectRecord above confirms a recursively JSON-safe object; the Cloudflare mapper normalizes its domain fields.
    const normalizedConfig = deserializeFromCloudflare(raw.espConfig as CloudflareRawPayload);

    return {
      schema: DASHBOARD_BACKUP_SCHEMA,
      exportedAt: isJsonString(raw.exportedAt) ? raw.exportedAt : new Date().toISOString(),
      espConfig: normalizedConfig,
      preferences: isObjectRecord(raw.preferences)
        ? parseBackupPreferences(raw.preferences)
        : undefined,
      connection: isObjectRecord(raw.connection)
        ? parseBackupConnection(raw.connection)
        : undefined,
      trellisWorkspace: isObjectRecord(raw.trellisWorkspace)
        ? parseBackupTrellisWorkspace(raw.trellisWorkspace)
        : undefined,
      canvasWorkspace: isObjectRecord(raw.canvasWorkspace)
        ? parseBackupCanvasWorkspace(raw.canvasWorkspace)
        : undefined,
      spatialWorkspace: isObjectRecord(raw.spatialWorkspace)
        ? parseBackupSpatialWorkspace(raw.spatialWorkspace)
        : undefined,
      workflows:
        raw.workflows !== undefined && isWorkflowStudioState(raw.workflows)
          ? raw.workflows
          : undefined,
    };
  }

  const hasEspConfigFields =
    Array.isArray(raw.segments) ||
    Array.isArray(raw.segments_definition) ||
    isObjectRecord(raw.preferences) ||
    isObjectRecord(raw.layout);

  if (!hasEspConfigFields) {
    throw new Error("فایل انتخاب‌شده شامل پیکربندی معتبر داشبورد نیست.");
  }

  return {
    schema: DASHBOARD_BACKUP_SCHEMA,
    exportedAt: new Date().toISOString(),
    // SAFETY: raw is a validated JSON object with at least one recognized config root; the mapper normalizes its fields.
    espConfig: deserializeFromCloudflare(raw as CloudflareRawPayload),
  };
}

/**
 * Restores a validated backup bundle into `useIoTStore`, `usePreferencesStore`,
 * `workflowStorage`, local cache, and (when configured) Cloudflare KV.
 */
export async function restoreDashboardBackup(raw: JsonValue): Promise<RestoreDashboardResult> {
  const bridgeUser = getActiveAuthUserSnapshot();

  if (bridgeUser && !canBridgeUserEditHardwareConfig(bridgeUser)) {
    reportAuthAuditEvent({
      action: "access.denied",
      target: "backup:restore",
      allowed: false,
      detail: "تلاش برای بازیابی فایل پشتیبان بدون مجوز تغییر پیکربندی سخت‌افزار",
    });

    throw new Error("شما مجوز بازیابی پیکربندی سخت‌افزار را ندارید.");
  }

  const bundle = parseDashboardBackupPayload(raw);

  if (bundle.connection?.cloudflareWorkerUrl !== undefined) {
    setCloudflareWorkerUrl(bundle.connection.cloudflareWorkerUrl);
  }

  useIoTStore.getState().applyEspConfig(bundle.espConfig);

  if (FEATURE_FLAGS.configLocalCache && globalThis.window !== undefined) {
    try {
      globalThis.window.localStorage.setItem("cached_esp_config", JSON.stringify(bundle.espConfig));
    } catch {
      // Ignore restricted iframe storage errors
    }
  }

  let layoutsCount = usePreferencesStore.getState().savedTrellisLayouts.length;

  if (bundle.preferences) {
    usePreferencesStore.setState(bundle.preferences);
    layoutsCount = bundle.preferences.savedTrellisLayouts?.length ?? layoutsCount;
    applyBackupPreferencesToLiveStore(bundle.preferences);
  }

  if (bundle.trellisWorkspace && typeof window !== "undefined") {
    const presets: TrellisLayoutPreset[] = ["groups", "segments", "wall-panel"];

    const hasDocuments = presets.some((preset) =>
      Boolean(bundle.trellisWorkspace?.documents[preset]),
    );

    try {
      const sanitizeTrellisDocument = hasDocuments
        ? (await import("@/features/iot/components/trellis/trellisLayout")).sanitizeTrellisDocument
        : null;

      for (const preset of presets) window.localStorage.removeItem(getTrellisStorageKey(preset));

      for (const preset of presets) {
        const document = bundle.trellisWorkspace.documents[preset];

        if (document) {
          const sanitized = sanitizeTrellisDocument ? sanitizeTrellisDocument(document) : document;
          window.localStorage.setItem(getTrellisStorageKey(preset), JSON.stringify(sanitized));
        }
      }

      window.localStorage.setItem(
        getTrellisPresetStorageKey(),
        bundle.trellisWorkspace.activePreset,
      );
    } catch {
      throw new Error("بازیابی چیدمان فضای آزاد در حافظه محلی مرورگر انجام نشد.");
    }
  }

  if (bundle.canvasWorkspace) restoreCanvasWorkspace(bundle.canvasWorkspace);

  if (bundle.spatialWorkspace) restoreSpatialWorkspace(bundle.spatialWorkspace);

  if (bundle.trellisWorkspace || bundle.canvasWorkspace || bundle.spatialWorkspace) {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent(DASHBOARD_PRESENTATION_RESTORED_EVENT));
    }
  }

  let workflowsCount = readStoredWorkflowState().workflows.length;

  if (bundle.workflows && Array.isArray(bundle.workflows.workflows)) {
    writeStoredWorkflowState(bundle.workflows);
    const hydrated = readStoredWorkflowState();
    workflowsCount = hydrated.workflows.length;

    if (globalThis.window !== undefined) {
      globalThis.window.dispatchEvent(new CustomEvent(WORKFLOWS_UPDATED_EVENT));
    }
  }

  if (isCloudflareEnabled()) {
    await persistStoreConfigToCloudflare({
      successToast: "پشتیبان بازیابی و با فضای ابری همگام‌سازی شد.",
    });
  }

  return {
    segmentsCount: bundle.espConfig.segments.length,
    automationsCount: bundle.espConfig.automations?.length ?? 0,
    workflowsCount,
    layoutsCount,
  };
}
