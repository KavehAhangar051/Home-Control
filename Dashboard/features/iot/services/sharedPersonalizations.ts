"use client";

import type { LayoutDocument } from "@danfessler/trellis-react";
import type {
  SharedCanvasWorkspace,
  SharedPersonalizationSnapshot,
} from "@/features/auth/public/AuthTypes";
import { THEME_VARIANTS } from "@/components/motion/theme-toggle-config";
import { readLayoutDocument } from "../components/trellis/trellisDocumentBoundary";
import {
  type DashboardThemeOverrides,
  resolveDashboardThemePresetId,
} from "@/components/motion/theme-presets";
import { resolveDashboardFontId } from "@/lib/fonts";
import { resolveSliderStyle } from "@/lib/sliderStyles";
import { sanitizeTrellisDocument } from "../components/trellis/trellisLayout";
import { isTrellisLayoutPreset } from "../components/trellis/trellisStorageKeys";
import { useIoTStore } from "../hooks/useIoTStore";
import {
  type GroupPersonalization,
  type SavedTrellisLayout,
  type SegmentPersonalization,
  usePreferencesStore,
} from "../hooks/usePreferencesStore";
import { DASHBOARD_PRESENTATION_RESTORED_EVENT } from "./dashboardPresentationEvents";
import { readCanvasWorkspaceBackup, restoreCanvasWorkspace } from "./configBackup.workspaces";
import { normalizeSharedCanvasWorkspace } from "./sharedCanvasWorkspace";
import {
  decodeJsonRecord,
  type DecodedJson,
  isBoundedJsonString,
  isDecodedJson,
  isJsonBoolean,
  isJsonFiniteNumber,
  isJsonIntegerInRange,
  isJsonLiteralMember,
  isJsonRecord,
  type JsonRecord,
} from "./jsonBoundary";

const MAX_RECORD_ENTRIES = 500;
const SAFE_RECORD_KEYS = new Set(["__proto__", "prototype", "constructor"]);

const THEME_OVERRIDE_KEYS = [
  "primaryAccent",
  "secondaryAccent",
  "darkBackground",
  "lightBackground",
] as const;

type GroupBackgroundPatternMember = NonNullable<GroupPersonalization["backgroundPattern"]>;

const GROUP_BACKGROUND_PATTERNS: readonly GroupBackgroundPatternMember[] = [
  "dots",
  "grid",
  "diagonal",
  "stripes",
  "crosshatch",
];

const WORKSPACE_DISPLAY_MODES: readonly SharedPersonalizationSnapshot["workspaceDisplayMode"][] = [
  "grid",
  "canvas",
  "trellis",
  "spatial",
];

function asRecord(value: DecodedJson): JsonRecord | null {
  return isJsonRecord(value) ? value : null;
}

function boundedString(value: DecodedJson, maxLength = 160): string | null {
  return isBoundedJsonString(value, maxLength) ? value : null;
}

function safeColor(value: DecodedJson): string | null {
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

function boundedStringArray(value: DecodedJson): string[] | null {
  if (
    !Array.isArray(value) ||
    value.length > MAX_RECORD_ENTRIES ||
    !value.every((item) => boundedString(item, 128) !== null)
  ) {
    return null;
  }

  // SAFETY: `every` above proved each element is a non-null bounded string.
  return [...value] as string[];
}

function safeEntries(value: DecodedJson): Array<[string, DecodedJson]> | null {
  const record = asRecord(value);

  if (!record) return null;

  const entries = Object.entries(record);

  if (entries.length > MAX_RECORD_ENTRIES) return null;

  return entries.filter(
    ([key]) => key.length > 0 && key.length <= 128 && !SAFE_RECORD_KEYS.has(key),
  );
}

function normalizeStringArrayMap(value: DecodedJson): Record<string, string[]> | null {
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
  value: DecodedJson,
): Record<string, { maxCols: number; icon?: string }> | null {
  const entries = safeEntries(value);

  if (!entries) return null;

  const output: Record<string, { maxCols: number; icon?: string }> = {};

  for (const [key, item] of entries) {
    const config = asRecord(item);

    if (!config) continue;

    const maxCols = config["maxCols"] ?? null;
    const iconValue = config["icon"] ?? null;

    if (!isJsonIntegerInRange(maxCols, 1, 8)) continue;

    const icon = boundedString(iconValue, 80);
    output[key] = icon ? { maxCols, icon } : { maxCols };
  }

  return output;
}

function normalizeSegmentPersonalizations(
  value: DecodedJson,
): Record<string, SegmentPersonalization> | null {
  const entries = safeEntries(value);

  if (!entries) return null;

  const output: Record<string, SegmentPersonalization> = {};

  for (const [key, item] of entries) {
    const personalization = asRecord(item);

    if (!personalization) continue;

    const next: SegmentPersonalization = {};
    const backgroundColor = safeColor(personalization["backgroundColor"] ?? null);
    const accentColor = safeColor(personalization["accentColor"] ?? null);

    if (backgroundColor) next.backgroundColor = backgroundColor;

    if (accentColor) next.accentColor = accentColor;

    // `resolveSliderStyle` accepts an unknown string and falls back to the default.
    const sliderVariant = boundedString(personalization["sliderVariant"] ?? null, 64);

    if (sliderVariant) next.sliderVariant = resolveSliderStyle(sliderVariant);

    if (Object.keys(next).length > 0) output[key] = next;
  }

  return output;
}

function normalizeGroupPersonalizations(
  value: DecodedJson,
): Record<string, GroupPersonalization> | null {
  const entries = safeEntries(value);

  if (!entries) return null;

  const output: Record<string, GroupPersonalization> = {};

  for (const [key, item] of entries) {
    const personalization = asRecord(item);

    if (!personalization) continue;

    const next: GroupPersonalization = {};
    const backgroundColor = safeColor(personalization["backgroundColor"] ?? null);
    const accentColor = safeColor(personalization["accentColor"] ?? null);
    const pattern = personalization["backgroundPattern"] ?? null;

    const backgroundPattern = isJsonLiteralMember(pattern, GROUP_BACKGROUND_PATTERNS)
      ? pattern
      : null;

    if (backgroundColor) next.backgroundColor = backgroundColor;

    if (accentColor) next.accentColor = accentColor;

    if (backgroundPattern) next.backgroundPattern = backgroundPattern;

    if (Object.keys(next).length > 0) output[key] = next;
  }

  return output;
}

function normalizeThemeOverrides(value: DecodedJson): DashboardThemeOverrides | null {
  const record = asRecord(value);

  if (!record) return null;

  const output: DashboardThemeOverrides = {};

  for (const key of THEME_OVERRIDE_KEYS) {
    const color = safeColor(record[key] ?? null);

    if (color) output[key] = color;
  }

  return output;
}

function normalizeSavedTrellisLayouts(value: DecodedJson): SavedTrellisLayout[] | null {
  if (!Array.isArray(value) || value.length > 12) return null;

  const output: SavedTrellisLayout[] = [];

  for (const item of value) {
    const layout = asRecord(item);

    if (!layout) continue;

    const id = boundedString(layout["id"] ?? null, 128);
    const name = boundedString(layout["name"] ?? null, 80);
    const preset = boundedString(layout["preset"] ?? null, 64);
    const updatedAt = layout["updatedAt"] ?? null;
    const document = asRecord(layout["document"] ?? null);

    if (
      !id ||
      !name ||
      !isTrellisLayoutPreset(preset) ||
      !isJsonFiniteNumber(updatedAt) ||
      !document
    ) {
      continue;
    }

    const parsedDocument = parseTrellisLayoutDocument(document);

    if (!parsedDocument) continue;

    try {
      output.push({
        id,
        name,
        preset,
        document: parsedDocument,
        updatedAt,
      });
    } catch {
      // Ignore malformed saved layouts; other appearance preferences remain applicable.
    }
  }

  return output;
}

/**
 * Decodes a persisted Trellis document.
 *
 * A saved layout is only usable if it carries the schema tag, a `root` node and the
 * collection fields the runtime indexes into; anything else is discarded instead of being
 * repaired by assertion, so the value entering the renderer is always a real layout.
 */
/**
 * Decodes a persisted Trellis document.
 *
 * The document arrives from IndexedDB or an imported backup, so it is decoded by the Trellis
 * boundary predicate first; only a structurally valid document is then sanitized (which drops
 * view kinds the workspace no longer renders). Invalid layouts are discarded, never repaired.
 */
function parseTrellisLayoutDocument(record: JsonRecord): LayoutDocument | null {
  const document = readLayoutDocument(decodeJsonRecord(record));

  return document === null ? null : sanitizeTrellisDocument(document);
}

/** Captures only transferable appearance/layout preferences, excluding profile and device data. */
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
  const segmentPersonalizations = normalizeSegmentPersonalizations(value["segmentPersonalizations"] ?? null);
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
export function applySharedPersonalizationSnapshot(
  raw: SharedPersonalizationSnapshot | DecodedJson,
): boolean {
  if (!isDecodedJson(raw)) return false;

  const normalized = readSharedPersonalizationSnapshot(raw);

  if (!normalized) return false;

  // Only spread the allow-listed decoder output, never the imported object or its metadata.
  const {
    version: _version,
    updatedAt: _updatedAt,
    canvasWorkspace: _canvasWorkspace,
    ...preferences
  } = normalized;
  usePreferencesStore.setState(preferences);

  if (normalized.canvasWorkspace) {
    const recipientCanvas = readCanvasWorkspaceBackup();

    restoreCanvasWorkspace({
      settings: {
        ...normalized.canvasWorkspace.settings,
        isLocked: recipientCanvas?.settings.isLocked ?? false,
      },
      nodes: normalized.canvasWorkspace.nodes,
      viewports: recipientCanvas?.viewports ?? {},
    });
  }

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
