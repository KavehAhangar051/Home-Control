/**
 * @file features/iot/services/cloudflare/mappers/cloudflareMapperHelpers.ts
 * @description Shared normalization helpers and group resolution for Cloudflare config mappers.
 */

import type {
  RuleGuardCondition,
} from "@/features/iot/hooks/store/types";
import type {
  EspConfig,
} from "@/features/iot/services/config/types";
import type { LegacyAutomationRecord } from "./cloudflareMapperTypes";
import {
  normalizeAuxNodeRecord,
} from "@/features/iot/utils/auxNodeUtils";
import {
  normalizeRuleGuardCondition,
} from "@/features/iot/utils/macroEngine";
import {
  isJsonNumber,
  isJsonObject,
  isJsonString,
} from "@/lib/json";

const DEFAULT_SEGMENT_GROUP = "Test";

export function resolveSegmentGroup(group?: string | null): string {
  const trimmed = group?.trim();

  return trimmed ? trimmed : DEFAULT_SEGMENT_GROUP;
}

/**
 * Normalizes a segment record at the boundary so callers never have to handle
 * legacy rule schemas, alias types (`pwm_output`), or missing group names.
 */

export function normalizeAuxNodesList(
  rawNodes?: EspConfig["auxNodes"],
): NonNullable<EspConfig["auxNodes"]> {
  if (!Array.isArray(rawNodes) || rawNodes.length === 0) return [];

  const seenIds = new Set<number>();
  const normalized: NonNullable<EspConfig["auxNodes"]> = [];

  for (let i = 0; i < rawNodes.length; i++) {
    const rawNode = rawNodes[i];

    if (!isJsonObject(rawNode)) continue;
    const clean = normalizeAuxNodeRecord(rawNode);

    if (!clean || seenIds.has(clean.nodeId)) continue;
    seenIds.add(clean.nodeId);
    normalized.push(clean);
  }

  return normalized;
}

export function normalizeHwModulesList(
  rawModules?: EspConfig["hwModules"],
): NonNullable<EspConfig["hwModules"]> {
  if (!Array.isArray(rawModules) || rawModules.length === 0) return [];

  const seenIds = new Set<number>();
  const normalized: NonNullable<EspConfig["hwModules"]> = [];

  for (let i = 0; i < rawModules.length; i++) {
    const raw = rawModules[i];

    if (!isJsonObject(raw)) continue;
    const moduleId = Number(raw.moduleId);

    if (!Number.isInteger(moduleId) || moduleId < 1 || moduleId > 8 || seenIds.has(moduleId)) {
      continue;
    }

    if (raw.kind !== "shift_register_74hc595" || !isJsonObject(raw.pins)) continue;

    const ds = Number(raw.pins.data);
    const shcp = Number(raw.pins.clock);
    const stcp = Number(raw.pins.latch);

    if (
      !Number.isInteger(ds) ||
      !Number.isInteger(shcp) ||
      !Number.isInteger(stcp) ||
      ds === shcp ||
      shcp === stcp ||
      ds === stcp
    ) {
      continue;
    }

    const chipCount = Math.min(4, Math.max(1, Math.round(Number(raw.chipCount) || 1)));

    const title =
      isJsonString(raw.title) && raw.title.trim() ? raw.title.trim() : `ماژول ${moduleId}`;

    const groupName =
      isJsonString(raw.groupName) && raw.groupName.trim() ? raw.groupName.trim() : title;

    seenIds.add(moduleId);
    normalized.push({
      id: isJsonString(raw.id) && raw.id.trim() ? raw.id.trim() : `hwmod_${moduleId}`,
      moduleId,
      kind: "shift_register_74hc595",
      title,
      groupName,
      chipCount,
      channelCount: chipCount * 8,
      pins: { data: ds, clock: shcp, latch: stcp },
    });
  }

  return normalized;
}

export function buildNormalizedPreferences(
  prefs?: Partial<EspConfig["preferences"]>,
): EspConfig["preferences"] {
  return {
    theme_mode: prefs?.theme_mode || "dark",
    accent_color_3: prefs?.accent_color_3 || "#E5E7EB",
    accent_color_4: prefs?.accent_color_4 || "#3B82F6",
    font_family: prefs?.font_family || "dana",
    animations_enabled: prefs?.animations_enabled ?? true,
    animations_fps: prefs?.animations_fps ?? 60,
    header_animation: prefs?.header_animation || "fade",
    header_title: prefs?.header_title || "سامانه کنترل هوشمند IoT",
    matrix_density: prefs?.matrix_density ?? 40,
    matrix_size: prefs?.matrix_size ?? 4,
    matrix_hover_size: prefs?.matrix_hover_size ?? 3,
    matrix_color: prefs?.matrix_color || "#E5E7EB",
    matrix_moving: prefs?.matrix_moving ?? true,
    matrix_mouse_effect: prefs?.matrix_mouse_effect ?? true,
    matrix_twinkle_effect: prefs?.matrix_twinkle_effect ?? false,
    matrix_twinkle_speed: prefs?.matrix_twinkle_speed ?? 50,
    header_position: prefs?.header_position || "top",
    dashboard_width: prefs?.dashboard_width || 1,
    ...(prefs?.dashboard_bg_color !== undefined
      ? { dashboard_bg_color: prefs.dashboard_bg_color }
      : {}),
    dark_blackness: isJsonNumber(prefs?.dark_blackness)
      ? Math.min(100, Math.max(0, Math.round(prefs.dark_blackness)))
      : 70,
    light_whiteness: isJsonNumber(prefs?.light_whiteness)
      ? Math.min(100, Math.max(0, Math.round(prefs.light_whiteness)))
      : 70,
    ...(prefs?.dashboard_bg_opacity !== undefined
      ? { dashboard_bg_opacity: prefs.dashboard_bg_opacity }
      : {}),
    manual_save_mode: prefs?.manual_save_mode ?? false,
    cuneiform_opacity: prefs?.cuneiform_opacity ?? 0.08,
    cuneiform_color: prefs?.cuneiform_color || "accent3",
  };
}

export function buildNormalizedLayout(layout?: Partial<EspConfig["layout"]>): EspConfig["layout"] {
  return {
    groups_order: layout?.groups_order || [],
    groups_cols: layout?.groups_cols || 1,
    group_configs: layout?.group_configs || {},
  };
}

export function normalizeAutomationRecord(
  auto: LegacyAutomationRecord,
): NonNullable<EspConfig["automations"]>[number] {
  if (auto.targetPin !== undefined && !auto.actions) {
    const { targetPin, actionOn, ...rest } = auto;

    return {
      ...rest,
      actions: [{ targetPin, ...(actionOn !== undefined ? { actionOn } : {}) }],
    };
  }

  if (Array.isArray(auto.segmentConditions) && auto.segmentConditions.length > 0) {
    const normalizedSegConds: RuleGuardCondition[] = [];

    for (let i = 0; i < auto.segmentConditions.length; i++) {
      const clean = normalizeRuleGuardCondition(auto.segmentConditions[i]);

      if (clean) normalizedSegConds.push(clean);
    }

    if (normalizedSegConds.length > 0) {
      const { segmentConditionLogic: _prevLogic, ...autoWithoutLogic } = auto;
      return {
        ...autoWithoutLogic,
        segmentConditions: normalizedSegConds,
        ...(auto.segmentConditionLogic === "or" && normalizedSegConds.length > 1
          ? { segmentConditionLogic: "or" as const }
          : {}),
      };
    }
  }

  return auto;
}

/**
 * Maps our dashboard-stored state schema to the agreed Cloudflare config format.
 */
