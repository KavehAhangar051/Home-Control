import {
  getTrellisPresetStorageKey,
  getTrellisStorageKey,
  type TrellisLayoutPreset,
} from "@/features/iot/components/trellis/trellisStorageKeys";
import {
  readStoredWorkflowState,
  writeStoredWorkflowState,
} from "@/features/iot/components/workflows/workflowStorage";
import {
  buildEspConfig,
  persistStoreConfigToCloudflare,
} from "@/features/iot/hooks/achaemenidState/core/buildEspConfig";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { usePreferencesStore } from "@/features/iot/hooks/usePreferencesStore";
import {
  getCloudflareWorkerUrl,
  isCloudflareEnabled,
  setCloudflareWorkerUrl,
} from "@/features/iot/services/cloudflare";
import { DASHBOARD_PRESENTATION_RESTORED_EVENT } from "@/features/iot/services/dashboardPresentationEvents";
import {
  canBridgeUserEditHardwareConfig,
  getActiveAuthBackend,
  getActiveAuthUserSnapshot,
  reportAuthAuditEvent,
} from "@/lib/authSessionBridge";
import { STORAGE_KEYS } from "@/lib/contracts/storageContracts";
import { FEATURE_FLAGS } from "@/lib/featureFlags";
import type { JsonValue } from "@/lib/json";
import { removeKv, writeKvSync } from "@/lib/localDb/indexedKv";
import { applyBackupPreferencesToLiveStore } from "./configBackup.preferences";
import { saveSegmentRuleEdits } from "./segmentRuleJournal";
import { parseDashboardBackupPayload } from "./configBackup.schema";
import {
  DASHBOARD_BACKUP_SCHEMA,
  type DashboardBackupBundle,
  type RestoreDashboardResult,
  WORKFLOWS_UPDATED_EVENT,
} from "./configBackup.types";
import {
  readCanvasWorkspaceBackup,
  readSpatialWorkspaceBackup,
  readTrellisWorkspaceBackup,
  restoreCanvasWorkspace,
  restoreSpatialWorkspace,
} from "./configBackup.workspaces";

export { parseDashboardBackupPayload };

export {
  type DashboardBackupBundle,
  type RestoreDashboardResult,
  WORKFLOWS_UPDATED_EVENT,
} from "./configBackup.types";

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
  const trellisWorkspace = readTrellisWorkspaceBackup();
  const canvasWorkspace = readCanvasWorkspaceBackup();
  const spatialWorkspace = readSpatialWorkspaceBackup();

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
      ...(prefsState.hasMigratedLegacyDashboardSettings !== undefined
        ? { hasMigratedLegacyDashboardSettings: prefsState.hasMigratedLegacyDashboardSettings }
        : {}),
      hapticsEnabled: prefsState.hapticsEnabled,
      wakeLockEnabled: prefsState.wakeLockEnabled,
      sliderStyle: prefsState.sliderStyle,
      savedTrellisLayouts: prefsState.savedTrellisLayouts,
    },
    connection: { cloudflareWorkerUrl: getCloudflareWorkerUrl() },
    ...(trellisWorkspace !== undefined ? { trellisWorkspace } : {}),
    ...(canvasWorkspace !== undefined ? { canvasWorkspace } : {}),
    ...(spatialWorkspace !== undefined ? { spatialWorkspace } : {}),
    workflows: workflowsState,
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

    throw new Error("مجوز بازیابی پیکربندی سخت‌افزار را نداری.");
  }

  const bundle = parseDashboardBackupPayload(raw);

  if (bundle.connection?.cloudflareWorkerUrl !== undefined) {
    setCloudflareWorkerUrl(bundle.connection.cloudflareWorkerUrl);
  }

  saveSegmentRuleEdits(
    (bundle.espConfig.segments ?? []).map((segment) => ({
      segmentId: segment.id,
      rule: segment.rule ?? { highActions: [], lowActions: [], analogRanges: [] },
      ...(segment.adcResolution !== undefined ? { adcResolution: segment.adcResolution } : {}),
    })),
  );
  useIoTStore.getState().applyEspConfig(bundle.espConfig);

  if (FEATURE_FLAGS.configLocalCache && globalThis.window !== undefined) {
    void writeKvSync(STORAGE_KEYS.CACHED_ESP_CONFIG, JSON.stringify(bundle.espConfig));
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

      for (const preset of presets) void removeKv(getTrellisStorageKey(preset));

      for (const preset of presets) {
        const document = bundle.trellisWorkspace.documents[preset];

        if (document) {
          const sanitized = sanitizeTrellisDocument ? sanitizeTrellisDocument(document) : document;
          void writeKvSync(getTrellisStorageKey(preset), JSON.stringify(sanitized));
        }
      }

      void writeKvSync(getTrellisPresetStorageKey(), bundle.trellisWorkspace.activePreset);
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

  if (isCloudflareEnabled() && getActiveAuthBackend() === "cloudflare") {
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
