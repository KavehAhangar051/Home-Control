/**
 * @file features/iot/services/sharedPersonalizations/sharedPersonalizationSnapshot.ts
 * @description Builds the portable appearance snapshot and decodes untrusted shared snapshots.
 */

import type {
  SharedCanvasWorkspace,
  SharedPersonalizationSnapshot,
} from "@/features/auth/public/AuthTypes";
import {
  THEME_VARIANTS,
} from "@/components/motion/theme-toggle-config";
import {
  resolveDashboardThemePresetId,
} from "@/components/motion/theme-presets";
import {
  resolveDashboardFontId,
} from "@/lib/fonts";
import {
  resolveSliderStyle,
} from "@/lib/sliderStyles";
import {
  usePreferencesStore,
} from "../../hooks/usePreferencesStore";
import {
  readCanvasWorkspaceBackup,
} from "../configBackup.workspaces";
import {
  normalizeSharedCanvasWorkspace,
} from "../sharedCanvasWorkspace";
import {
  type DecodedJson,
  isBoundedJsonString,
  isJsonBoolean,
  isJsonFiniteNumber,
  isJsonIntegerInRange,
  isJsonLiteralMember,
} from "../jsonBoundary";
import {
  asRecord,
  boundedString,
  safeColor,
  boundedStringArray,
  normalizeStringArrayMap,
  normalizeGroupConfigs,
  normalizeThemeOverrides,
  normalizeSegmentPersonalizations,
  normalizeGroupPersonalizations,
  normalizeSavedTrellisLayouts,
  WORKSPACE_DISPLAY_MODES,
} from "./personalizationNormalizers";

export function buildSharedPersonalizationSnapshot(): SharedPersonalizationSnapshot {
  const preferences = usePreferencesStore.getState();
  const canvasBackup = readCanvasWorkspaceBackup();
  const canvasWorkspace: SharedCanvasWorkspace | undefined = canvasBackup
    ? {
        settings: {
          subMode: canvasBackup.settings.subMode === "segments" ? "segments" : "groups",
          snapToGrid: canvasBackup.settings.snapToGrid,
          cascadeGroupDrag: canvasBackup.settings.cascadeGroupDrag,
          compactView: canvasBackup.settings.compactView,
        },
        nodes: canvasBackup.nodes,
      }
    : undefined;

  return {
    version: 1,
    updatedAt: Date.now(),
    groupsOrder: [...preferences.groupsOrder],
    segmentOrderByGroup: { ...preferences.segmentOrderByGroup },
    groupConfigs: { ...preferences.groupConfigs },
    groupsCols: preferences.groupsCols,
    workspaceDisplayMode: preferences.workspaceDisplayMode,
    themePreset: preferences.themePreset,
    themeOverrides: { ...preferences.themeOverrides },
    isDark: preferences.isDark,
    accent3: preferences.accent3,
    accent4: preferences.accent4,
    accent4Secondary: preferences.accent4Secondary,
    accent4CycleEnabled: preferences.accent4CycleEnabled,
    darkBlackness: preferences.darkBlackness,
    lightWhiteness: preferences.lightWhiteness,
    animationsEnabled: preferences.animationsEnabled,
    showSegmentSettingsMenus: preferences.showSegmentSettingsMenus,
    segmentPersonalizations: { ...preferences.segmentPersonalizations },
    groupPersonalizations: { ...preferences.groupPersonalizations },
    themeTransitionVariant: preferences.themeTransitionVariant,
    headerTitle: preferences.headerTitle,
    selectedFont: preferences.selectedFont,
    isSidebarCollapsed: preferences.isSidebarCollapsed,
    manualSaveMode: preferences.manualSaveMode,
    sliderStyle: preferences.sliderStyle,
    savedTrellisLayouts: [...preferences.savedTrellisLayouts],
    ...(canvasWorkspace ? { canvasWorkspace } : {}),
  };
}

/**
 * Normalizes an untrusted shared snapshot into the dashboard's own contract.
 *
 * This is the single decoder for portable appearance presets: it runs whether the payload comes
 * from the Worker, a backup file or a published preset, and returns `null` for anything it cannot
 * validate completely. `applySharedPersonalizationSnapshot` is the only writer, so nothing can be
 * half-applied.
 */
export function readSharedPersonalizationSnapshot(
  raw: DecodedJson,
): SharedPersonalizationSnapshot | null {
  const value = asRecord(raw);

  if (!value || value["version"] !== 1) return null;

  const groupsOrder = boundedStringArray(value["groupsOrder"] ?? null);
  const segmentOrderByGroup = normalizeStringArrayMap(value["segmentOrderByGroup"] ?? null);
  const groupConfigs = normalizeGroupConfigs(value["groupConfigs"] ?? null);
  const themeOverrides = normalizeThemeOverrides(value["themeOverrides"] ?? null);
  const segmentPersonalizations = normalizeSegmentPersonalizations(
    value["segmentPersonalizations"] ?? null,
  );
  const groupPersonalizations = normalizeGroupPersonalizations(value["groupPersonalizations"] ?? null);
  const savedTrellisLayouts = normalizeSavedTrellisLayouts(value["savedTrellisLayouts"] ?? null);
  const canvasWorkspace =
    value["canvasWorkspace"] === undefined
      ? undefined
      : normalizeSharedCanvasWorkspace(value["canvasWorkspace"]);
  const groupsCols = value["groupsCols"] ?? null;
  const darkBlackness = value["darkBlackness"] ?? null;
  const lightWhiteness = value["lightWhiteness"] ?? null;
  const workspaceDisplayMode = value["workspaceDisplayMode"] ?? null;
  const themeTransitionVariant = value["themeTransitionVariant"] ?? null;

  if (
    !groupsOrder ||
    !segmentOrderByGroup ||
    !groupConfigs ||
    !themeOverrides ||
    !segmentPersonalizations ||
    !groupPersonalizations ||
    !savedTrellisLayouts ||
    !isJsonIntegerInRange(groupsCols, 1, 8) ||
    !isJsonIntegerInRange(darkBlackness, 0, 100) ||
    !isJsonIntegerInRange(lightWhiteness, 0, 100) ||
    !isJsonLiteralMember(workspaceDisplayMode, WORKSPACE_DISPLAY_MODES) ||
    !isJsonLiteralMember(themeTransitionVariant, THEME_VARIANTS) ||
    !isJsonBoolean(value["isDark"] ?? null) ||
    !isJsonBoolean(value["accent4CycleEnabled"] ?? null) ||
    !isJsonBoolean(value["animationsEnabled"] ?? null) ||
    !isJsonBoolean(value["showSegmentSettingsMenus"] ?? null) ||
    !isJsonBoolean(value["isSidebarCollapsed"] ?? null) ||
    !isJsonBoolean(value["manualSaveMode"] ?? null) ||
    !isBoundedJsonString(value["themePreset"] ?? null, 120) ||
    !isBoundedJsonString(value["selectedFont"] ?? null, 64) ||
    !isBoundedJsonString(value["sliderStyle"] ?? null, 64)
  ) {
    return null;
  }

  const accent3 = safeColor(value["accent3"] ?? null);
  const accent4 = safeColor(value["accent4"] ?? null);
  const accent4Secondary = safeColor(value["accent4Secondary"] ?? null);
  const headerTitle = boundedString(value["headerTitle"] ?? null, 120);

  if (!accent3 || !accent4 || !accent4Secondary || !headerTitle) return null;

  const normalized: SharedPersonalizationSnapshot = {
    version: 1,
    updatedAt: isJsonFiniteNumber(value["updatedAt"] ?? null)
      ? (value["updatedAt"] as number)
      : Date.now(),
    groupsOrder,
    segmentOrderByGroup,
    groupConfigs,
    groupsCols,
    workspaceDisplayMode,
    themePreset: resolveDashboardThemePresetId(
      typeof value["themePreset"] === "string" ? value["themePreset"] : undefined,
    ),
    themeOverrides,
    isDark: Boolean(value["isDark"]),
    accent3,
    accent4,
    accent4Secondary,
    accent4CycleEnabled: Boolean(value["accent4CycleEnabled"]),
    darkBlackness,
    lightWhiteness,
    animationsEnabled: Boolean(value["animationsEnabled"]),
    showSegmentSettingsMenus: Boolean(value["showSegmentSettingsMenus"]),
    segmentPersonalizations,
    groupPersonalizations,
    themeTransitionVariant,
    headerTitle,
    selectedFont: resolveDashboardFontId(
      typeof value["selectedFont"] === "string" ? value["selectedFont"] : null,
    ),
    isSidebarCollapsed: Boolean(value["isSidebarCollapsed"]),
    manualSaveMode: Boolean(value["manualSaveMode"]),
    sliderStyle: resolveSliderStyle(
      typeof value["sliderStyle"] === "string" ? value["sliderStyle"] : null,
    ),
    savedTrellisLayouts,
    ...(canvasWorkspace ? { canvasWorkspace } : {}),
  };

  return normalized;
}

/** Validates imported data before applying it to the current browser's local stores. */
