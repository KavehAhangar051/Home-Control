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
  type CloudflareRawPayload,
  deserializeFromCloudflare,
} from "@/features/iot/services/cloudflare/mappers";
import {
  getCloudflareWorkerUrl,
  isCloudflareEnabled,
  setCloudflareWorkerUrl,
} from "@/features/iot/services/cloudflareService";
import { DASHBOARD_PRESENTATION_RESTORED_EVENT } from "@/features/iot/services/dashboardPresentationEvents";
import {
  canBridgeUserEditHardwareConfig,
  getActiveAuthUserSnapshot,
  reportAuthAuditEvent,
} from "@/lib/authSessionBridge";
import { FEATURE_FLAGS } from "@/lib/featureFlags";
import { isJsonObject, type JsonValue } from "@/lib/json";
import {
  applyBackupPreferencesToLiveStore,
  parseBackupConnection,
  parseBackupPreferences,
} from "./configBackup.preferences";
import { parseValidatedBackupEnvelope } from "./configBackup.schema";
import {
  DASHBOARD_BACKUP_SCHEMA,
  type DashboardBackupBundle,
  type RestoreDashboardResult,
  WORKFLOWS_UPDATED_EVENT,
} from "./configBackup.types";
import { isWorkflowStudioState } from "./configBackup.workflows";
import {
  parseBackupCanvasWorkspace,
  parseBackupSpatialWorkspace,
  parseBackupTrellisWorkspace,
  readCanvasWorkspaceBackup,
  readSpatialWorkspaceBackup,
  readTrellisWorkspaceBackup,
  restoreCanvasWorkspace,
  restoreSpatialWorkspace,
} from "./configBackup.workspaces";

export {
  DASHBOARD_BACKUP_SCHEMA,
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
 * Validates and normalizes an imported JSON object via Valibot envelope schemas.
 * Accepts full dashboard backup bundles from schemas v1 through v4, or a
 * standalone `EspConfig` / `CloudflareSerializedConfig` file.
 */
export function parseDashboardBackupPayload(raw: JsonValue): DashboardBackupBundle {
  const envelope = parseValidatedBackupEnvelope(raw);

  if (envelope.kind === "bundle") {
    // SAFETY: parseValidatedBackupEnvelope validated espConfig from an external JsonValue payload; the Cloudflare mapper normalizes domain fields.
    const normalizedConfig = deserializeFromCloudflare(envelope.espConfig as CloudflareRawPayload);

    return {
      schema: DASHBOARD_BACKUP_SCHEMA,
      exportedAt: envelope.exportedAt,
      espConfig: normalizedConfig,
      preferences: envelope.preferences ? parseBackupPreferences(envelope.preferences) : undefined,
      connection: envelope.connection ? parseBackupConnection(envelope.connection) : undefined,
      trellisWorkspace: envelope.trellisWorkspace
        ? parseBackupTrellisWorkspace(envelope.trellisWorkspace)
        : undefined,
      canvasWorkspace: envelope.canvasWorkspace
        ? parseBackupCanvasWorkspace(envelope.canvasWorkspace)
        : undefined,
      spatialWorkspace: envelope.spatialWorkspace
        ? parseBackupSpatialWorkspace(envelope.spatialWorkspace)
        : undefined,
      workflows:
        envelope.workflows !== undefined && isWorkflowStudioState(envelope.workflows)
          ? envelope.workflows
          : undefined,
    };
  }

  return {
    schema: DASHBOARD_BACKUP_SCHEMA,
    exportedAt: new Date().toISOString(),
    // SAFETY: parseValidatedBackupEnvelope verified a standalone config root JsonObject; the mapper normalizes its fields.
    espConfig: deserializeFromCloudflare(
      (isJsonObject(envelope.espConfig) ? envelope.espConfig : {}) as CloudflareRawPayload,
    ),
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
