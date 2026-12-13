"use client";

import type { LayoutDocument } from "@danfessler/trellis-react";
import {
  type DashboardThemeOverrides,
  resolveDashboardThemePresetId,
} from "@/components/motion/theme-presets";
import { THEME_VARIANTS, type ThemeVariant } from "@/components/motion/theme-toggle-config";
import type { SharedPersonalizationSnapshot } from "@/features/auth/public/AuthTypes";
import { resolveDashboardFontId } from "@/lib/fonts";
import { resolveSliderStyle } from "@/lib/sliderStyles";
import { sanitizeTrellisDocument } from "../components/trellis/trellisLayout";
import { isTrellisLayoutPreset } from "../components/trellis/trellisStorageKeys";
import { useIoTStore } from "../hooks/useIoTStore";
import {
  type GroupBackgroundPattern,
  type GroupPersonalization,
  type SavedTrellisLayout,
  type SegmentPersonalization,
  usePreferencesStore,
} from "../hooks/usePreferencesStore";
import { DASHBOARD_PRESENTATION_RESTORED_EVENT } from "./dashboardPresentationEvents";

const MAX_RECORD_ENTRIES = 500;
const SAFE_RECORD_KEYS = new Set(["__proto__", "prototype", "constructor"]);
const THEME_OVERRIDE_KEYS = [
  "primaryAccent",
  "secondaryAccent",
  "darkBackground",
  "lightBackground",
] as const;
const GROUP_BACKGROUND_PATTERNS = new Set<GroupBackgroundPattern>([
  "dots",
  "grid",
  "diagonal",
  "stripes",
  "crosshatch",
]);
const DISPLAY_MODES = new Set(["grid", "canvas", "trellis", "spatial"]);

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function boundedString(value: unknown, maxLength = 160): string | null {
  return typeof value === "string" && value.trim().length > 0 && value.length <= maxLength
    ? value
    : null;
}

function safeColor(value: unknown): string | null {
  const color = boundedString(value, 64);
  if (!color) return null;

  if (
    /^#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i.test(color) ||
    /^(?:rgb|rgba|hsl|hsla|oklch|oklab)\([\da-z.%\s,/+-]+\)$/i.test(color) ||
    color === "transparent"
  ) {
    return color;
  }

  return null;
}

function boundedStringArray(value: unknown): string[] | null {
  if (
    !Array.isArray(value) ||
    value.length > MAX_RECORD_ENTRIES ||
    !value.every((item) => boundedString(item, 128) !== null)
  ) {
    return null;
  }

  return [...value] as string[];
}

function safeEntries(value: unknown): Array<[string, unknown]> | null {
  const record = asRecord(value);
  if (!record) return null;

  const entries = Object.entries(record);
  if (entries.length > MAX_RECORD_ENTRIES) return null;

  return entries.filter(
    ([key]) => key.length > 0 && key.length <= 128 && !SAFE_RECORD_KEYS.has(key),
  );
}

function normalizeStringArrayMap(value: unknown): Record<string, string[]> | null {
  const entries = safeEntries(value);
  if (!entries) return null;

  const output: Record<string, string[]> = {};
  for (const [key, item] of entries) {
    const values = boundedStringArray(item);
    if (values) output[key] = values;
  }

  return output;
}

function normalizeGroupConfigs(
  value: unknown,
): Record<string, { maxCols: number; icon?: string }> | null {
  const entries = safeEntries(value);
  if (!entries) return null;

  const output: Record<string, { maxCols: number; icon?: string }> = {};
  for (const [key, item] of entries) {
    const config = asRecord(item);
    const maxCols = config?.maxCols;
    if (
      !config ||
      typeof maxCols !== "number" ||
      !Number.isInteger(maxCols) ||
      maxCols < 1 ||
      maxCols > 8
    ) {
      continue;
    }

    const icon = boundedString(config.icon, 80);
    output[key] = icon ? { maxCols, icon } : { maxCols };
  }

  return output;
}

function normalizeSegmentPersonalizations(
  value: unknown,
): Record<string, SegmentPersonalization> | null {
  const entries = safeEntries(value);
  if (!entries) return null;

  const output: Record<string, SegmentPersonalization> = {};
  for (const [key, item] of entries) {
    const personalization = asRecord(item);
    if (!personalization) continue;

    const next: SegmentPersonalization = {};
    const backgroundColor = safeColor(personalization.backgroundColor);
    const accentColor = safeColor(personalization.accentColor);
    if (backgroundColor) next.backgroundColor = backgroundColor;
    if (accentColor) next.accentColor = accentColor;
    if (typeof personalization.sliderVariant === "string") {
      next.sliderVariant = resolveSliderStyle(personalization.sliderVariant);
    }

    if (Object.keys(next).length > 0) output[key] = next;
  }

  return output;
}

function normalizeGroupPersonalizations(
  value: unknown,
): Record<string, GroupPersonalization> | null {
  const entries = safeEntries(value);
  if (!entries) return null;

  const output: Record<string, GroupPersonalization> = {};
  for (const [key, item] of entries) {
    const personalization = asRecord(item);
    if (!personalization) continue;

    const next: GroupPersonalization = {};
    const backgroundColor = safeColor(personalization.backgroundColor);
    const accentColor = safeColor(personalization.accentColor);
    if (backgroundColor) next.backgroundColor = backgroundColor;
    if (accentColor) next.accentColor = accentColor;
    if (
      typeof personalization.backgroundPattern === "string" &&
      GROUP_BACKGROUND_PATTERNS.has(personalization.backgroundPattern as GroupBackgroundPattern)
    ) {
      next.backgroundPattern = personalization.backgroundPattern as GroupBackgroundPattern;
    }

    if (Object.keys(next).length > 0) output[key] = next;
  }

  return output;
}

function normalizeThemeOverrides(value: unknown): DashboardThemeOverrides | null {
  const record = asRecord(value);
  if (!record) return null;

  const output: DashboardThemeOverrides = {};
  for (const key of THEME_OVERRIDE_KEYS) {
    const color = safeColor(record[key]);
    if (color) output[key] = color;
  }

  return output;
}

function normalizeSavedTrellisLayouts(value: unknown): SavedTrellisLayout[] | null {
  if (!Array.isArray(value) || value.length > 12) return null;

  const output: SavedTrellisLayout[] = [];
  for (const item of value) {
    const layout = asRecord(item);
    if (
      !layout ||
      !boundedString(layout.id, 128) ||
      !boundedString(layout.name, 80) ||
      typeof layout.preset !== "string" ||
      !isTrellisLayoutPreset(layout.preset) ||
      typeof layout.updatedAt !== "number" ||
      !Number.isFinite(layout.updatedAt) ||
      !asRecord(layout.document)
    ) {
      continue;
    }

    try {
      output.push({
        id: layout.id as string,
        name: layout.name as string,
        preset: layout.preset,
        document: sanitizeTrellisDocument(layout.document as LayoutDocument),
        updatedAt: layout.updatedAt,
      });
    } catch {
      // Ignore malformed saved layouts; other appearance preferences remain applicable.
    }
  }

  return output;
}

/** Captures only transferable appearance/layout preferences, excluding profile and device data. */
export function buildSharedPersonalizationSnapshot(): SharedPersonalizationSnapshot {
  const preferences = usePreferencesStore.getState();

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
  };
}

/** Validates imported data before applying it to the current browser's local stores. */
export function applySharedPersonalizationSnapshot(raw: unknown): boolean {
  const value = asRecord(raw);
  if (!value || value.version !== 1) return false;

  const groupsOrder = boundedStringArray(value.groupsOrder);
  const segmentOrderByGroup = normalizeStringArrayMap(value.segmentOrderByGroup);
  const groupConfigs = normalizeGroupConfigs(value.groupConfigs);
  const themeOverrides = normalizeThemeOverrides(value.themeOverrides);
  const segmentPersonalizations = normalizeSegmentPersonalizations(value.segmentPersonalizations);
  const groupPersonalizations = normalizeGroupPersonalizations(value.groupPersonalizations);
  const savedTrellisLayouts = normalizeSavedTrellisLayouts(value.savedTrellisLayouts);
  const groupsCols = value.groupsCols;
  const darkBlackness = value.darkBlackness;
  const lightWhiteness = value.lightWhiteness;
  const workspaceDisplayMode = value.workspaceDisplayMode;
  const themeTransitionVariant = value.themeTransitionVariant;

  if (
    !groupsOrder ||
    !segmentOrderByGroup ||
    !groupConfigs ||
    !themeOverrides ||
    !segmentPersonalizations ||
    !groupPersonalizations ||
    !savedTrellisLayouts ||
    typeof groupsCols !== "number" ||
    !Number.isInteger(groupsCols) ||
    groupsCols < 1 ||
    groupsCols > 8 ||
    typeof darkBlackness !== "number" ||
    !Number.isFinite(darkBlackness) ||
    darkBlackness < 0 ||
    darkBlackness > 100 ||
    typeof lightWhiteness !== "number" ||
    !Number.isFinite(lightWhiteness) ||
    lightWhiteness < 0 ||
    lightWhiteness > 100 ||
    typeof workspaceDisplayMode !== "string" ||
    !DISPLAY_MODES.has(workspaceDisplayMode) ||
    typeof themeTransitionVariant !== "string" ||
    !THEME_VARIANTS.includes(themeTransitionVariant as ThemeVariant) ||
    typeof value.isDark !== "boolean" ||
    typeof value.accent4CycleEnabled !== "boolean" ||
    typeof value.animationsEnabled !== "boolean" ||
    typeof value.showSegmentSettingsMenus !== "boolean" ||
    typeof value.isSidebarCollapsed !== "boolean" ||
    typeof value.manualSaveMode !== "boolean" ||
    typeof value.themePreset !== "string" ||
    typeof value.selectedFont !== "string" ||
    typeof value.sliderStyle !== "string"
  ) {
    return false;
  }

  const accent3 = safeColor(value.accent3);
  const accent4 = safeColor(value.accent4);
  const accent4Secondary = safeColor(value.accent4Secondary);
  const headerTitle = boundedString(value.headerTitle, 120);
  if (!accent3 || !accent4 || !accent4Secondary || !headerTitle) return false;

  const normalized: SharedPersonalizationSnapshot = {
    version: 1,
    updatedAt: typeof value.updatedAt === "number" ? value.updatedAt : Date.now(),
    groupsOrder,
    segmentOrderByGroup,
    groupConfigs,
    groupsCols,
    workspaceDisplayMode:
      workspaceDisplayMode as SharedPersonalizationSnapshot["workspaceDisplayMode"],
    themePreset: resolveDashboardThemePresetId(value.themePreset),
    themeOverrides,
    isDark: value.isDark,
    accent3,
    accent4,
    accent4Secondary,
    accent4CycleEnabled: value.accent4CycleEnabled,
    darkBlackness,
    lightWhiteness,
    animationsEnabled: value.animationsEnabled,
    showSegmentSettingsMenus: value.showSegmentSettingsMenus,
    segmentPersonalizations,
    groupPersonalizations,
    themeTransitionVariant: themeTransitionVariant as ThemeVariant,
    headerTitle,
    selectedFont: resolveDashboardFontId(value.selectedFont),
    isSidebarCollapsed: value.isSidebarCollapsed,
    manualSaveMode: value.manualSaveMode,
    sliderStyle: resolveSliderStyle(value.sliderStyle),
    savedTrellisLayouts,
  };

  usePreferencesStore.setState({
    groupsOrder: normalized.groupsOrder,
    segmentOrderByGroup: normalized.segmentOrderByGroup,
    groupConfigs: normalized.groupConfigs,
    groupsCols: normalized.groupsCols,
    workspaceDisplayMode: normalized.workspaceDisplayMode,
    themePreset: normalized.themePreset,
    themeOverrides: normalized.themeOverrides,
    isDark: normalized.isDark,
    accent3: normalized.accent3,
    accent4: normalized.accent4,
    accent4Secondary: normalized.accent4Secondary,
    accent4CycleEnabled: normalized.accent4CycleEnabled,
    darkBlackness: normalized.darkBlackness,
    lightWhiteness: normalized.lightWhiteness,
    animationsEnabled: normalized.animationsEnabled,
    showSegmentSettingsMenus: normalized.showSegmentSettingsMenus,
    segmentPersonalizations: normalized.segmentPersonalizations,
    groupPersonalizations: normalized.groupPersonalizations,
    themeTransitionVariant: normalized.themeTransitionVariant,
    headerTitle: normalized.headerTitle,
    selectedFont: normalized.selectedFont,
    isSidebarCollapsed: normalized.isSidebarCollapsed,
    manualSaveMode: normalized.manualSaveMode,
    sliderStyle: normalized.sliderStyle,
    savedTrellisLayouts: normalized.savedTrellisLayouts,
  });

  useIoTStore.setState({
    isDark: normalized.isDark,
    accent3: normalized.accent3,
    accent4: normalized.accent4,
    darkBlackness: normalized.darkBlackness,
    lightWhiteness: normalized.lightWhiteness,
    animationsEnabled: normalized.animationsEnabled,
    headerTitle: normalized.headerTitle,
    selectedFont: normalized.selectedFont,
    isSidebarCollapsed: normalized.isSidebarCollapsed,
    workspaceDisplayMode: normalized.workspaceDisplayMode,
    groupsCols: normalized.groupsCols,
    selectedGroupFilter: null,
  });

  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(DASHBOARD_PRESENTATION_RESTORED_EVENT));
  }

  return true;
}
