/**
 * @file features/settings/services/ota/otaRelease/otaReleaseNotes.ts
 * @description Legacy version normalization and Persian release-note summaries.
 */

import { parseSemVer } from "@/lib/versioning/semver";
import {
  BOLD_MARK_RE,
  CHANGELOG_NOISE_RE,
  DEFAULT_NOTES_SUMMARY,
  DELTA_COMMENT_MARKER,
  DELTA_COMMENT_RE,
  LEGACY_NATIVE_RE,
  LEGACY_OTA_RE,
  LINE_SPLIT_RE,
  LIST_PREFIX_RE,
  NOTE_HIGHLIGHT_RULES,
  PERSIAN_CHAR_RE,
} from "./otaReleaseConstants";

/**
 * Maps legacy build identifiers to the SemVer migration baseline.
 * Legacy OTA tags used the GitHub run number as the third numeric component.
 */
export function normalizeLegacyDashboardVersion(value: string): string | null {
  if (!value) return null;

  if (parseSemVer(value)) return value;

  if (value.startsWith("ota-")) {
    const legacyOta = LEGACY_OTA_RE.exec(value);

    return legacyOta ? `1.0.${legacyOta[1]}` : null;
  }

  if (value.includes(".")) {
    const legacyNative = LEGACY_NATIVE_RE.exec(value);

    if (legacyNative) return `${legacyNative[1]}.${legacyNative[2]}.${legacyNative[3]}`;
  }

  return null;
}

/**
 * Converts generated technical release notes into short Persian user-facing highlights.
 * Raw English commit titles, file paths and changelog links are never shown to end users.
 */
export function summarizeReleaseNotes(notes: string): string {
  const cleaned = notes.includes(DELTA_COMMENT_MARKER)
    ? notes.replace(DELTA_COMMENT_RE, "")
    : notes;

  const text = cleaned.trim();

  if (!text) return DEFAULT_NOTES_SUMMARY;

  const highlights: string[] = [];

  for (let i = 0; i < NOTE_HIGHLIGHT_RULES.length; i += 1) {
    const rule = NOTE_HIGHLIGHT_RULES[i];

    if (rule && rule[0].test(text)) {
      highlights.push(rule[1]);

      if (highlights.length === 4) break;
    }
  }

  if (highlights.length > 0) return highlights.join("، ");

  const lines = text.split(LINE_SPLIT_RE);
  const persianLines: string[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line === undefined) continue;
    const normalized = line.replace(LIST_PREFIX_RE, "").replace(BOLD_MARK_RE, "").trim();

    if (!normalized || !PERSIAN_CHAR_RE.test(normalized) || CHANGELOG_NOISE_RE.test(normalized)) {
      continue;
    }

    persianLines.push(normalized);

    if (persianLines.length === 3) break;
  }

  return persianLines.length > 0 ? persianLines.join("، ").slice(0, 240) : DEFAULT_NOTES_SUMMARY;
}
