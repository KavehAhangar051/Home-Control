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
import { isJsonObject, type JsonValue, type JsonObject } from "@/lib/json";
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

function isObjectRecord(value: unknown): value is JsonObject {
  return isJsonObject(value);
}

function isLayoutDocument(value: unknown): value is SavedTrellisLayout["document"] {
  if (!isJsonObject(value)) return false;

  return (
    value.schema === 1 &&
    (value.version === undefined ||
      typeof value.version === "string" ||
      typeof value.version === "number") &&
    (value.root === null || isJsonObject(value.root)) &&
    Array.isArray(value.floating) &&
    value.floating.every(isJsonObject) &&
    Array.isArray(value.hidden) &&
    value.hidden.every(isJsonObject) &&
    isJsonObject(value.views)
  );
}

function isSavedTrellisLayout(value: unknown): value is SavedTrellisLayout {
  if (!isJsonObject(value)) return false;

  return (
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    typeof value.preset === "string" &&
    isTrellisLayoutPreset(value.preset) &&
    typeof value.updatedAt === "number" &&
    "document" in value &&
    isLayoutDocument(value.document)
  );
}

const WORKFLOW_NODE_KINDS = new Set<WorkflowNodeKind>([
  "trigger_manual",
  "trigger_schedule",
  "segment",
  "group",
  "logic_and",
  "logic_or",
  "logic_not",
  "timer",
]);
const WORKFLOW_ACTION_MODES = new Set<WorkflowActionMode>([
  "condition_only",
  "turn_on",
  "turn_off",
  "toggle",
]);
const WORKFLOW_GROUP_EVAL_MODES = new Set<WorkflowGroupEvalMode>(["any_on", "all_on"]);
const WORKFLOW_TIMER_MODES = new Set<WorkflowTimerMode>(["delay", "hold"]);

function isWorkflowNode(value: JsonValue): value is WorkflowNode {
  if (!isJsonObject(value)) return false;

  return (
    typeof value.id === "string" &&
    typeof value.kind === "string" &&
    WORKFLOW_NODE_KINDS.has(value.kind as WorkflowNodeKind) &&
    typeof value.x === "number" &&
    typeof value.y === "number" &&
    typeof value.width === "number" &&
    typeof value.height === "number" &&
    typeof value.zIndex === "number" &&
    typeof value.label === "string" &&
    (!("segmentId" in value) || typeof value.segmentId === "string") &&
    (!("actionMode" in value) ||
      (typeof value.actionMode === "string" && WORKFLOW_ACTION_MODES.has(value.actionMode as WorkflowActionMode))) &&
    (!("groupName" in value) || typeof value.groupName === "string") &&
    (!("isCustomGroup" in value) || typeof value.isCustomGroup === "boolean") &&
    (!("memberSegmentIds" in value) ||
      (Array.isArray(value.memberSegmentIds) && value.memberSegmentIds.every((item) => typeof item === "string"))) &&
    (!("groupEvalMode" in value) ||
      (typeof value.groupEvalMode === "string" && WORKFLOW_GROUP_EVAL_MODES.has(value.groupEvalMode as WorkflowGroupEvalMode))) &&
    (!("timerSeconds" in value) || typeof value.timerSeconds === "number") &&
    (!("timerMode" in value) ||
      (typeof value.timerMode === "string" && WORKFLOW_TIMER_MODES.has(value.timerMode as WorkflowTimerMode))) &&
    (!("scheduleTime" in value) || typeof value.scheduleTime === "string") &&
    (!("scheduleDays" in value) ||
      (Array.isArray(value.scheduleDays) && value.scheduleDays.every((day) => typeof day === "number"))) &&
    (!("inputCount" in value) || typeof value.inputCount === "number") &&
    (!("parentGroupId" in value) || typeof value.parentGroupId === "string")
  );
}

function isWorkflowEdge(value: JsonValue): value is WorkflowEdge {
  if (!isJsonObject(value)) return false;

  return (
    typeof value.id === "string" &&
    typeof value.sourceId === "string" &&
    typeof value.targetId === "string" &&
    (!("targetPortIndex" in value) || typeof value.targetPortIndex === "number")
  );
}

function isWorkflowDefinition(value: JsonValue): value is WorkflowDefinition {
  if (!isJsonObject(value) || !isJsonObject(value.viewport)) return false;

  return (
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    typeof value.enabled === "boolean" &&
    Array.isArray(value.nodes) &&
    value.nodes.every(isWorkflowNode) &&
    Array.isArray(value.edges) &&
    value.edges.every(isWorkflowEdge) &&
    typeof value.viewport.x === "number" &&
    typeof value.viewport.y === "number" &&
    typeof value.viewport.zoom === "number" &&
    typeof value.updatedAt === "number"
  );
}

function isWorkflowStudioState(value: JsonValue): value is WorkflowStudioState {
  if (!isJsonObject(value)) return false;

  return (
    Array.isArray(value.workflows) &&
    value.workflows.every(isWorkflowDefinition) &&
    (typeof value.activeWorkflowId === "string" || value.activeWorkflowId === null)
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
    const normalizedConfig = deserializeFromCloudflare(raw.espConfig as CloudflareRawPayload);

    return {
      schema: DASHBOARD_BACKUP_SCHEMA,
      exportedAt: typeof raw.exportedAt === "string" ? raw.exportedAt : new Date().toISOString(),
      espConfig: normalizedConfig,
      preferences: isObjectRecord(raw.preferences)
        ? {
            hapticsEnabled:
              typeof raw.preferences.hapticsEnabled === "boolean"
                ? raw.preferences.hapticsEnabled
                : undefined,
            sliderStyle:
              typeof raw.preferences.sliderStyle === "string"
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

    if (typeof bundle.preferences.hapticsEnabled === "boolean") {
      prefs.setHapticsEnabled(bundle.preferences.hapticsEnabled);
    }

    if (typeof bundle.preferences.sliderStyle === "string") {
      prefs.setSliderStyle(bundle.preferences.sliderStyle);
    }

    if (Array.isArray(bundle.preferences.savedTrellisLayouts)) {
      const validLayouts = bundle.preferences.savedTrellisLayouts.filter(
        (item) =>
          isObjectRecord(item) &&
          typeof item.id === "string" &&
          typeof item.name === "string" &&
          isObjectRecord(item.document),
      );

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
