import type { StoredCanvasSettings } from "@/features/iot/components/canvas/canvasStorage";
import type { CanvasNodeRect, CanvasViewport } from "@/features/iot/components/canvas/canvasTypes";
import type {
  SpatialCameraState,
  SpatialNodeTransform,
  SpatialSettings,
  SpatialSubMode,
} from "@/features/iot/components/spatial/spatialTypes";
import type { TrellisLayoutPreset } from "@/features/iot/components/trellis/trellisStorageKeys";
import type { WorkflowStudioState } from "@/features/iot/components/workflows/workflowTypes";
import type {
  PreferencesStoreState,
  SavedTrellisLayout,
} from "@/features/iot/hooks/usePreferencesStore";
import type { EspConfig } from "@/features/iot/services/config/types";

export const DASHBOARD_BACKUP_SCHEMA = "home-control-backup-v4";
export const PREVIOUS_DASHBOARD_BACKUP_SCHEMA = "home-control-backup-v3";
export const LEGACY_V2_DASHBOARD_BACKUP_SCHEMA = "home-control-backup-v2";
export const LEGACY_DASHBOARD_BACKUP_SCHEMA = "home-control-backup-v1";
export const WORKFLOWS_UPDATED_EVENT = "iot-workflows-updated";

export type BackupPreferences = Pick<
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
