import type {
  AnalogRangeAction,
  AnalogRangeRule,
  RuleGuardCondition,
  AnalogRangeTriggerMode,
  RuleAction,
  RuleActionType,
  Segment,
  SegmentRule,
} from "@/features/iot/hooks/store/types";
import type { EspConfig } from "@/features/iot/services/esp32Config";
import { isJsonBoolean, isJsonNumber, isJsonObject, isJsonString } from "@/lib/json";
import {
  ANALOG_INPUT_TYPE,
  clampAdcResolution,
  clampAdcValue,
  getAdcMaxValue,
  isAnalogInputType,
  MAX_ANALOG_RANGE_RULES,
  MAX_ANALOG_RANGE_ACTIONS_PER_EDGE,
  MAX_RULE_ACTIONS_PER_SIDE,
  MAX_RULE_CONDITIONS_PER_ACTION,
  normalizeAnalogInputConfig,
  normalizeAnalogInputInterpretation,
} from "@/features/iot/utils/analogInput";
import {
  ANALOG_OUTPUT_TYPE,
  clampAnalogValue,
  clampPwmFrequency,
  clampPwmResolution,
  hasExplicitAnalogTargetValue,
  isAnalogOutputType,
  MAX_ANALOG_OUTPUT_VALUE,
} from "@/features/iot/utils/analogOutput";
import {
  isValidRemotePin,
  isVirtualPin,
  MAX_AUX_NODES,
  normalizeAuxNodeRecord,
} from "@/features/iot/utils/auxNodeUtils";
import {
  normalizeMacroRecord,
  normalizeRuleGuardCondition,
} from "@/features/iot/utils/macroEngine";
import { normalizeMacroHttpRequest } from "@/features/iot/utils/macroActionHelpers";
import {
  isOutputSegmentType,
  normalizeOutputDeviceCategory,
  normalizeRuleEffectConfig,
} from "@/features/iot/utils/outputDevice";
import { normalizeDigitalInputConfig } from "@/features/iot/utils/digitalInput";
import { normalizeCompositeDeviceList } from "@/features/iot/utils/compositeDevices";
import { CANONICAL_CONFIG_VERSION, createDefaultDeviceInfo } from "../config/defaults";
import { getCloudflareWorkerUrl } from "./config";

const DEFAULT_SEGMENT_GROUP = "Test";

type LegacySingleTargetRule = SegmentRule & {
  targetPin?: string | number;
  triggerState?: boolean;
  actionState?: boolean;
};

type LegacyDualTargetRule = SegmentRule & {
  targetPinHigh?: string | number;
  reqHoldHigh?: number;
  actionOnHigh?: boolean;
  actionTypeHigh?: number;
  delayHigh?: number;
  targetPinLow?: string | number;
  reqHoldLow?: number;
  actionOnLow?: boolean;
  actionTypeLow?: number;
  delayLow?: number;
};

type RawAnalogRangeAction = Omit<AnalogRangeAction, "targetPin"> & {
  targetPin: string | number;
};

type RawAnalogRangeInput = Omit<AnalogRangeRule, "targetPin" | "triggerMode" | "actionType"> & {
  targetPin?: string | number;
  triggerMode?: AnalogRangeTriggerMode | "enter" | "exit" | number;
  actionType?: RuleActionType | number;
  actionState?: boolean;
  delay?: number;
  actionOn?: boolean;
  aval?: number;
  onEnterActions?: RawAnalogRangeAction[];
  onExitActions?: RawAnalogRangeAction[];
};

type RawRuleActionInput = RuleAction & {
  requiredHoldTime?: number;
  actionState?: boolean;
  aval?: number;
};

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

/** Returns true when a rule defines at least one trigger action or enabled analog range rule. */
export function isSegmentRuleActive(rule?: SegmentRule | null): boolean {
  if (!rule) return false;

  return (
    (rule.highActions?.length ?? 0) > 0 ||
    (rule.lowActions?.length ?? 0) > 0 ||
    Boolean(rule.analogRanges?.some((range) => range.enabled !== false))
  );
}

function normalizeTriggerMode(raw: AnalogRangeTriggerMode | "enter" | "exit" | number): 0 | 1 {
  if (raw === 1 || raw === "exit") return 1;

  return 0;
}

function normalizeRuleActionType(raw?: number): RuleActionType {
  if (raw === 1 || raw === 2) return raw;

  return 0;
}

type AnalogActionMetadata = Pick<
  RuleAction,
  "analogMode" | "stepDelta" | "stepUnit" | "powerToggle" | "effectConfig"
>;

function applyAnalogActionMetadata(
  target: Partial<AnalogActionMetadata>,
  action: Partial<AnalogActionMetadata>,
  isAnalogTarget = false,
): void {
  const mode = action.analogMode;

  if (mode === undefined) return;

  if (mode === "set") {
    target.analogMode = "set";
  } else if (mode === "step") {
    target.analogMode = "step";
    target.stepDelta = isJsonNumber(action.stepDelta) ? Math.round(action.stepDelta) : 0;
    target.stepUnit = action.stepUnit === "raw" ? "raw" : "percent";
  } else if (mode === "power") {
    target.analogMode = "power";

    if (isJsonBoolean(action.powerToggle)) {
      target.powerToggle = action.powerToggle;
    }
  } else if (mode === "effect") {
    target.analogMode = "effect";
    target.effectConfig = normalizeRuleEffectConfig(action.effectConfig, isAnalogTarget);
  }
}

function normalizeGuardConditionList(
  rawConditions: readonly RuleGuardCondition[],
): RuleGuardCondition[] {
  const limit = Math.min(rawConditions.length, MAX_RULE_CONDITIONS_PER_ACTION);
  const out: RuleGuardCondition[] = [];

  for (let i = 0; i < limit; i++) {
    const clean = normalizeRuleGuardCondition(rawConditions[i]);

    if (clean) out.push(clean);
  }

  return out;
}

function normalizeAnalogRangeAction(action: RawAnalogRangeAction): AnalogRangeAction {
  const rawTarget = action.targetValue;

  const targetValue =
    rawTarget === -1
      ? -1
      : hasExplicitAnalogTargetValue(rawTarget)
        ? Math.min(MAX_ANALOG_OUTPUT_VALUE, Math.max(0, Math.round(rawTarget)))
        : null;

  const rawPin = action.targetPin;
  const targetPin = isJsonString(rawPin) ? rawPin.trim() : String(rawPin).trim();

  const normalized: AnalogRangeAction = {
    targetPin,
    actionState: hasExplicitAnalogTargetValue(targetValue)
      ? targetValue > 0
      : Boolean(action.actionState),
    targetValue,
    actionType: normalizeRuleActionType(action.actionType),
    delay: Number.isFinite(action.delay)
      ? Math.min(60, Math.max(0, Math.round(action.delay ?? 0)))
      : 0,
  };

  if (action.analogMode !== undefined) {
    applyAnalogActionMetadata(normalized, action, action.effectConfig?.effectType === "fade");
  }

  if (action.actionKind === "http") {
    normalized.actionKind = "http";
    const httpRequest = normalizeMacroHttpRequest(action.httpRequest);

    if (httpRequest) normalized.httpRequest = httpRequest;
  }

  if (action.id !== undefined) {
    normalized.id = action.id;
  }

  return normalized;
}

function normalizeAnalogRangeRule(
  raw: RawAnalogRangeInput,
  adcResolution?: number | null,
): AnalogRangeRule {
  const maxAdcValue = getAdcMaxValue(adcResolution);

  const rawMin = Number.isFinite(raw.minValue)
    ? Math.min(maxAdcValue, Math.max(0, Math.round(raw.minValue)))
    : 0;

  const rawMax = Number.isFinite(raw.maxValue)
    ? Math.min(maxAdcValue, Math.max(0, Math.round(raw.maxValue)))
    : maxAdcValue;

  const minValue = rawMin <= rawMax ? rawMin : rawMax;
  const maxValue = rawMin <= rawMax ? rawMax : rawMin;
  const maxHysteresis = maxAdcValue >> 1;

  const hysteresis = Number.isFinite(raw.hysteresis)
    ? Math.min(maxHysteresis, Math.max(0, Math.round(raw.hysteresis)))
    : 0;

  const rawTargetValue = raw.targetValue ?? raw.aval;
  const hasAnalog = hasExplicitAnalogTargetValue(rawTargetValue);

  const targetValue = hasAnalog
    ? Math.min(MAX_ANALOG_OUTPUT_VALUE, Math.max(0, Math.round(rawTargetValue)))
    : rawTargetValue === -1
      ? -1
      : undefined;

  const actionState = hasAnalog ? rawTargetValue > 0 : Boolean(raw.actionState ?? raw.actionOn);

  const delay = Number.isFinite(raw.delay)
    ? Math.min(60, Math.max(0, Math.round(raw.delay ?? 0)))
    : 0;

  const rawPin = raw.targetPin;

  const targetPin = isJsonString(rawPin)
    ? rawPin.trim()
    : rawPin !== undefined
      ? String(rawPin).trim()
      : "";

  const normalizedRange: AnalogRangeRule = {
    minValue,
    maxValue,
    hysteresis,
    triggerMode: normalizeTriggerMode(raw.triggerMode ?? 0),
    targetPin,
    actionState,
    actionType: normalizeRuleActionType(raw.actionType),
    delay,
    enabled: raw.enabled !== false,
  };

  if (raw.analogMode !== undefined) {
    applyAnalogActionMetadata(normalizedRange, raw, raw.effectConfig?.effectType === "fade");
  }

  if (Array.isArray(raw.onEnterActions)) {
    const enterLen = Math.min(raw.onEnterActions.length, MAX_ANALOG_RANGE_ACTIONS_PER_EDGE);
    const enterActions: AnalogRangeAction[] = [];

    for (let i = 0; i < enterLen; i++) {
      enterActions.push(normalizeAnalogRangeAction(raw.onEnterActions[i]));
    }

    normalizedRange.onEnterActions = enterActions;
  }

  if (Array.isArray(raw.onExitActions)) {
    const exitLen = Math.min(raw.onExitActions.length, MAX_ANALOG_RANGE_ACTIONS_PER_EDGE);
    const exitActions: AnalogRangeAction[] = [];

    for (let i = 0; i < exitLen; i++) {
      exitActions.push(normalizeAnalogRangeAction(raw.onExitActions[i]));
    }

    normalizedRange.onExitActions = exitActions;
  }

  if (targetValue !== undefined) {
    normalizedRange.targetValue = targetValue;
  }

  if (Array.isArray(raw.conditions) && raw.conditions.length > 0) {
    const normalizedConds = normalizeGuardConditionList(raw.conditions);

    if (normalizedConds.length > 0) {
      normalizedRange.conditions = normalizedConds;

      if (raw.conditionLogic === "or" && normalizedConds.length > 1) {
        normalizedRange.conditionLogic = "or";
      }
    }
  }

  return normalizedRange;
}

function normalizeRuleAction(action: RawRuleActionInput): RuleAction {
  const rawTargetValue = action.targetValue ?? action.aval;
  const rawHold = action.reqHold ?? action.requiredHoldTime ?? 0;
  const rawPin = action.targetPin;

  const targetPin = isJsonString(rawPin)
    ? rawPin.trim()
    : rawPin !== undefined
      ? String(rawPin).trim()
      : "";

  const normalizedAction: RuleAction = {
    reqHold: Number.isFinite(rawHold) ? Math.round(rawHold) : 0,
    targetPin,
    actionOn: Boolean(action.actionOn ?? action.actionState),
  };

  if (action.analogMode !== undefined) {
    applyAnalogActionMetadata(normalizedAction, action, action.effectConfig?.effectType === "fade");
  }

  if (action.actionKind === "http") {
    normalizedAction.actionKind = "http";
    const httpRequest = normalizeMacroHttpRequest(action.httpRequest);

    if (httpRequest) normalizedAction.httpRequest = httpRequest;
  }

  if (action.actionType !== undefined) normalizedAction.actionType = action.actionType;

  if (action.delay !== undefined) normalizedAction.delay = action.delay;

  if (hasExplicitAnalogTargetValue(rawTargetValue)) {
    const clampedVal = Math.min(MAX_ANALOG_OUTPUT_VALUE, Math.max(0, Math.round(rawTargetValue)));
    normalizedAction.targetValue = clampedVal;
    normalizedAction.actionOn = clampedVal > 0;
  } else if (rawTargetValue === -1) {
    normalizedAction.targetValue = -1;
  }

  if (Array.isArray(action.conditions) && action.conditions.length > 0) {
    const normalizedConds = normalizeGuardConditionList(action.conditions);

    if (normalizedConds.length > 0) {
      normalizedAction.conditions = normalizedConds;

      if (action.conditionLogic === "or" && normalizedConds.length > 1) {
        normalizedAction.conditionLogic = "or";
      }
    }
  }

  return normalizedAction;
}

/**
 * Pure normalization of legacy single-target, dual-target, and V2 digital/analog-range
 * segment rules into canonical structure without mutating the input.
 */
export function normalizeSegmentRule(
  rule?: SegmentRule | LegacySingleTargetRule | LegacyDualTargetRule,
  adcResolution?: number | null,
): SegmentRule | undefined {
  if (!rule) return undefined;

  if ("targetPin" in rule) {
    const triggerState = rule.triggerState ?? true;

    const targetPin =
      rule.targetPin !== undefined && rule.targetPin !== null ? String(rule.targetPin).trim() : "";

    return {
      highActions:
        triggerState && targetPin
          ? [
              {
                reqHold: 0,
                targetPin,
                actionOn: rule.actionState ?? true,
                actionType: 0,
                delay: 0,
              },
            ]
          : [],
      lowActions:
        !triggerState && targetPin
          ? [
              {
                reqHold: 0,
                targetPin,
                actionOn: rule.actionState ?? false,
                actionType: 0,
                delay: 0,
              },
            ]
          : [],
    };
  }

  if ("targetPinHigh" in rule || "targetPinLow" in rule) {
    const highPin =
      rule.targetPinHigh !== undefined && rule.targetPinHigh !== null
        ? String(rule.targetPinHigh).trim()
        : "";

    const lowPin =
      rule.targetPinLow !== undefined && rule.targetPinLow !== null
        ? String(rule.targetPinLow).trim()
        : "";

    return {
      highActions: highPin
        ? [
            {
              reqHold: rule.reqHoldHigh ?? 0,
              targetPin: highPin,
              actionOn: rule.actionOnHigh ?? true,
              actionType: rule.actionTypeHigh ?? 0,
              delay: rule.delayHigh ?? 0,
            },
          ]
        : [],
      lowActions: lowPin
        ? [
            {
              reqHold: rule.reqHoldLow ?? 0,
              targetPin: lowPin,
              actionOn: rule.actionOnLow ?? false,
              actionType: rule.actionTypeLow ?? 0,
              delay: rule.delayLow ?? 0,
            },
          ]
        : [],
    };
  }

  const highActions: RuleAction[] = [];

  if (rule.highActions && rule.highActions.length > 0) {
    const len = Math.min(rule.highActions.length, MAX_RULE_ACTIONS_PER_SIDE);

    for (let i = 0; i < len; i++) {
      highActions.push(normalizeRuleAction(rule.highActions[i]));
    }
  }

  const lowActions: RuleAction[] = [];

  if (rule.lowActions && rule.lowActions.length > 0) {
    const len = Math.min(rule.lowActions.length, MAX_RULE_ACTIONS_PER_SIDE);

    for (let i = 0; i < len; i++) {
      lowActions.push(normalizeRuleAction(rule.lowActions[i]));
    }
  }

  let analogRanges: AnalogRangeRule[] | undefined;

  if (Array.isArray(rule.analogRanges)) {
    const len = Math.min(rule.analogRanges.length, MAX_ANALOG_RANGE_RULES);
    analogRanges = [];

    for (let i = 0; i < len; i++) {
      analogRanges.push(normalizeAnalogRangeRule(rule.analogRanges[i], adcResolution));
    }
  }

  const normalizedRule: SegmentRule = {
    highActions,
    lowActions,
  };

  if (analogRanges !== undefined) {
    normalizedRule.analogRanges = analogRanges;
  }

  if (rule.active !== undefined || analogRanges !== undefined) {
    normalizedRule.active = isSegmentRuleActive(normalizedRule);
  }

  return normalizedRule;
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
      const candidate = isJsonString(segment.extraGroups[i]) ? segment.extraGroups[i].trim() : "";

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
        active: activeLabel || undefined,
        inactive: inactiveLabel || undefined,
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
      adcResolution: segment.adcResolution,
      adcSampleIntervalMs: segment.adcSampleIntervalMs,
      adcDeltaThreshold: segment.adcDeltaThreshold,
      adcHighThreshold: segment.adcHighThreshold,
      adcLowThreshold: segment.adcLowThreshold,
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
    dashboard_bg_color: prefs?.dashboard_bg_color,
    dark_blackness: isJsonNumber(prefs?.dark_blackness)
      ? Math.min(100, Math.max(0, Math.round(prefs.dark_blackness)))
      : 70,
    light_whiteness: isJsonNumber(prefs?.light_whiteness)
      ? Math.min(100, Math.max(0, Math.round(prefs.light_whiteness)))
      : 70,
    dashboard_bg_opacity: prefs?.dashboard_bg_opacity,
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
      actions: [{ targetPin, actionOn }],
    };
  }

  if (Array.isArray(auto.segmentConditions) && auto.segmentConditions.length > 0) {
    const normalizedSegConds: RuleGuardCondition[] = [];

    for (let i = 0; i < auto.segmentConditions.length; i++) {
      const clean = normalizeRuleGuardCondition(auto.segmentConditions[i]);

      if (clean) normalizedSegConds.push(clean);
    }

    if (normalizedSegConds.length > 0) {
      return {
        ...auto,
        segmentConditions: normalizedSegConds,
        segmentConditionLogic:
          auto.segmentConditionLogic === "or" && normalizedSegConds.length > 1 ? "or" : undefined,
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
    const normalized = normalizeSegmentRecord(srcSegments![i]);

    if (normalized.rule) {
      normalized.rule.active = isSegmentRuleActive(normalized.rule);
    }

    segmentsDefinition.push(normalized);
  }

  const srcAutos = config.automations;
  const autoLen = srcAutos ? srcAutos.length : 0;
  const automations: NonNullable<EspConfig["automations"]>[number][] = [];

  for (let i = 0; i < autoLen; i++) {
    automations.push(normalizeAutomationRecord(srcAutos![i]));
  }

  const srcMacros = config.macros;
  const macroLen = srcMacros ? srcMacros.length : 0;
  const macros: NonNullable<EspConfig["macros"]>[number][] = [];

  for (let i = 0; i < macroLen; i++) {
    macros.push(normalizeMacroRecord(srcMacros![i]));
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
    mqtt: config.mqtt,
    wifi: config.wifi,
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
    segments.push(normalizeSegmentRecord(rawSegments![i]));
  }

  const srcAutos = cfData.automations;
  const autoLen = srcAutos ? srcAutos.length : 0;
  const automations: NonNullable<EspConfig["automations"]>[number][] = [];

  for (let i = 0; i < autoLen; i++) {
    automations.push(normalizeAutomationRecord(srcAutos![i]));
  }

  const srcMacros = cfData.macros;
  const macroLen = srcMacros ? srcMacros.length : 0;
  const macros: NonNullable<EspConfig["macros"]>[number][] = [];

  for (let i = 0; i < macroLen; i++) {
    macros.push(normalizeMacroRecord(srcMacros![i]));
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
    mqtt: cfData.mqtt,
    wifi: cfData.wifi,
    worker_url: cfData.worker_url || undefined,
  };
}
