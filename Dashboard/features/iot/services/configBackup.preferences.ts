import { THEME_VARIANTS } from "@/components/motion/theme-toggle-config";
import type { IoTStoreState } from "@/features/iot/hooks/store/types";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import type { SavedTrellisLayout } from "@/features/iot/hooks/usePreferencesStore";
import { normalizeCloudflareWorkerUrl } from "@/features/iot/services/cloudflare";
import { resolveDashboardFontId } from "@/lib/fonts";
import {
  isJsonBoolean,
  isJsonNumber,
  isJsonObject,
  isJsonString,
  type JsonObject,
} from "@/lib/json";
import { resolveSliderStyle } from "@/lib/sliderStyles";
import type { BackupPreferences } from "./configBackup.types";
import { isSavedTrellisLayout } from "./configBackup.workspaces";

interface BackupConnectionConfig {
  cloudflareWorkerUrl?: string;
}

export function parseBackupConnection(raw: JsonObject): BackupConnectionConfig {
  const candidate = raw["cloudflareWorkerUrl"];

  if (!isJsonString(candidate)) return {};

  const normalized = normalizeCloudflareWorkerUrl(candidate);

  if (candidate.trim() && !normalized) {
    throw new Error("آدرس دیتابیس موجود در فایل پشتیبان معتبر نیست.");
  }

  return { cloudflareWorkerUrl: normalized };
}

const THEME_VARIANT_SET = new Set<string>(THEME_VARIANTS);

export function parseBackupPreferences(raw: JsonObject): Partial<BackupPreferences> {
  const result: Partial<BackupPreferences> = {};

  if (Array.isArray(raw["groupsOrder"])) {
    const groupsOrder: string[] = [];

    for (let i = 0; i < raw["groupsOrder"].length; i++) {
      const item = raw["groupsOrder"][i];

      if (isJsonString(item)) groupsOrder.push(item);
    }

    result.groupsOrder = groupsOrder;
  }

  if (isJsonObject(raw["segmentOrderByGroup"])) {
    const segOrder: Record<string, string[]> = {};

    for (const key in raw["segmentOrderByGroup"]) {
      if (!Object.hasOwn(raw["segmentOrderByGroup"], key)) continue;
      const value = raw["segmentOrderByGroup"][key];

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

  if (isJsonObject(raw["groupConfigs"])) {
    const configs: BackupPreferences["groupConfigs"] = {};

    for (const key in raw["groupConfigs"]) {
      if (!Object.hasOwn(raw["groupConfigs"], key)) continue;
      const value = raw["groupConfigs"][key];

      if (!isJsonObject(value) || !isJsonNumber(value["maxCols"])) continue;

      const groupConfig: BackupPreferences["groupConfigs"][string] = {
        maxCols: value["maxCols"],
      };

      if (isJsonString(value["icon"])) {
        groupConfig.icon = value["icon"];
      }

      configs[key] = groupConfig;
    }

    result.groupConfigs = configs;
  }

  if (isJsonBoolean(raw["isDark"])) result.isDark = raw["isDark"];

  if (isJsonBoolean(raw["animationsEnabled"])) result.animationsEnabled = raw["animationsEnabled"];

  if (isJsonBoolean(raw["showSegmentSettingsMenus"])) {
    result.showSegmentSettingsMenus = raw["showSegmentSettingsMenus"];
  }

  if (isJsonBoolean(raw["isSidebarCollapsed"])) result.isSidebarCollapsed = raw["isSidebarCollapsed"];

  if (isJsonBoolean(raw["manualSaveMode"])) result.manualSaveMode = raw["manualSaveMode"];

  if (isJsonBoolean(raw["hasMigratedLegacyDashboardSettings"])) {
    result.hasMigratedLegacyDashboardSettings = raw["hasMigratedLegacyDashboardSettings"];
  }

  if (isJsonBoolean(raw["hapticsEnabled"])) result.hapticsEnabled = raw["hapticsEnabled"];

  if (isJsonBoolean(raw["wakeLockEnabled"])) result.wakeLockEnabled = raw["wakeLockEnabled"];

  if (isJsonNumber(raw["groupsCols"])) result.groupsCols = raw["groupsCols"];

  if (isJsonNumber(raw["darkBlackness"])) result.darkBlackness = raw["darkBlackness"];

  if (isJsonNumber(raw["lightWhiteness"])) result.lightWhiteness = raw["lightWhiteness"];

  if (isJsonString(raw["accent3"])) result.accent3 = raw["accent3"];

  if (isJsonString(raw["accent4"])) result.accent4 = raw["accent4"];

  if (isJsonString(raw["headerTitle"])) result.headerTitle = raw["headerTitle"];

  if (isJsonString(raw["selectedFont"])) {
    result.selectedFont = resolveDashboardFontId(raw["selectedFont"]);
  }

  switch (raw["workspaceDisplayMode"]) {
    case "grid":
    case "trellis":
    case "canvas":
    case "spatial":
      result.workspaceDisplayMode = raw["workspaceDisplayMode"];
      break;
  }

  if (
    isJsonString(raw["themeTransitionVariant"]) &&
    THEME_VARIANT_SET.has(raw["themeTransitionVariant"])
  ) {
    // SAFETY: THEME_VARIANT_SET contains exactly the literal members of BackupPreferences["themeTransitionVariant"].
    result.themeTransitionVariant =
      raw["themeTransitionVariant"] as BackupPreferences["themeTransitionVariant"];
  }

  if (isJsonString(raw["sliderStyle"])) {
    result.sliderStyle = resolveSliderStyle(raw["sliderStyle"]);
  }

  if (Array.isArray(raw["savedTrellisLayouts"])) {
    const saved: SavedTrellisLayout[] = [];

    for (let i = 0; i < raw["savedTrellisLayouts"].length && saved.length < 12; i++) {
      const item = raw["savedTrellisLayouts"][i];

      if (isSavedTrellisLayout(item)) saved.push(item);
    }

    result.savedTrellisLayouts = saved;
  }

  return result;
}

export function applyBackupPreferencesToLiveStore(preferences: Partial<BackupPreferences>): void {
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
