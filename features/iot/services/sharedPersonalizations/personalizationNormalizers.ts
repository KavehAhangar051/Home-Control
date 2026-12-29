/**
 * @file features/iot/services/sharedPersonalizations/personalizationNormalizers.ts
 * @description Validation and normalization helpers for untrusted shared personalization fields.
 */

import type {
  LayoutDocument,
} from "@danfessler/trellis-react";
import type {
  SharedPersonalizationSnapshot,
} from "@/features/auth/public/AuthTypes";
import {
  readLayoutDocument,
} from "../../components/trellis/trellisDocumentBoundary";
import type {
  DashboardThemeOverrides,
} from "@/components/motion/theme-presets";
import {
  resolveSliderStyle,
} from "@/lib/sliderStyles";
import {
  sanitizeTrellisDocument,
} from "../../components/trellis/trellisLayout";
import {
  isTrellisLayoutPreset,
} from "../../components/trellis/trellisStorageKeys";
import type {
  GroupPersonalization,
  SavedTrellisLayout,
  SegmentPersonalization,
} from "../../hooks/usePreferencesStore";
import {
  decodeJsonRecord,
  type DecodedJson,
  isBoundedJsonString,
  isJsonFiniteNumber,
  isJsonIntegerInRange,
  isJsonLiteralMember,
  isJsonRecord,
  type JsonRecord,
} from "../jsonBoundary";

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

export const WORKSPACE_DISPLAY_MODES: readonly SharedPersonalizationSnapshot["workspaceDisplayMode"][] = [
  "grid",
  "canvas",
  "trellis",
  "spatial",
];

export function asRecord(value: DecodedJson): JsonRecord | null {
  return isJsonRecord(value) ? value : null;
}

export function boundedString(value: DecodedJson, maxLength = 160): string | null {
  return isBoundedJsonString(value, maxLength) ? value : null;
}

export function safeColor(value: DecodedJson): string | null {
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

export function boundedStringArray(value: DecodedJson): string[] | null {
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

export function normalizeStringArrayMap(value: DecodedJson): Record<string, string[]> | null {
  const entries = safeEntries(value);

  if (!entries) return null;

  const output: Record<string, string[]> = {};

  for (const [key, item] of entries) {
    const values = boundedStringArray(item);

    if (values) output[key] = values;
  }

  return output;
}

export function normalizeGroupConfigs(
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

export function normalizeSegmentPersonalizations(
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

export function normalizeGroupPersonalizations(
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

export function normalizeThemeOverrides(value: DecodedJson): DashboardThemeOverrides | null {
  const record = asRecord(value);

  if (!record) return null;

  const output: DashboardThemeOverrides = {};

  for (const key of THEME_OVERRIDE_KEYS) {
    const color = safeColor(record[key] ?? null);

    if (color) output[key] = color;
  }

  return output;
}

export function normalizeSavedTrellisLayouts(value: DecodedJson): SavedTrellisLayout[] | null {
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
 * Decodes a persisted Trellis document from IndexedDB or an imported backup.
 *
 * The boundary predicate decodes the record first; only a structurally valid document
 * is sanitized. Invalid layouts are discarded, never repaired.
 */
function parseTrellisLayoutDocument(record: JsonRecord): LayoutDocument | null {
  const document = readLayoutDocument(decodeJsonRecord(record));

  return document === null ? null : sanitizeTrellisDocument(document);
}

/** Captures only transferable appearance/layout preferences, excluding profile and device data. */
