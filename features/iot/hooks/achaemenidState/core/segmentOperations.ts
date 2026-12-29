import type {
  AnalogRangeRule,
  AuxNodeConfig,
  GroupsSlice,
  HwModuleConfig,
  RuleGuardCondition,
  Segment,
  SegmentStateLabels,
} from "@/features/iot/hooks/store/types";
import { resolveSegmentGroup } from "@/features/iot/services/cloudflare/mappers";
import {
  ANALOG_INPUT_TYPE,
  type AnalogInputSegmentOptions,
  getAdcMaxValue,
  getMaxAnalogHysteresis,
  isAnalogInputType,
  isHoldRepeatTrigger,
  isReadOnlyInputSegment,
  MAX_ANALOG_RANGE_ACTIONS_PER_EDGE,
  MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS,
  MAX_ANALOG_RANGE_RULES,
  MAX_HOLD_REPEAT_INTERVAL_MS,
  MAX_RULE_ACTIONS_PER_SIDE,
  MAX_RULE_CONDITIONS_PER_ACTION,
  MIN_HOLD_REPEAT_INTERVAL_MS,
  normalizeAnalogInputConfig,
  normalizeAnalogInputInterpretation,
  RULE_TRIGGER_DOUBLE_CLICK,
} from "@/features/iot/utils/analogInput";
import {
  ANALOG_OUTPUT_TYPE,
  type AnalogSegmentOptions,
  clampAnalogValue,
  clampPwmFrequency,
  clampPwmResolution,
  getAnalogMaxDuty,
  hasExplicitAnalogTargetValue,
  isAnalogOutputType,
  MAX_ANALOG_OUTPUT_VALUE,
} from "@/features/iot/utils/analogOutput";
import { getAnalogRangeActions } from "@/features/iot/utils/analogRangeActions";
import {
  allocateNextVirtualPin,
  getAuxNodeActiveSegmentCount,
  isLocalGpioPin,
  isValidRemotePin,
  isVirtualPin,
  MAX_AUX_NODES,
  MAX_TOTAL_SEGMENTS,
} from "@/features/iot/utils/auxNodeUtils";
import { validateConditionEntry } from "@/features/iot/utils/conditionValidation";
import {
  type DigitalInputSegmentOptions,
  normalizeDigitalInputConfig,
} from "@/features/iot/utils/digitalInput";
import { normalizeMacroHttpRequest } from "@/features/iot/utils/macroActionHelpers";
import {
  EFFECT_PEAK_CURRENT,
  isLightingOutputSegment,
  isOutputSegmentType,
  MAX_EFFECT_INTERVAL_MS,
  MAX_EFFECT_REPEAT_COUNT,
  MIN_EFFECT_INTERVAL_MS,
  normalizeOutputDeviceCategory,
  type OutputDeviceCategory,
  type RuleEffectConfig,
} from "@/features/iot/utils/outputDevice";
import { validateEsp32Pin, validateManagedPin } from "@/features/iot/utils/pinValidation";
import { isJsonString } from "@/lib/json";

export interface AddSegmentInput {
  type: string;
  pin: string;
  title?: string;
  group?: string;
  mode?: "switch" | "push";
  auto_off?: number;
  icon?: string;
  groupIcon?: string;
  analogConfig?: AnalogSegmentOptions;
  analogInputConfig?: AnalogInputSegmentOptions;
  digitalInputConfig?: DigitalInputSegmentOptions;
  stateLabels?: SegmentStateLabels;
  outputCategory?: OutputDeviceCategory;
  invertOutput?: boolean;
  isVirtual?: boolean;
  nodeId?: number;
  remotePin?: number;
}

export type AddSegmentDecision =
  | { ok: false; errorMessage: string }
  | {
      ok: true;
      newSegment: Segment;
      finalGroup: string;
      nextSegments: Segment[];
      replacedPlaceholder: boolean;
    };

export function createSegmentId(randomFn: () => number = Math.random): string {
  return randomFn().toString(36).substring(2, 9);
}

/**
 * Generates deterministic pin-based IDs:
 * - `gpio_<0..39>` for local ESP32 GPIO segments
 * - `vpin_<40..127>` for virtual auxiliary-node segments
 * Falls back to random IDs otherwise.
 */
export function createHardwareSegmentId(
  pin: string | number | undefined,
  randomFn: () => number = Math.random,
): string {
  const parsed = pin !== undefined && String(pin).trim() !== "" ? Number(pin) : Number.NaN;

  if (isLocalGpioPin(parsed)) {
    return `gpio_${parsed}`;
  }

  if (isVirtualPin(parsed)) {
    return `vpin_${parsed}`;
  }

  return createSegmentId(randomFn);
}

const ANALOG_RANGE_EDGES: readonly (readonly ["enter" | "exit", string])[] = [
  ["enter", "ورود"],
  ["exit", "خروج"],
];

function findActiveSegmentByPin(
  segments: readonly Segment[],
  targetPin: string,
): Segment | undefined {
  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];

    if (
      segment &&
      segment.type !== "placeholder" &&
      (segment.pin === targetPin || segment.pin.trim() === targetPin)
    ) {
      return segment;
    }
  }

  return undefined;
}

function buildActiveSegmentPinMap(segments: readonly Segment[]): Map<string, Segment> {
  const map = new Map<string, Segment>();

  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];

    if (!segment || segment.type === "placeholder") continue;
    const pin = segment.pin.trim();

    if (!map.has(pin)) {
      map.set(pin, segment);
    }
  }

  return map;
}

function hasEnabledTimeRangeCondition(conditions?: readonly RuleGuardCondition[]): boolean {
  if (!conditions || conditions.length === 0) return false;

  for (let i = 0; i < conditions.length; i++) {
    const condition = conditions[i];

    if (condition && condition.enabled !== false && condition.parameter === "time_range") {
      return true;
    }
  }

  return false;
}

function formatRangeActionLabel(
  indexLabel: number,
  actionIndex: number,
  edgeLabel: string,
): string {
  return `بازه ${indexLabel}، عملیات ${actionIndex + 1} هنگام ${edgeLabel}`;
}

/**
 * Pure domain decision for adding or replacing a placeholder segment (local ESP32 or virtual Auxiliary ESP).
 * Enforces hardware GPIO validation, 48-segment firmware cap, auxiliary node capacity & remotePin uniqueness,
 * preserves placeholder group ownership, and formats deterministic default titles.
 */
export function planAddSegment(params: {
  input: AddSegmentInput;
  segments: readonly Segment[];
  targetPlaceholderId: string | null;
  auxNodes?: readonly AuxNodeConfig[];
  hwModules?: readonly HwModuleConfig[];
  createId?: () => string;
}): AddSegmentDecision {
  const { input, segments, targetPlaceholderId, auxNodes, hwModules, createId } = params;

  let targetPlaceholderIndex = -1;

  if (targetPlaceholderId) {
    for (let i = 0; i < segments.length; i++) {
      if (segments[i]?.id === targetPlaceholderId) {
        targetPlaceholderIndex = i;
        break;
      }
    }
  }

  const targetPlaceholder =
    targetPlaceholderIndex !== -1 ? segments[targetPlaceholderIndex] : undefined;

  const isVirtual = Boolean(input.isVirtual || targetPlaceholder?.isVirtual);
  const resolvedNodeId = input.nodeId ?? targetPlaceholder?.nodeId;

  if (input.type !== "placeholder") {
    let activeCount = 0;

    for (let i = 0; i < segments.length; i++) {
      if (segments[i]?.type !== "placeholder") activeCount++;
    }

    if (activeCount >= MAX_TOTAL_SEGMENTS) {
      return {
        ok: false,
        errorMessage: `حداکثر ${MAX_TOTAL_SEGMENTS} قطعه فعال (محلی + مجازی) در برد مرکزی پشتیبانی می‌شود.`,
      };
    }
  }

  let finalPin = input.pin.trim();
  let resolvedRemotePin: number | undefined;
  let ownerNode: AuxNodeConfig | undefined;

  if (isVirtual && input.type !== "placeholder") {
    if (
      resolvedNodeId === undefined ||
      !Number.isInteger(resolvedNodeId) ||
      resolvedNodeId < 1 ||
      resolvedNodeId > MAX_AUX_NODES
    ) {
      return { ok: false, errorMessage: "برد کمکی معتبر انتخاب نشده است." };
    }

    if (auxNodes) {
      for (let i = 0; i < auxNodes.length; i++) {
        const candidate = auxNodes[i];
        if (candidate && candidate.nodeId === resolvedNodeId) {
          ownerNode = candidate;
          break;
        }
      }

      if (!ownerNode) {
        return { ok: false, errorMessage: "برد کمکی انتخاب‌شده در لیست بردها پیدا نشد." };
      }

      const nodeActiveCount = getAuxNodeActiveSegmentCount(segments, ownerNode.nodeId);

      if (nodeActiveCount >= ownerNode.pinCapacity) {
        return {
          ok: false,
          errorMessage: `ظرفیت پایه‌های برد «${ownerNode.name}» (${ownerNode.pinCapacity} پایه) تکمیل شده است.`,
        };
      }
    }

    const parsedRemotePin =
      input.remotePin !== undefined
        ? Number(input.remotePin)
        : finalPin !== ""
          ? Number(finalPin)
          : Number.NaN;

    if (!isValidRemotePin(parsedRemotePin)) {
      return {
        ok: false,
        errorMessage: "شماره پایه روی برد کمکی (Remote GPIO) باید عددی صحیح بین 0 تا 39 باشد.",
      };
    }

    resolvedRemotePin = parsedRemotePin;

    const explicitVirtualPin = finalPin !== "" ? Number(finalPin) : Number.NaN;
    const checkExplicitVirtualPin = isVirtualPin(explicitVirtualPin);
    let explicitVirtualPinTaken = false;

    for (let i = 0; i < segments.length; i++) {
      const s = segments[i];

      if (!s || s.type === "placeholder") continue;

      if (s.isVirtual && s.nodeId === resolvedNodeId && s.remotePin === resolvedRemotePin) {
        return {
          ok: false,
          errorMessage: `پایه GPIO ${resolvedRemotePin} روی این برد کمکی قبلاً تخصیص داده شده است.`,
        };
      }

      if (
        checkExplicitVirtualPin &&
        !explicitVirtualPinTaken &&
        Number(s.pin) === explicitVirtualPin
      ) {
        explicitVirtualPinTaken = true;
      }
    }

    const allocatedVirtualPin =
      checkExplicitVirtualPin && !explicitVirtualPinTaken
        ? explicitVirtualPin
        : allocateNextVirtualPin(segments);

    if (allocatedVirtualPin === null) {
      return {
        ok: false,
        errorMessage: "ظرفیت پایه‌های مجازی (vPin 40 تا 127) تکمیل شده است.",
      };
    }

    finalPin = String(allocatedVirtualPin);
  } else if (finalPin && input.type !== "placeholder") {
    const validation = validateEsp32Pin(finalPin, input.type);

    if (!validation.isValid) {
      return { ok: false, errorMessage: validation.message };
    }

    const numericPin = Number(finalPin);

    if (hwModules && Number.isInteger(numericPin)) {
      const ownerMod = hwModules.find(
        (m) =>
          m.pins.data === numericPin || m.pins.clock === numericPin || m.pins.latch === numericPin,
      );

      if (ownerMod) {
        return {
          ok: false,
          errorMessage: `پایه GPIO ${numericPin} توسط ماژول آماده «${ownerMod.title}» اشغال شده است.`,
        };
      }
    }
  }

  const finalGroup = ownerNode?.groupName || resolveSegmentGroup(input.group);
  const isAnalogOutput = isAnalogOutputType(input.type);
  const isAnalogInput = isAnalogInputType(input.type);

  const analogResolution = isAnalogOutput
    ? clampPwmResolution(input.analogConfig?.pwmResolution)
    : undefined;

  const analogFrequency = isAnalogOutput
    ? clampPwmFrequency(input.analogConfig?.pwmFrequency)
    : undefined;

  const analogInitialValue = isAnalogOutput
    ? clampAnalogValue(input.analogConfig?.initialValue ?? 0, analogResolution)
    : undefined;

  const adcConfig = isAnalogInput ? normalizeAnalogInputConfig(input.analogInputConfig) : undefined;

  const resolvedId = createId
    ? createId()
    : input.type === "placeholder"
      ? createSegmentId()
      : createHardwareSegmentId(finalPin);

  const displayPinForTitle =
    isVirtual && resolvedRemotePin !== undefined
      ? `Remote GPIO ${resolvedRemotePin}`
      : `GPIO ${finalPin}`;

  const newSegment: Segment = {
    id: resolvedId,
    type: isAnalogOutput ? ANALOG_OUTPUT_TYPE : isAnalogInput ? ANALOG_INPUT_TYPE : input.type,
    pin: finalPin,
    title:
      input.title ||
      (isAnalogOutput
        ? `خروجی آنالوگ (${displayPinForTitle})`
        : isAnalogInput
          ? `ورودی آنالوگ (${displayPinForTitle})`
          : input.type === "input"
            ? `ورودی دیجیتال (${displayPinForTitle})`
            : `کنترل پایه دیجیتال (${displayPinForTitle})`),
    group: finalGroup,
    mode: isAnalogOutput || isAnalogInput ? "switch" : input.mode || "switch",
    auto_off: isAnalogInput ? 0 : input.auto_off || 0,
    ...(input.icon !== undefined ? { icon: input.icon } : {}),
  };

  const activeLabel = input.stateLabels?.active?.trim().slice(0, 24);
  const inactiveLabel = input.stateLabels?.inactive?.trim().slice(0, 24);

  if (activeLabel || inactiveLabel) {
    newSegment.stateLabels = {
      ...(activeLabel ? { active: activeLabel } : {}),
      ...(inactiveLabel ? { inactive: inactiveLabel } : {}),
    };
  }

  if (isVirtual && resolvedNodeId !== undefined) {
    newSegment.isVirtual = true;
    newSegment.nodeId = resolvedNodeId;

    if (resolvedRemotePin !== undefined) {
      newSegment.remotePin = resolvedRemotePin;
    }
  }

  if (isAnalogOutput && analogResolution !== undefined && analogFrequency !== undefined) {
    newSegment.pwmResolution = analogResolution;
    newSegment.pwmFrequency = analogFrequency;
    newSegment.analogValue = analogInitialValue ?? 0;
    newSegment.lastNonZeroValue =
      analogInitialValue && analogInitialValue > 0
        ? analogInitialValue
        : getAnalogMaxDuty(analogResolution);
    newSegment.state = Boolean(analogInitialValue && analogInitialValue > 0);
  }

  if (input.type === "input") {
    const digitalConfig = normalizeDigitalInputConfig(
      input.digitalInputConfig?.source,
      input.digitalInputConfig?.sensorModel,
    );

    newSegment.digitalInputSource = digitalConfig.source;

    if (digitalConfig.sensorModel) newSegment.digitalSensorModel = digitalConfig.sensorModel;
  }

  if (isAnalogInput && adcConfig) {
    newSegment.analogInputSource = input.analogInputConfig?.source ?? "sensor";
    newSegment.adcResolution = adcConfig.adcResolution;
    newSegment.adcSampleIntervalMs = adcConfig.adcSampleIntervalMs;
    newSegment.adcDeltaThreshold = adcConfig.adcDeltaThreshold;
    newSegment.adcHighThreshold = adcConfig.adcHighThreshold;
    newSegment.adcLowThreshold = adcConfig.adcLowThreshold;
    newSegment.analogInterpretation = normalizeAnalogInputInterpretation(
      input.analogInputConfig?.interpretation,
      input.analogInputConfig?.source ?? "sensor",
      adcConfig.adcResolution,
    );
    newSegment.analogValue = 0;
    newSegment.state = false;
  }

  if (input.invertOutput === true && isOutputSegmentType(input.type)) {
    newSegment.invertOutput = true;
  }

  const resolvedCategory = isOutputSegmentType(input.type)
    ? normalizeOutputDeviceCategory(input.outputCategory)
    : undefined;

  if (resolvedCategory !== undefined) {
    newSegment.outputCategory = resolvedCategory;
  }

  const nextSegments = segments.slice();
  let replacedPlaceholder = false;

  if (targetPlaceholderIndex !== -1 && nextSegments[targetPlaceholderIndex]) {
    newSegment.group =
      ownerNode?.groupName || resolveSegmentGroup(nextSegments[targetPlaceholderIndex]!.group);
    nextSegments[targetPlaceholderIndex] = newSegment;
    replacedPlaceholder = true;
  } else {
    nextSegments.push(newSegment);
  }

  return {
    ok: true,
    newSegment,
    finalGroup: newSegment.group,
    nextSegments,
    replacedPlaceholder,
  };
}

export function planGroupConfigRegistration(
  prev: GroupsSlice["groupConfigs"],
  finalGroup: string,
  groupIcon?: string,
): GroupsSlice["groupConfigs"] {
  const current = prev[finalGroup] || { maxCols: 3 };

  if (groupIcon && !("icon" in current && current.icon)) {
    return { ...prev, [finalGroup]: { ...current, icon: groupIcon } };
  }

  if (!prev[finalGroup]) {
    return { ...prev, [finalGroup]: current };
  }

  return prev;
}

export function planGroupOrderRegistration(prev: readonly string[], finalGroup: string): string[] {
  return prev.includes(finalGroup) ? [...prev] : [...prev, finalGroup];
}

export interface RemoveGroupPlan {
  nextGroupsOrder: string[];
  nextSegments: Segment[];
}

export function planRemoveGroup(params: {
  groupsOrder: readonly string[];
  segments: readonly Segment[];
  groupId: string;
}): RemoveGroupPlan {
  const nextSegments: Segment[] = [];

  for (let i = 0; i < params.segments.length; i++) {
    const s = params.segments[i];

    if (!s || resolveSegmentGroup(s.group) === params.groupId) continue;

    if (Array.isArray(s.extraGroups) && s.extraGroups.includes(params.groupId)) {
      nextSegments.push({
        ...s,
        extraGroups: s.extraGroups.filter((g) => g !== params.groupId),
      });
    } else {
      nextSegments.push(s);
    }
  }

  return {
    nextGroupsOrder: params.groupsOrder.filter((g) => g !== params.groupId),
    nextSegments,
  };
}

function validateEffectConfigField(
  effectConfig: RuleEffectConfig | undefined,
  label: string,
): string | null {
  if (!effectConfig) return null;

  if (
    !Number.isInteger(effectConfig.intervalMs) ||
    effectConfig.intervalMs < MIN_EFFECT_INTERVAL_MS ||
    effectConfig.intervalMs > MAX_EFFECT_INTERVAL_MS
  ) {
    return `${label}: سرعت تغییر افکت باید بین ${MIN_EFFECT_INTERVAL_MS} تا ${MAX_EFFECT_INTERVAL_MS} میلی‌ثانیه باشد.`;
  }

  if (
    !Number.isInteger(effectConfig.repeatCount) ||
    effectConfig.repeatCount < 0 ||
    effectConfig.repeatCount > MAX_EFFECT_REPEAT_COUNT
  ) {
    return `${label}: تعداد تکرار افکت باید بین 0 تا ${MAX_EFFECT_REPEAT_COUNT} باشد.`;
  }

  if (
    effectConfig.effectType === "fade" &&
    effectConfig.maxPercent !== EFFECT_PEAK_CURRENT &&
    effectConfig.minPercent >= effectConfig.maxPercent
  ) {
    return `${label}: حداقل روشنایی افکت فید باید کمتر از حداکثر آن باشد.`;
  }

  return null;
}

export function validateRuleActionList(
  actions?: Array<{
    targetPin: string;
    reqHold?: number;
    actionType?: number;
    delay?: number;
    periodicIntervalSec?: number;
    targetValue?: number | null;
    analogMode?: "set" | "step" | "power" | "effect";
    stepDelta?: number;
    stepUnit?: "percent" | "raw";
    powerToggle?: boolean;
    effectConfig?: RuleEffectConfig;
    actionKind?: "segment" | "http" | "notify";
    httpRequest?: import("@/features/iot/services/config/types").MacroHttpRequestConfig;
    notifyMessage?: string;
    notifyTone?: "info" | "success" | "warning" | "error";
    conditions?: RuleGuardCondition[];
  }>,
  segments?: readonly Segment[],
  inputPin?: string,
): string | null {
  if (!actions || actions.length === 0) return null;

  if (actions.length > MAX_RULE_ACTIONS_PER_SIDE) {
    return `هر حالت حداکثر می‌تواند ${MAX_RULE_ACTIONS_PER_SIDE} عملیات داشته باشد.`;
  }

  const segmentMap =
    segments && segments.length > 0 && actions.length >= 6
      ? buildActiveSegmentPinMap(segments)
      : null;

  for (let i = 0; i < actions.length; i++) {
    const action = actions[i];
    if (!action) continue;
    const conditions = action.conditions;

    const needsWorker = action.actionKind === "http" || hasEnabledTimeRangeCondition(conditions);

    if (action.actionKind === "http") {
      const request = normalizeMacroHttpRequest(action.httpRequest);
      let validUrl = false;

      try {
        const parsed = new URL(request?.url ?? "");
        validUrl =
          (parsed.protocol === "http:" || parsed.protocol === "https:") &&
          parsed.hostname.length > 0;
      } catch {
        validUrl = false;
      }

      if (!request || !validUrl) return `عملیات ${i + 1}: نشانی HTTP/HTTPS معتبر وارد کن.`;

      if ((action.reqHold ?? 0) !== 0 || (action.actionType ?? 0) !== 0) {
        return `عملیات ${i + 1}: درخواست HTTP روی Worker فقط به‌صورت فوری اجرا می‌شود.`;
      }

      if ((conditions?.length ?? 0) > MAX_RULE_CONDITIONS_PER_ACTION) {
        return `عملیات ${i + 1}: تعداد شرط‌ها بیش از حد مجاز است.`;
      }

      if (segments && conditions && conditions.length > 0) {
        const label = `عملیات ${i + 1}`;

        for (let c = 0; c < conditions.length; c++) {
          const condition = conditions[c];

          if (!condition || condition.enabled === false || condition.parameter === "time_range") continue;

          const error = validateConditionEntry(condition, label, segments, inputPin);

          if (error) return error;
        }
      }

      continue;
    }

    if (action.actionKind === "notify") {
      const msg = isJsonString(action.notifyMessage) ? action.notifyMessage.trim() : "";

      if (!msg) return `عملیات ${i + 1}: متن پیام اعلان را وارد کن.`;

      if (msg.length > 200) return `عملیات ${i + 1}: متن پیام اعلان حداکثر 200 کاراکتر باشد.`;

      const notifyActionType = action.actionType ?? 0;

      if (
        notifyActionType !== 0 &&
        notifyActionType !== 1 &&
        notifyActionType !== 2 &&
        notifyActionType !== 3
      ) {
        return `عملیات ${i + 1}: نوع زمان‌بندی اعلان معتبر نیست.`;
      }

      if (notifyActionType === 3) {
        const interval = action.periodicIntervalSec ?? 1;
        const total = action.delay ?? 10;

        if (!Number.isInteger(interval) || interval < 1 || interval > 3600) {
          return `عملیات ${i + 1}: فاصله تکرار باید بین 1 تا 3600 ثانیه باشد.`;
        }

        if (!Number.isInteger(total) || total < interval || total > 3600) {
          return `عملیات ${i + 1}: مدت کل تکرار باید حداقل برابر فاصله تکرار و حداکثر 3600 ثانیه باشد.`;
        }
      } else if (
        notifyActionType > 0 &&
        (action.delay === undefined ||
          !Number.isInteger(action.delay) ||
          action.delay < 1 ||
          action.delay > 60)
      ) {
        return `عملیات ${i + 1}: زمان اعلان برای حالت تأخیر/مدت‌دار باید بین 1 تا 60 ثانیه باشد.`;
      }

      if (Array.isArray(conditions) && conditions.length > MAX_RULE_CONDITIONS_PER_ACTION) {
        return `عملیات ${i + 1}: حداکثر ${MAX_RULE_CONDITIONS_PER_ACTION} شرط برای هر عملیات مجاز است.`;
      }

      if (segments && conditions && conditions.length > 0) {
        const label = `عملیات ${i + 1}`;

        for (let c = 0; c < conditions.length; c++) {
          const cond = conditions[c];
          if (!cond) continue;
          const condErr = validateConditionEntry(
            cond,
            `${label} (شرط ${c + 1})`,
            segments,
            inputPin,
          );

          if (condErr) return condErr;
        }
      }

      continue;
    }

    const targetPin = action.targetPin.trim();

    if (!targetPin) return "برای هر عملیات باید پایه خروجی مقصد انتخاب شود.";

    const actionType = action.actionType ?? 0;
    const reqHold = action.reqHold ?? 0;

    if (needsWorker && (reqHold !== 0 || actionType !== 0 || action.analogMode === "effect")) {
      return `عملیات ${i + 1}: اجرای ابری فقط از عملیات فوری GPIO/PWM پشتیبانی می‌کند؛ تأخیر، مدت‌دار و افکت مستقل را حذف کن.`;
    }

    const matchedSeg = segmentMap
      ? segmentMap.get(targetPin)
      : segments
        ? findActiveSegmentByPin(segments, targetPin)
        : undefined;

    if (isReadOnlyInputSegment(matchedSeg)) {
      return `پایه GPIO ${targetPin} به‌عنوان ورودی تعریف شده و نمی‌تواند هدف خروجی باشد.`;
    }

    const analogMode = action.analogMode;

    if (segments && analogMode === "effect" && !isLightingOutputSegment(matchedSeg)) {
      return `افکت مستقل فقط برای خروجی‌های تجهیزات روشنایی مجاز است (GPIO ${targetPin}).`;
    }

    if (analogMode === "effect") {
      const fxErr = validateEffectConfigField(action.effectConfig, `عملیات ${i + 1}`);

      if (fxErr) return fxErr;
    }

    const isAnalogTarget = isAnalogOutputType(matchedSeg?.type);
    const isPeriodicDigitalToggle =
      actionType === 3 && !isAnalogTarget && action.powerToggle === true;

    if (
      segments &&
      (analogMode === "step" ||
        analogMode === "power" ||
        (action.powerToggle === true && !isPeriodicDigitalToggle)) &&
      !isAnalogTarget
    ) {
      return `عملیات آنالوگ فقط برای خروجی PWM مجاز است (GPIO ${targetPin}).`;
    }

    if (action.powerToggle === true && analogMode !== "power" && !isPeriodicDigitalToggle) {
      return "قابلیت Toggle فقط در حالت روشن/خاموش آنالوگ یا تایمر دوره‌ای داشبورد مجاز است.";
    }

    const validation = validateManagedPin(targetPin, isAnalogTarget ? "analog_output" : "output");

    if (!validation.isValid) return validation.message;

    const isRepeat = isHoldRepeatTrigger(action.reqHold);

    if (
      action.reqHold !== undefined &&
      action.reqHold !== RULE_TRIGGER_DOUBLE_CLICK &&
      action.reqHold !== 0 &&
      action.reqHold !== 3 &&
      action.reqHold !== 5 &&
      action.reqHold !== 10 &&
      !isRepeat
    ) {
      return `شرط فعال‌سازی باید دابل کلیک، نگه‌داشتن 0، 3، 5 یا 10 ثانیه یا تکرار پیوسته (${MIN_HOLD_REPEAT_INTERVAL_MS} تا ${MAX_HOLD_REPEAT_INTERVAL_MS} میلی‌ثانیه) باشد.`;
    }

    if (isRepeat && actionType !== 0) {
      return `عملیات ${i + 1}: در حالت تکرار پیوسته حین نگه‌داشتن فقط زمان‌بندی فوری مجاز است.`;
    }

    if (
      action.actionType !== undefined &&
      action.actionType !== 0 &&
      action.actionType !== 1 &&
      action.actionType !== 2 &&
      action.actionType !== 3
    ) {
      return "نوع عملیات انتخاب‌شده معتبر نیست.";
    }

    if (actionType === 3) {
      const interval = action.periodicIntervalSec ?? 1;
      const total = action.delay ?? 10;

      if (!Number.isInteger(interval) || interval < 1 || interval > 3600) {
        return `عملیات ${i + 1}: فاصله تکرار تایمر دوره‌ای باید بین 1 تا 3600 ثانیه باشد.`;
      }

      if (!Number.isInteger(total) || total < interval || total > 3600) {
        return `عملیات ${i + 1}: مدت کل تایمر دوره‌ای باید حداقل برابر فاصله تکرار و حداکثر 3600 ثانیه باشد.`;
      }
    } else if (
      action.delay !== undefined &&
      (!Number.isInteger(action.delay) ||
        action.delay < 0 ||
        action.delay > 60 ||
        (actionType > 0 && action.delay < 1))
    ) {
      return actionType > 0
        ? "زمان عملیات برای حالت تأخیر/مدت‌دار باید بین 1 تا 60 ثانیه باشد."
        : "تأخیر عملیات باید بین 0 تا 60 ثانیه باشد.";
    }

    if (actionType > 0 && actionType !== 3 && action.delay === undefined) {
      return "زمان عملیات برای حالت تأخیر/مدت‌دار باید بین 1 تا 60 ثانیه باشد.";
    }

    if (
      hasExplicitAnalogTargetValue(action.targetValue) &&
      (!Number.isInteger(action.targetValue) ||
        action.targetValue < 0 ||
        action.targetValue > MAX_ANALOG_OUTPUT_VALUE)
    ) {
      return "مقدار دقیق PWM باید عددی صحیح بین 0 تا 4095 باشد.";
    }

    if (analogMode === "step") {
      const bound =
        action.stepUnit === "raw"
          ? matchedSeg?.pwmResolution
            ? getAnalogMaxDuty(matchedSeg.pwmResolution)
            : MAX_ANALOG_OUTPUT_VALUE
          : 100;

      if (
        !Number.isInteger(action.stepDelta) ||
        action.stepDelta === 0 ||
        Math.abs(action.stepDelta!) > bound
      ) {
        return `گام تغییر PWM باید عددی غیرصفر و بین -${bound} تا +${bound} باشد.`;
      }
    }

    if (Array.isArray(conditions) && conditions.length > 0) {
      if (conditions.length > MAX_RULE_CONDITIONS_PER_ACTION) {
        return `عملیات ${i + 1}: حداکثر ${MAX_RULE_CONDITIONS_PER_ACTION} شرط برای هر عملیات مجاز است.`;
      }

      if (segments) {
        for (let c = 0; c < conditions.length; c++) {
          const cond = conditions[c];
          if (!cond) continue;
          const condErr = validateConditionEntry(
            cond,
            `عملیات ${i + 1} (شرط ${c + 1})`,
            segments,
            inputPin,
          );

          if (condErr) return condErr;
        }
      }
    }
  }

  return null;
}

/** Validate each ordered action batch for both edges of every ADC range. */
export function validateAnalogRangeRuleList(
  ranges: readonly AnalogRangeRule[] | undefined,
  inputPin: string,
  adcResolution?: number | null,
  segments?: readonly Segment[],
): string | null {
  if (!ranges || ranges.length === 0) return null;

  if (ranges.length > MAX_ANALOG_RANGE_RULES) {
    return `حداکثر ${MAX_ANALOG_RANGE_RULES} بازه شرط برای هر ورودی آنالوگ مجاز است.`;
  }

  const maxAdcValue = getAdcMaxValue(adcResolution);
  const maxHysteresis = getMaxAnalogHysteresis(adcResolution);
  const normalizedInputPin = inputPin.trim();

  const segmentMap =
    segments && segments.length > 0 && ranges.length > 2
      ? buildActiveSegmentPinMap(segments)
      : null;

  for (let i = 0; i < ranges.length; i++) {
    const range = ranges[i];
    if (!range) continue;
    const indexLabel = i + 1;

    if (
      !Number.isInteger(range.minValue) ||
      !Number.isInteger(range.maxValue) ||
      range.minValue < 0 ||
      range.maxValue > maxAdcValue ||
      range.minValue > range.maxValue
    ) {
      return `بازه ${indexLabel}: حداقل و حداکثر باید بین 0 تا ${maxAdcValue} باشد و حداقل از حداکثر بیشتر نباشد.`;
    }

    if (
      !Number.isInteger(range.hysteresis) ||
      range.hysteresis < 0 ||
      range.hysteresis > maxHysteresis
    ) {
      return `بازه ${indexLabel}: مقدار هیسترزیس باید بین 0 تا ${maxHysteresis} باشد.`;
    }

    const hasTimeGuard = hasEnabledTimeRangeCondition(range.conditions);

    for (let edgeIdx = 0; edgeIdx < 2; edgeIdx++) {
      const edgeEntry = ANALOG_RANGE_EDGES[edgeIdx];
      if (!edgeEntry) continue;
      const edge = edgeEntry[0];
      const label = edgeEntry[1];
      const actions = getAnalogRangeActions(range, edge);

      if (actions.length > MAX_ANALOG_RANGE_ACTIONS_PER_EDGE) {
        return `بازه ${indexLabel}، هنگام ${label}: حداکثر ${MAX_ANALOG_RANGE_ACTIONS_PER_EDGE} عملیات مجاز است.`;
      }

      for (let actionIndex = 0; actionIndex < actions.length; actionIndex++) {
        const action = actions[actionIndex];
        if (!action) continue;

        if (action.actionKind === "http") {
          const request = normalizeMacroHttpRequest(action.httpRequest);
          let validUrl = false;

          try {
            const parsed = new URL(request?.url ?? "");
            validUrl =
              (parsed.protocol === "http:" || parsed.protocol === "https:") &&
              parsed.hostname.length > 0;
          } catch {
            validUrl = false;
          }

          if (!request || !validUrl) {
            return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: نشانی HTTP/HTTPS معتبر وارد کن.`;
          }

          if ((action.actionType ?? 0) !== 0) {
            return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: درخواست HTTP در قوانین ورودی فقط فوری اجرا می‌شود.`;
          }

          continue;
        }

        if (action.actionKind === "notify") {
          const msg = isJsonString(action.notifyMessage) ? action.notifyMessage.trim() : "";

          if (!msg) {
            return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: متن پیام اعلان را وارد کن.`;
          }

          if (msg.length > 200) {
            return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: متن پیام اعلان حداکثر 200 کاراکتر باشد.`;
          }

          const notifyActionType = action.actionType ?? 0;

          if (
            notifyActionType !== 0 &&
            notifyActionType !== 1 &&
            notifyActionType !== 2 &&
            notifyActionType !== 3
          ) {
            return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: نوع زمان‌بندی اعلان معتبر نیست.`;
          }

          if (notifyActionType === 3) {
            const interval = action.periodicIntervalSec ?? 1;
            const total = action.delay ?? 10;

            if (!Number.isInteger(interval) || interval < 1 || interval > 3600) {
              return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: فاصله تکرار باید بین 1 تا 3600 ثانیه باشد.`;
            }

            if (!Number.isInteger(total) || total < interval || total > 3600) {
              return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: مدت کل تکرار باید حداقل برابر فاصله تکرار و حداکثر 3600 ثانیه باشد.`;
            }
          }

          continue;
        }

        const actionType = action.actionType ?? 0;

        if (hasTimeGuard && (actionType !== 0 || action.analogMode === "effect")) {
          return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: در شرط زمانی ابری فقط عملیات فوری GPIO/PWM پشتیبانی می‌شود؛ تأخیر و افکت مستقل مجاز نیست.`;
        }

        const rawTargetPin = action.targetPin;

        const targetPin = isJsonString(rawTargetPin)
          ? rawTargetPin.trim()
          : String(rawTargetPin ?? "").trim();

        if (!targetPin) {
          return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: باید یک خروجی هدف انتخاب شود.`;
        }

        if (targetPin === normalizedInputPin) {
          return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: خروجی هدف نمی‌تواند همان پایه ورودی (GPIO ${normalizedInputPin}) باشد.`;
        }

        const matchedSeg = segmentMap
          ? segmentMap.get(targetPin)
          : segments
            ? findActiveSegmentByPin(segments, targetPin)
            : undefined;

        if (isReadOnlyInputSegment(matchedSeg)) {
          return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: پایه GPIO ${targetPin} ورودی است و نمی‌تواند خروجی هدف باشد.`;
        }

        if (segments && !matchedSeg) {
          return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: خروجی هدف با GPIO ${targetPin} در لیست قطعات پیدا نشد.`;
        }

        const isAnalogTarget = isAnalogOutputType(matchedSeg?.type);

        const pinValidation = validateManagedPin(
          targetPin,
          isAnalogTarget ? "analog_output" : "output",
        );

        if (!pinValidation.isValid) {
          return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: ${pinValidation.message}`;
        }

        const hasPwmValue = hasExplicitAnalogTargetValue(action.targetValue);

        // Digital outputs use actionState; only infer the legacy PWM power mode for PWM targets.
        const analogMode =
          action.analogMode ?? (hasPwmValue ? "set" : isAnalogTarget ? "power" : undefined);

        if (isAnalogTarget && analogMode === "set" && !hasPwmValue) {
          return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: برای حالت مقدار دقیق باید مقدار PWM مشخص شود.`;
        }

        if (segments && analogMode === "effect" && !isLightingOutputSegment(matchedSeg)) {
          return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: افکت مستقل فقط برای تجهیزات روشنایی مجاز است.`;
        }

        if (analogMode === "effect") {
          const fxErr = validateEffectConfigField(
            action.effectConfig,
            formatRangeActionLabel(indexLabel, actionIndex, label),
          );

          if (fxErr) return fxErr;
        }

        if (!isAnalogTarget && (hasPwmValue || analogMode === "step" || analogMode === "power")) {
          return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: عملیات آنالوگ فقط برای خروجی PWM مجاز است.`;
        }

        if (analogMode === "step") {
          const stepBound =
            action.stepUnit === "raw"
              ? matchedSeg?.pwmResolution
                ? getAnalogMaxDuty(matchedSeg.pwmResolution)
                : MAX_ANALOG_OUTPUT_VALUE
              : 100;

          if (
            !Number.isInteger(action.stepDelta) ||
            action.stepDelta === 0 ||
            Math.abs(action.stepDelta!) > stepBound
          ) {
            return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: گام تغییر باید عددی غیرصفر و بین -${stepBound} تا +${stepBound} باشد.`;
          }
        }

        const delay = action.delay ?? 0;

        if (actionType !== 0 && actionType !== 1 && actionType !== 2 && actionType !== 3) {
          return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: نوع عملیات معتبر نیست.`;
        }

        if (actionType === 3) {
          const interval = action.periodicIntervalSec ?? 1;
          const total = action.delay ?? 10;

          if (!Number.isInteger(interval) || interval < 1 || interval > 3600) {
            return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: فاصله تکرار تایمر دوره‌ای باید بین 1 تا 3600 ثانیه باشد.`;
          }

          if (!Number.isInteger(total) || total < interval || total > 3600) {
            return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: مدت کل تایمر دوره‌ای باید حداقل برابر فاصله تکرار و حداکثر 3600 ثانیه باشد.`;
          }
        } else if (
          !Number.isInteger(delay) ||
          delay < 0 ||
          delay > 60 ||
          (actionType > 0 && delay < 1)
        ) {
          return actionType > 0
            ? `${formatRangeActionLabel(indexLabel, actionIndex, label)}: زمان عملیات برای حالت تأخیر/مدت‌دار باید بین 1 تا 60 ثانیه باشد.`
            : `${formatRangeActionLabel(indexLabel, actionIndex, label)}: تأخیر باید بین 0 تا 60 ثانیه باشد.`;
        }

        if (hasPwmValue) {
          const targetMax = matchedSeg?.pwmResolution
            ? getAnalogMaxDuty(matchedSeg.pwmResolution)
            : MAX_ANALOG_OUTPUT_VALUE;

          if (
            !Number.isInteger(action.targetValue) ||
            action.targetValue! < 0 ||
            action.targetValue! > targetMax
          ) {
            return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: مقدار دقیق PWM باید بین 0 تا ${targetMax} باشد.`;
          }
        }
      }
    }

    if (Array.isArray(range.proportionalActions) && range.proportionalActions.length > 0) {
      if (range.proportionalActions.length > MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS) {
        return `بازه ${indexLabel}، نسبت و تناسب: حداکثر ${MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS} خروجی مجاز است.`;
      }

      if (hasTimeGuard) {
        return `بازه ${indexLabel}، نسبت و تناسب: در عملیات پیوسته نسبت و تناسب، شرط زمانی ابری مجاز نیست.`;
      }

      for (let propIndex = 0; propIndex < range.proportionalActions.length; propIndex++) {
        const prop = range.proportionalActions[propIndex];
        if (!prop) continue;
        const propLabel = `بازه ${indexLabel}، نسبت و تناسب ${propIndex + 1}`;
        const targetPin = String(prop.targetPin ?? "").trim();

        if (!targetPin) {
          return `${propLabel}: باید یک خروجی آنالوگ (PWM) انتخاب شود.`;
        }

        if (targetPin === normalizedInputPin) {
          return `${propLabel}: خروجی هدف نمی‌تواند همان پایه ورودی باشد.`;
        }

        const matchedSeg = segmentMap
          ? segmentMap.get(targetPin)
          : segments
            ? findActiveSegmentByPin(segments, targetPin)
            : undefined;

        if (segments && !matchedSeg) {
          return `${propLabel}: خروجی هدف با GPIO ${targetPin} در لیست قطعات پیدا نشد.`;
        }

        if (matchedSeg && !isAnalogOutputType(matchedSeg.type)) {
          return `${propLabel}: عملیات نسبت و تناسب فقط برای خروجی آنالوگ (PWM) مجاز است.`;
        }

        const pinValidation = validateManagedPin(targetPin, "analog_output");

        if (!pinValidation.isValid) {
          return `${propLabel}: ${pinValidation.message}`;
        }

        const maxBound =
          prop.unit === "raw"
            ? matchedSeg?.pwmResolution
              ? getAnalogMaxDuty(matchedSeg.pwmResolution)
              : MAX_ANALOG_OUTPUT_VALUE
            : 100;

        if (
          !Number.isInteger(prop.outMin) ||
          !Number.isInteger(prop.outMax) ||
          prop.outMin < 0 ||
          prop.outMin > maxBound ||
          prop.outMax < 0 ||
          prop.outMax > maxBound
        ) {
          return `${propLabel}: حداقل و حداکثر خروجی باید بین 0 تا ${maxBound} باشد.`;
        }
      }
    }

    if (Array.isArray(range.conditions) && range.conditions.length > 0) {
      if (range.conditions.length > MAX_RULE_CONDITIONS_PER_ACTION) {
        return `بازه ${indexLabel}: حداکثر ${MAX_RULE_CONDITIONS_PER_ACTION} شرط برای هر بازه مجاز است.`;
      }

      if (segments) {
        for (let conditionIndex = 0; conditionIndex < range.conditions.length; conditionIndex++) {
          const cond = range.conditions[conditionIndex];
          if (!cond) continue;
          const condErr = validateConditionEntry(
            cond,
            `بازه ${indexLabel} (شرط ${conditionIndex + 1})`,
            segments,
            normalizedInputPin,
          );

          if (condErr) return condErr;
        }
      }
    }
  }

  return null;
}
