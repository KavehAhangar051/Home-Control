import {
  readStoredWorkflowState,
  writeStoredWorkflowState,
} from "@/features/iot/components/workflows/workflowStorage";
import type {
  WorkflowActionMode,
  WorkflowDefinition,
  WorkflowEdge,
  WorkflowGroupEvalMode,
  WorkflowNode,
  WorkflowNodeKind,
  WorkflowStudioState,
  WorkflowTimerMode,
} from "@/features/iot/components/workflows/workflowTypes";
import {
  buildEspConfig,
  persistStoreConfigToCloudflare,
} from "@/features/iot/hooks/achaemenidState/core/buildEspConfig";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import {
  type SavedTrellisLayout,
  usePreferencesStore,
} from "@/features/iot/hooks/usePreferencesStore";
import {
  type CloudflareRawPayload,
  deserializeFromCloudflare,
} from "@/features/iot/services/cloudflare/mappers";
import { isCloudflareEnabled } from "@/features/iot/services/cloudflareService";
import type { EspConfig } from "@/features/iot/services/esp32Config";
import { FEATURE_FLAGS } from "@/lib/featureFlags";
import { isJsonBoolean, isJsonNumber, isJsonObject, isJsonString, type JsonValue, type JsonObject } from "@/lib/json";
import { resolveSliderStyle, type SliderStylePreference } from "@/lib/sliderStyles";
import { isTrellisLayoutPreset } from "@/features/iot/components/trellis/trellisLayout";

export const DASHBOARD_BACKUP_SCHEMA = "home-control-backup-v1";
export const WORKFLOWS_UPDATED_EVENT = "iot-workflows-updated";

export interface DashboardBackupBundle {
  schema: typeof DASHBOARD_BACKUP_SCHEMA;
  exportedAt: string;
  espConfig: EspConfig;
  preferences?: {
    hapticsEnabled?: boolean;
    sliderStyle?: SliderStylePreference;
    savedTrellisLayouts?: SavedTrellisLayout[];
  };
  workflows?: WorkflowStudioState;
}

export interface RestoreDashboardResult {
  segmentsCount: number;
  automationsCount: number;
  workflowsCount: number;
  layoutsCount: number;
}

function isObjectRecord(value: JsonValue): value is JsonObject {
  return isJsonObject(value);
}

function isLayoutDocument(
  value: unknown,
): value is JsonValue & SavedTrellisLayout["document"] {
  if (!isJsonObject(value)) return false;

  return (
    value.schema === 1 &&
    (value.version === undefined ||
      isJsonString(value.version) ||
      isJsonNumber(value.version)) &&
    (value.root === null || isJsonObject(value.root)) &&
    Array.isArray(value.floating) &&
    value.floating.every(isJsonObject) &&
    Array.isArray(value.hidden) &&
    value.hidden.every(isJsonObject) &&
    isJsonObject(value.views)
  );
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

const WORKFLOW_ACTION_MODES = new Set<string>([
  "condition_only",
  "turn_on",
  "turn_off",
  "toggle",
]);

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
      (Array.isArray(value.memberSegmentIds) && value.memberSegmentIds.every((item) => isJsonString(item)))) &&
    (!("groupEvalMode" in value) ||
      (isJsonString(value.groupEvalMode) && WORKFLOW_GROUP_EVAL_MODES.has(value.groupEvalMode))) &&
    (!("timerSeconds" in value) || isJsonNumber(value.timerSeconds)) &&
    (!("timerMode" in value) ||
      (isJsonString(value.timerMode) && WORKFLOW_TIMER_MODES.has(value.timerMode))) &&
    (!("scheduleTime" in value) || isJsonString(value.scheduleTime)) &&
    (!("scheduleDays" in value) ||
      (Array.isArray(value.scheduleDays) && value.scheduleDays.every((day) => isJsonNumber(day)))) &&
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
      hapticsEnabled: prefsState.hapticsEnabled,
      sliderStyle: prefsState.sliderStyle,
      savedTrellisLayouts: prefsState.savedTrellisLayouts,
    },
    workflows: workflowsState,
  };
}

/**
 * Validates and normalizes an imported JSON object.
 * Accepts either a full `DashboardBackupBundle` (`home-control-backup-v1`)
 * or a standalone `EspConfig` / `CloudflareSerializedConfig` file.
 */
export function parseDashboardBackupPayload(raw: JsonValue): DashboardBackupBundle {
  if (!isObjectRecord(raw)) {
    throw new Error("ساختار فایل JSON معتبر نیست.");
  }

  if (raw.schema === DASHBOARD_BACKUP_SCHEMA && isObjectRecord(raw.espConfig)) {
    // SAFETY: isObjectRecord above confirms a recursively JSON-safe object; the Cloudflare mapper normalizes its domain fields.
    const normalizedConfig = deserializeFromCloudflare(raw.espConfig as CloudflareRawPayload);

    return {
      schema: DASHBOARD_BACKUP_SCHEMA,
      exportedAt: isJsonString(raw.exportedAt) ? raw.exportedAt : new Date().toISOString(),
      espConfig: normalizedConfig,
      preferences: isObjectRecord(raw.preferences)
        ? {
            hapticsEnabled:
              isJsonBoolean(raw.preferences.hapticsEnabled)
                ? raw.preferences.hapticsEnabled
                : undefined,
            sliderStyle:
              isJsonString(raw.preferences.sliderStyle)
                ? resolveSliderStyle(raw.preferences.sliderStyle)
                : undefined,
            savedTrellisLayouts: Array.isArray(raw.preferences.savedTrellisLayouts)
              ? raw.preferences.savedTrellisLayouts.filter(isSavedTrellisLayout)
              : undefined,
          }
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
  const bundle = parseDashboardBackupPayload(raw);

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
    const prefs = usePreferencesStore.getState();

    if (bundle.preferences.hapticsEnabled !== undefined) {
      prefs.setHapticsEnabled(bundle.preferences.hapticsEnabled);
    }

    if (bundle.preferences.sliderStyle !== undefined) {
      prefs.setSliderStyle(bundle.preferences.sliderStyle);
    }

    if (Array.isArray(bundle.preferences.savedTrellisLayouts)) {
      const validLayouts = bundle.preferences.savedTrellisLayouts;

      usePreferencesStore.setState({ savedTrellisLayouts: validLayouts.slice(0, 12) });
      layoutsCount = validLayouts.length;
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
