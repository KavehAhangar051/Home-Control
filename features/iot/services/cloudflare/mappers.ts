import type { RuleGuardCondition, Segment } from "@/features/iot/hooks/store/types";
import type { EspConfig } from "@/features/iot/services/config/types";
import {
  ANALOG_INPUT_TYPE,
  clampAdcResolution,
  clampAdcValue,
  isAnalogInputType,
  normalizeAnalogInputConfig,
  normalizeAnalogInputInterpretation,
} from "@/features/iot/utils/analogInput";
import {
  ANALOG_OUTPUT_TYPE,
  clampAnalogValue,
  clampPwmFrequency,
  clampPwmResolution,
  isAnalogOutputType,
} from "@/features/iot/utils/analogOutput";
import {
  isValidRemotePin,
  isVirtualPin,
  MAX_AUX_NODES,
  normalizeAuxNodeRecord,
} from "@/features/iot/utils/auxNodeUtils";
import { normalizeCompositeDeviceList } from "@/features/iot/utils/compositeDevices";
import { normalizeDigitalInputConfig } from "@/features/iot/utils/digitalInput";
import {
  normalizeMacroRecord,
  normalizeRuleGuardCondition,
} from "@/features/iot/utils/macroEngine";
import {
  isOutputSegmentType,
  normalizeOutputDeviceCategory,
} from "@/features/iot/utils/outputDevice";
import { isJsonNumber, isJsonObject, isJsonString } from "@/lib/json";
import { CANONICAL_CONFIG_VERSION, createDefaultDeviceInfo } from "../config/defaults";
import { getCloudflareWorkerUrl } from "./config";
import { isSegmentRuleActive, normalizeSegmentRule } from "./segmentRules";

export { isSegmentRuleActive, normalizeSegmentRule } from "./segmentRules";

const DEFAULT_SEGMENT_GROUP = "Test";

type LegacyAutomationRecord = NonNullable<EspConfig["automations"]>[number] & {
  targetPin?: string;
  actionOn?: boolean;
};

export interface CloudflareSerializedConfig extends Omit<EspConfig, "segments"> {
  segments_definition: EspConfig["segments"];
}

export type CloudflareRawPayload = Partial<Omit<EspConfig, "automations">> & {
  segments_definition?: EspConfig["segments"];
  automations?: LegacyAutomationRecord[];
};

/**
 * Returns the canonical group name for a segment group string,
 * defining away empty/missing group special cases.
 */
export function resolveSegmentGroup(group?: string | null): string {
  const trimmed = group?.trim();

  return trimmed ? trimmed : DEFAULT_SEGMENT_GROUP;
}

/**
 * Normalizes a segment record at the boundary so callers never have to handle
 * legacy rule schemas, alias types (`pwm_output`), or missing group names.
 */
export function normalizeSegmentRecord(segment: Segment): Segment {
  const segType = segment.type;
  const isAnalogInput = isAnalogInputType(segType);
  const normalizedAdcRes = isAnalogInput ? clampAdcResolution(segment.adcResolution) : undefined;

  const normalizedRule = segment.rule
    ? normalizeSegmentRule(segment.rule, normalizedAdcRes)
    : undefined;

  const normalized: Segment = {
    ...segment,
    group: resolveSegmentGroup(segment.group),
  };

  if (Array.isArray(segment.extraGroups)) {
    const cleanExtra: string[] = [];

    for (let i = 0; i < segment.extraGroups.length; i++) {
      const rawExtra = segment.extraGroups[i];
      const candidate = isJsonString(rawExtra) ? rawExtra.trim() : "";

      if (candidate && candidate !== normalized.group && !cleanExtra.includes(candidate)) {
        cleanExtra.push(candidate);
      }
    }

    if (cleanExtra.length > 0) {
      normalized.extraGroups = cleanExtra;
    } else {
      delete normalized.extraGroups;
    }
  } else if ("extraGroups" in normalized) {
    delete normalized.extraGroups;
  }

  if (segment.stateLabels !== undefined) {
    const activeLabel = segment.stateLabels.active?.trim().slice(0, 24);
    const inactiveLabel = segment.stateLabels.inactive?.trim().slice(0, 24);

    if (activeLabel || inactiveLabel) {
      normalized.stateLabels = {
        ...(activeLabel ? { active: activeLabel } : {}),
        ...(inactiveLabel ? { inactive: inactiveLabel } : {}),
      };
    } else {
      delete normalized.stateLabels;
    }
  }

  if (segType === "input") {
    const digitalSource = segment.digitalInputSource === "sensor" ? "sensor" : "switch";
    const digitalModel = segment.digitalSensorModel === "pir" ? "pir" : "generic";
    const digitalConfig = normalizeDigitalInputConfig(digitalSource, digitalModel);

    normalized.digitalInputSource = digitalConfig.source;

    if (digitalConfig.sensorModel) {
      normalized.digitalSensorModel = digitalConfig.sensorModel;
    } else if ("digitalSensorModel" in normalized) {
      delete normalized.digitalSensorModel;
    }
  } else {
    if ("digitalInputSource" in normalized) delete normalized.digitalInputSource;

    if ("digitalSensorModel" in normalized) delete normalized.digitalSensorModel;
  }

  if (isAnalogOutputType(segType)) {
    const pwmResolution = clampPwmResolution(segment.pwmResolution);
    const pwmFrequency = clampPwmFrequency(segment.pwmFrequency);
    normalized.type = ANALOG_OUTPUT_TYPE;
    normalized.pwmResolution = pwmResolution;
    normalized.pwmFrequency = pwmFrequency;

    if (segment.analogValue !== undefined) {
      normalized.analogValue = clampAnalogValue(segment.analogValue, pwmResolution);
      normalized.state = normalized.analogValue > 0;
    }

    if (segment.lastNonZeroValue !== undefined && segment.lastNonZeroValue > 0) {
      normalized.lastNonZeroValue = Math.max(
        1,
        clampAnalogValue(segment.lastNonZeroValue, pwmResolution),
      );
    }
  } else if (isAnalogInput) {
    const adcConfig = normalizeAnalogInputConfig({
      ...(segment.adcResolution !== undefined ? { adcResolution: segment.adcResolution } : {}),
      ...(segment.adcSampleIntervalMs !== undefined
        ? { adcSampleIntervalMs: segment.adcSampleIntervalMs }
        : {}),
      ...(segment.adcDeltaThreshold !== undefined
        ? { adcDeltaThreshold: segment.adcDeltaThreshold }
        : {}),
      ...(segment.adcHighThreshold !== undefined
        ? { adcHighThreshold: segment.adcHighThreshold }
        : {}),
      ...(segment.adcLowThreshold !== undefined
        ? { adcLowThreshold: segment.adcLowThreshold }
        : {}),
    });

    normalized.type = ANALOG_INPUT_TYPE;
    normalized.adcResolution = adcConfig.adcResolution;
    normalized.adcSampleIntervalMs = adcConfig.adcSampleIntervalMs;
    normalized.adcDeltaThreshold = adcConfig.adcDeltaThreshold;
    normalized.adcHighThreshold = adcConfig.adcHighThreshold;
    normalized.adcLowThreshold = adcConfig.adcLowThreshold;
    normalized.analogInputSource = segment.analogInputSource === "resistor" ? "resistor" : "sensor";
    normalized.analogInterpretation = normalizeAnalogInputInterpretation(
      segment.analogInterpretation,
      normalized.analogInputSource,
      adcConfig.adcResolution,
    );

    if (segment.analogValue !== undefined) {
      normalized.analogValue = clampAdcValue(segment.analogValue, adcConfig.adcResolution);
    }
  }

  if (normalizedRule !== undefined) {
    normalized.rule = normalizedRule;
  }

  if (normalized.invertOutput !== true || !isOutputSegmentType(normalized.type)) {
    delete normalized.invertOutput;
  }

  if (segment.outputCategory !== undefined) {
    const normalizedCategory = normalizeOutputDeviceCategory(segment.outputCategory);

    if (isOutputSegmentType(normalized.type) && normalizedCategory !== undefined) {
      normalized.outputCategory = normalizedCategory;
    } else {
      delete normalized.outputCategory;
    }
  }

  const parsedPin = segment.pin !== "" ? Number(segment.pin) : Number.NaN;
  const parsedModId = Number(segment.moduleId);
  const parsedModChannel = Number(segment.moduleChannel);

  const isModuleChannel =
    Number.isInteger(parsedModId) &&
    parsedModId >= 1 &&
    parsedModId <= 8 &&
    Number.isInteger(parsedModChannel) &&
    parsedModChannel >= 0 &&
    parsedModChannel < 32;

  if (isModuleChannel) {
    normalized.moduleId = parsedModId;
    normalized.moduleChannel = parsedModChannel;

    if ("isVirtual" in normalized) delete normalized.isVirtual;

    if ("nodeId" in normalized) delete normalized.nodeId;

    if ("remotePin" in normalized) delete normalized.remotePin;
  } else {
    if ("moduleId" in normalized) delete normalized.moduleId;

    if ("moduleChannel" in normalized) delete normalized.moduleChannel;

    const inferredVirtual = segment.isVirtual === true || isVirtualPin(parsedPin);

    if (inferredVirtual) {
      normalized.isVirtual = true;

      const parsedNodeId = Number(segment.nodeId);

      if (Number.isInteger(parsedNodeId) && parsedNodeId >= 1 && parsedNodeId <= MAX_AUX_NODES) {
        normalized.nodeId = parsedNodeId;
      } else if ("nodeId" in normalized) {
        delete normalized.nodeId;
      }

      const parsedRemotePin = Number(segment.remotePin);

      if (
        segment.remotePin !== undefined &&
        Number.isInteger(parsedRemotePin) &&
        isValidRemotePin(parsedRemotePin)
      ) {
        normalized.remotePin = parsedRemotePin;
      } else if ("remotePin" in normalized) {
        delete normalized.remotePin;
      }
    } else {
      if ("isVirtual" in normalized) delete normalized.isVirtual;

      if ("nodeId" in normalized) delete normalized.nodeId;

      if ("remotePin" in normalized) delete normalized.remotePin;
    }
  }

  return normalized;
}

function normalizeAuxNodesList(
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

function normalizeHwModulesList(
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

function buildNormalizedPreferences(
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

function buildNormalizedLayout(layout?: Partial<EspConfig["layout"]>): EspConfig["layout"] {
  return {
    groups_order: layout?.groups_order || [],
    groups_cols: layout?.groups_cols || 1,
    group_configs: layout?.group_configs || {},
  };
}

function normalizeAutomationRecord(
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
export function serializeToCloudflare(config: Partial<EspConfig>): CloudflareSerializedConfig {
  const srcSegments = config.segments;
  const segLen = srcSegments ? srcSegments.length : 0;
  const segmentsDefinition: Segment[] = [];

  for (let i = 0; i < segLen; i++) {
    const seg = srcSegments?.[i];
    if (!seg) continue;
    const normalized = normalizeSegmentRecord(seg);

    if (normalized.rule) {
      normalized.rule.active = isSegmentRuleActive(normalized.rule);
    }

    segmentsDefinition.push(normalized);
  }

  const srcAutos = config.automations;
  const autoLen = srcAutos ? srcAutos.length : 0;
  const automations: NonNullable<EspConfig["automations"]>[number][] = [];

  for (let i = 0; i < autoLen; i++) {
    const auto = srcAutos?.[i];
    if (!auto) continue;
    automations.push(normalizeAutomationRecord(auto));
  }

  const srcMacros = config.macros;
  const macroLen = srcMacros ? srcMacros.length : 0;
  const macros: NonNullable<EspConfig["macros"]>[number][] = [];

  for (let i = 0; i < macroLen; i++) {
    const macro = srcMacros?.[i];
    if (!macro) continue;
    macros.push(normalizeMacroRecord(macro));
  }

  return {
    version: config.version || CANONICAL_CONFIG_VERSION,
    device: config.device || createDefaultDeviceInfo(),
    preferences: buildNormalizedPreferences(config.preferences),
    layout: buildNormalizedLayout(config.layout),
    segments_definition: segmentsDefinition,
    automations,
    macros,
    voiceCommands: config.voiceCommands || [],
    auxNodes: normalizeAuxNodesList(config.auxNodes),
    hwModules: normalizeHwModulesList(config.hwModules),
    compositeDevices: normalizeCompositeDeviceList(config.compositeDevices),
    ...(config.mqtt !== undefined ? { mqtt: config.mqtt } : {}),
    ...(config.wifi !== undefined ? { wifi: config.wifi } : {}),
    worker_url: config.worker_url || getCloudflareWorkerUrl(),
  };
}

/**
 * Maps the Cloudflare config structure back to our native dashboard format,
 * normalizing legacy automation and segment rule schemas at the boundary.
 */
export function deserializeFromCloudflare(cfData: CloudflareRawPayload): EspConfig {
  const rawSegments = cfData.segments_definition || cfData.segments;
  const segLen = rawSegments ? rawSegments.length : 0;
  const segments: Segment[] = [];

  for (let i = 0; i < segLen; i++) {
    const seg = rawSegments?.[i];
    if (!seg) continue;
    segments.push(normalizeSegmentRecord(seg));
  }

  const srcAutos = cfData.automations;
  const autoLen = srcAutos ? srcAutos.length : 0;
  const automations: NonNullable<EspConfig["automations"]>[number][] = [];

  for (let i = 0; i < autoLen; i++) {
    const auto = srcAutos?.[i];
    if (!auto) continue;
    automations.push(normalizeAutomationRecord(auto));
  }

  const srcMacros = cfData.macros;
  const macroLen = srcMacros ? srcMacros.length : 0;
  const macros: NonNullable<EspConfig["macros"]>[number][] = [];

  for (let i = 0; i < macroLen; i++) {
    const macro = srcMacros?.[i];
    if (!macro) continue;
    macros.push(normalizeMacroRecord(macro));
  }

  return {
    version: cfData.version || CANONICAL_CONFIG_VERSION,
    device: cfData.device || createDefaultDeviceInfo(),
    preferences: buildNormalizedPreferences(cfData.preferences),
    layout: buildNormalizedLayout(cfData.layout),
    segments,
    automations,
    macros,
    voiceCommands: cfData.voiceCommands || [],
    auxNodes: normalizeAuxNodesList(cfData.auxNodes),
    hwModules: normalizeHwModulesList(cfData.hwModules),
    compositeDevices: normalizeCompositeDeviceList(cfData.compositeDevices),
    ...(cfData.mqtt !== undefined ? { mqtt: cfData.mqtt } : {}),
    ...(cfData.wifi !== undefined ? { wifi: cfData.wifi } : {}),
    ...(cfData.worker_url ? { worker_url: cfData.worker_url } : {}),
  };
}
