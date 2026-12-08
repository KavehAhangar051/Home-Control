import type {
  AnalogRangeRule,
  AuxNodeConfig,
  GroupsSlice,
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
  isReadOnlyInputSegment,
  MAX_ANALOG_RANGE_RULES,
  MAX_ANALOG_RANGE_ACTIONS_PER_EDGE,
  MAX_RULE_ACTIONS_PER_SIDE,
  MAX_RULE_CONDITIONS_PER_ACTION,
  normalizeAnalogInputConfig,
  normalizeAnalogInputInterpretation,
  RULE_TRIGGER_DOUBLE_CLICK,
} from "@/features/iot/utils/analogInput";
import {
  normalizeDigitalInputConfig,
  type DigitalInputSegmentOptions,
} from "@/features/iot/utils/digitalInput";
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
import { validateEsp32Pin, validateManagedPin } from "@/features/iot/utils/pinValidation";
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
import { getAnalogRangeActions } from "@/features/iot/utils/analogRangeActions";
import { normalizeMacroHttpRequest } from "@/features/iot/utils/macroActionHelpers";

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
  createId?: () => string;
}): AddSegmentDecision {
  const { input, segments, targetPlaceholderId, auxNodes, createId } = params;

  const targetPlaceholder = targetPlaceholderId
    ? segments.find((s) => s.id === targetPlaceholderId)
    : undefined;

  const isVirtual = Boolean(input.isVirtual || targetPlaceholder?.isVirtual);
  const resolvedNodeId = input.nodeId ?? targetPlaceholder?.nodeId;

  if (input.type !== "placeholder") {
    const activeCount = segments.filter((s) => s.type !== "placeholder").length;

    if (activeCount >= MAX_TOTAL_SEGMENTS) {
      return {
        ok: false,
        errorMessage: `حداکثر ${MAX_TOTAL_SEGMENTS} سگمنت فعال (محلی + مجازی) در برد مرکزی پشتیبانی می‌شود.`,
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
      ownerNode = auxNodes.find((n) => n.nodeId === resolvedNodeId);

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
        errorMessage: "شماره پایه روی برد کمکی (Remote GPIO) باید عددی صحیح بین ۰ تا ۳۹ باشد.",
      };
    }

    resolvedRemotePin = parsedRemotePin;

    const duplicateRemote = segments.some(
      (s) =>
        s.type !== "placeholder" &&
        s.isVirtual &&
        s.nodeId === resolvedNodeId &&
        s.remotePin === resolvedRemotePin,
    );

    if (duplicateRemote) {
      return {
        ok: false,
        errorMessage: `پایه GPIO ${resolvedRemotePin} روی این برد کمکی قبلاً تخصیص داده شده است.`,
      };
    }

    const explicitVirtualPin = finalPin !== "" ? Number(finalPin) : Number.NaN;

    const allocatedVirtualPin =
      isVirtualPin(explicitVirtualPin) &&
        !segments.some((s) => s.type !== "placeholder" && Number(s.pin) === explicitVirtualPin)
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
    icon: input.icon,
  };

  const activeLabel = input.stateLabels?.active?.trim().slice(0, 24);
  const inactiveLabel = input.stateLabels?.inactive?.trim().slice(0, 24);

  if (activeLabel || inactiveLabel) {
    newSegment.stateLabels = {
      active: activeLabel || undefined,
      inactive: inactiveLabel || undefined,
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

  const resolvedCategory = isOutputSegmentType(input.type)
    ? normalizeOutputDeviceCategory(input.outputCategory)
    : undefined;

  if (resolvedCategory !== undefined) {
    newSegment.outputCategory = resolvedCategory;
  }

  const nextSegments = [...segments];
  let replacedPlaceholder = false;

  if (targetPlaceholderId) {
    const index = nextSegments.findIndex((s) => s.id === targetPlaceholderId);

    if (index !== -1) {
      newSegment.group = ownerNode?.groupName || resolveSegmentGroup(nextSegments[index].group);
      nextSegments[index] = newSegment;
      replacedPlaceholder = true;
    } else {
      nextSegments.push(newSegment);
    }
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
  return {
    nextGroupsOrder: params.groupsOrder.filter((g) => g !== params.groupId),
    nextSegments: params.segments.filter((s) => resolveSegmentGroup(s.group) !== params.groupId),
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
    return `${label}: تعداد تکرار افکت باید بین ۰ تا ${MAX_EFFECT_REPEAT_COUNT} باشد.`;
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
    targetValue?: number | null;
    analogMode?: "set" | "step" | "power" | "effect";
    stepDelta?: number;
    stepUnit?: "percent" | "raw";
    powerToggle?: boolean;
    effectConfig?: RuleEffectConfig;
    actionKind?: "segment" | "http";
    httpRequest?: import("@/features/iot/services/config/types").MacroHttpRequestConfig;
    conditions?: RuleGuardCondition[];
  }>,
  segments?: readonly Segment[],
  inputPin?: string,
): string | null {
  if (!actions) return null;

  if (actions.length > MAX_RULE_ACTIONS_PER_SIDE) {
    return `هر حالت حداکثر می‌تواند ${MAX_RULE_ACTIONS_PER_SIDE} عملیات داشته باشد.`;
  }

  for (let i = 0; i < actions.length; i++) {
    const action = actions[i];

    const needsWorker = action.actionKind === "http" ||
      action.conditions?.some((condition) => condition.enabled !== false && condition.parameter === "time_range") === true;


    if (action.actionKind === "http") {

      const request = normalizeMacroHttpRequest(action.httpRequest);
      let validUrl = false;

      try {
        const parsed = new URL(request?.url ?? "");
        validUrl = (parsed.protocol === "http:" || parsed.protocol === "https:") && parsed.hostname.length > 0;
      } catch {
        validUrl = false;
      }

      if (!request || !validUrl) return `عملیات ${i + 1}: نشانی HTTP/HTTPS معتبر وارد کنید.`;

      if ((action.reqHold ?? 0) !== 0 || (action.actionType ?? 0) !== 0) {
        return `عملیات ${i + 1}: درخواست HTTP روی Worker فقط به‌صورت فوری اجرا می‌شود.`;
      }

      if ((action.conditions?.length ?? 0) > MAX_RULE_CONDITIONS_PER_ACTION) {
        return `عملیات ${i + 1}: تعداد شرط‌ها بیش از حد مجاز است.`;
      }

      if (segments) {
        for (const condition of action.conditions ?? []) {

          if (condition.enabled === false || condition.parameter === "time_range") continue;

          const error = validateConditionEntry(condition, `عملیات ${i + 1}`, segments, inputPin);

          if (error) return error;
        }
      }

      continue;
    }

    const targetPin = action.targetPin.trim();


    if (!targetPin) return "برای هر عملیات باید پایه خروجی مقصد انتخاب شود.";

    if (needsWorker && ((action.reqHold ?? 0) !== 0 || (action.actionType ?? 0) !== 0 || action.analogMode === "effect")) {
      return `عملیات ${i + 1}: اجرای ابری فقط از عملیات فوری GPIO/PWM پشتیبانی می‌کند؛ تأخیر، مدت‌دار و افکت مستقل را حذف کنید.`;
    }

    const matchedSeg = segments?.find(
      (s) => s.type !== "placeholder" && s.pin.trim() === targetPin,
    );


    if (isReadOnlyInputSegment(matchedSeg)) {
      return `پایه GPIO ${targetPin} به‌عنوان ورودی تعریف شده و نمی‌تواند هدف خروجی باشد.`;
    }

    if (
      segments &&
      action.analogMode === "effect" &&
      !isLightingOutputSegment(matchedSeg)
    ) {
      return `افکت مستقل فقط برای خروجی‌های تجهیزات روشنایی مجاز است (GPIO ${targetPin}).`;
    }


    if (action.analogMode === "effect") {
      const fxErr = validateEffectConfigField(action.effectConfig, `عملیات ${i + 1}`);

      if (fxErr) return fxErr;
    }

    if (
      segments &&
      (action.analogMode === "step" || action.analogMode === "power" || action.powerToggle === true) &&
      !isAnalogOutputType(matchedSeg?.type)
    ) {
      return `عملیات آنالوگ فقط برای خروجی PWM مجاز است (GPIO ${targetPin}).`;
    }

    if (action.powerToggle === true && action.analogMode !== "power") {
      return "قابلیت Toggle فقط در حالت روشن/خاموش آنالوگ مجاز است.";
    }

    const validation = validateManagedPin(
      targetPin,
      isAnalogOutputType(matchedSeg?.type) ? "analog_output" : "output",
    );

    if (!validation.isValid) return validation.message;

    if (
      action.reqHold !== undefined &&
      action.reqHold !== RULE_TRIGGER_DOUBLE_CLICK &&
      action.reqHold !== 0 &&
      action.reqHold !== 3 &&
      action.reqHold !== 5 &&
      action.reqHold !== 10
    ) {
      return "شرط فعال‌سازی باید دابل کلیک یا نگه‌داشتن ۰، ۳، ۵ یا ۱۰ ثانیه باشد.";
    }

    if (
      action.actionType !== undefined &&
      action.actionType !== 0 &&
      action.actionType !== 1 &&
      action.actionType !== 2
    ) {
      return "نوع عملیات انتخاب‌شده معتبر نیست.";
    }

    if (
      action.delay !== undefined &&
      (!Number.isInteger(action.delay) ||
        action.delay < 0 ||
        action.delay > 60 ||
        ((action.actionType ?? 0) > 0 && action.delay < 1))
    ) {
      return (action.actionType ?? 0) > 0
        ? "زمان عملیات برای حالت تأخیر/مدت‌دار باید بین ۱ تا ۶۰ ثانیه باشد."
        : "تأخیر عملیات باید بین ۰ تا ۶۰ ثانیه باشد.";
    }

    if ((action.actionType ?? 0) > 0 && action.delay === undefined) {
      return "زمان عملیات برای حالت تأخیر/مدت‌دار باید بین ۱ تا ۶۰ ثانیه باشد.";
    }

    if (
      hasExplicitAnalogTargetValue(action.targetValue) &&
      (!Number.isInteger(action.targetValue) ||
        action.targetValue < 0 ||
        action.targetValue > MAX_ANALOG_OUTPUT_VALUE)
    ) {
      return "مقدار دقیق PWM باید عددی صحیح بین ۰ تا ۴۰۹۵ باشد.";
    }

    if (action.analogMode === "step") {
      const bound =
        action.stepUnit === "raw"
          ? matchedSeg?.pwmResolution
            ? getAnalogMaxDuty(matchedSeg.pwmResolution)
            : MAX_ANALOG_OUTPUT_VALUE
          : 100;

      if (!Number.isInteger(action.stepDelta) || action.stepDelta === 0 || Math.abs(action.stepDelta!) > bound) {
        return `گام تغییر PWM باید عددی غیرصفر و بین -${bound} تا +${bound} باشد.`;
      }
    }

    if (Array.isArray(action.conditions) && action.conditions.length > 0) {
      if (action.conditions.length > MAX_RULE_CONDITIONS_PER_ACTION) {
        return `عملیات ${i + 1}: حداکثر ${MAX_RULE_CONDITIONS_PER_ACTION} شرط برای هر عملیات مجاز است.`;
      }

      if (segments) {
        for (let c = 0; c < action.conditions.length; c++) {
          const condErr = validateConditionEntry(
            action.conditions[c],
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

  for (let i = 0; i < ranges.length; i++) {
    const range = ranges[i];

    const indexLabel = i + 1;

    if (
      !Number.isInteger(range.minValue) ||
      !Number.isInteger(range.maxValue) ||
      range.minValue < 0 ||
      range.maxValue > maxAdcValue ||
      range.minValue > range.maxValue
    ) {
      return `بازه ${indexLabel}: حداقل و حداکثر باید بین ۰ تا ${maxAdcValue} باشد و حداقل از حداکثر بیشتر نباشد.`;
    }

    if (
      !Number.isInteger(range.hysteresis) ||
      range.hysteresis < 0 ||
      range.hysteresis > maxHysteresis
    ) {
      return `بازه ${indexLabel}: مقدار هیسترزیس باید بین ۰ تا ${maxHysteresis} باشد.`;
    }

    for (const [edge, label] of [
      ["enter", "ورود"],
      ["exit", "خروج"],
    ] as const) {
      const actions = getAnalogRangeActions(range, edge);

      if (actions.length > MAX_ANALOG_RANGE_ACTIONS_PER_EDGE) {
        return `بازه ${indexLabel}، هنگام ${label}: حداکثر ${MAX_ANALOG_RANGE_ACTIONS_PER_EDGE} عملیات مجاز است.`;
      }

      const hasTimeGuard = range.conditions?.some(
        (condition) => condition.enabled !== false && condition.parameter === "time_range",
      ) ?? false;

      for (let actionIndex = 0; actionIndex < actions.length; actionIndex++) {
        const action = actions[actionIndex];
        const actionLabel = `بازه ${indexLabel}، عملیات ${actionIndex + 1} هنگام ${label}`;


        if (action.actionKind === "http") {

          const request = normalizeMacroHttpRequest(action.httpRequest);
          let validUrl = false;

          try {
            const parsed = new URL(request?.url ?? "");
            validUrl = (parsed.protocol === "http:" || parsed.protocol === "https:") && parsed.hostname.length > 0;
          } catch {
            validUrl = false;
          }

          if (!request || !validUrl) return `${actionLabel}: نشانی HTTP/HTTPS معتبر وارد کنید.`;

          if ((action.actionType ?? 0) !== 0) return `${actionLabel}: درخواست HTTP در قوانین ورودی فقط فوری اجرا می‌شود.`;
          continue;
        }


        if (hasTimeGuard && ((action.actionType ?? 0) !== 0 || action.analogMode === "effect")) {
          return `${actionLabel}: در شرط زمانی ابری فقط عملیات فوری GPIO/PWM پشتیبانی می‌شود؛ تأخیر و افکت مستقل مجاز نیست.`;
        }


        const targetPin = String(action.targetPin ?? "").trim();

        if (!targetPin) return `${actionLabel}: باید یک خروجی هدف انتخاب شود.`;


        if (targetPin === normalizedInputPin) {
          return `${actionLabel}: خروجی هدف نمی‌تواند همان پایه ورودی (GPIO ${normalizedInputPin}) باشد.`;
        }

        const matchedSeg = segments?.find(
          (segment) => segment.type !== "placeholder" && segment.pin.trim() === targetPin,
        );

        if (isReadOnlyInputSegment(matchedSeg)) {
          return `${actionLabel}: پایه GPIO ${targetPin} ورودی است و نمی‌تواند خروجی هدف باشد.`;
        }

        if (segments && !matchedSeg) {
          return `${actionLabel}: خروجی هدف با GPIO ${targetPin} در لیست قطعات پیدا نشد.`;
        }

        const isAnalogTarget = isAnalogOutputType(matchedSeg?.type);

        const pinValidation = validateManagedPin(
          targetPin,
          isAnalogTarget ? "analog_output" : "output",
        );

        if (!pinValidation.isValid) return `${actionLabel}: ${pinValidation.message}`;

        const hasPwmValue = hasExplicitAnalogTargetValue(action.targetValue);
        const analogMode = action.analogMode ?? (hasPwmValue ? "set" : "power");

        if (isAnalogTarget && analogMode === "set" && !hasPwmValue) {
          return `${actionLabel}: برای حالت مقدار دقیق باید مقدار PWM مشخص شود.`;
        }

        if (segments && analogMode === "effect" && !isLightingOutputSegment(matchedSeg)) {
          return `${actionLabel}: افکت مستقل فقط برای تجهیزات روشنایی مجاز است.`;
        }

        if (analogMode === "effect") {
          const fxErr = validateEffectConfigField(action.effectConfig, actionLabel);

          if (fxErr) return fxErr;
        }

        if (!isAnalogTarget && (hasPwmValue || analogMode === "step" || analogMode === "power")) {
          return `${actionLabel}: عملیات آنالوگ فقط برای خروجی PWM مجاز است.`;
        }

        if (analogMode === "step") {
          const stepBound = action.stepUnit === "raw"
            ? (matchedSeg?.pwmResolution ? getAnalogMaxDuty(matchedSeg.pwmResolution) : MAX_ANALOG_OUTPUT_VALUE)
            : 100;

          if (!Number.isInteger(action.stepDelta) || action.stepDelta === 0 || Math.abs(action.stepDelta!) > stepBound) {
            return `${actionLabel}: گام تغییر باید عددی غیرصفر و بین -${stepBound} تا +${stepBound} باشد.`;
          }
        }

        const actionType = action.actionType ?? 0;

        const delay = action.delay ?? 0;

        if (actionType !== 0 && actionType !== 1 && actionType !== 2) {
          return `${actionLabel}: نوع عملیات معتبر نیست.`;
        }

        if (!Number.isInteger(delay) || delay < 0 || delay > 60 || (actionType > 0 && delay < 1)) {
          return actionType > 0
            ? `${actionLabel}: زمان عملیات برای حالت تأخیر/مدت‌دار باید بین ۱ تا ۶۰ ثانیه باشد.`
            : `${actionLabel}: تأخیر باید بین ۰ تا ۶۰ ثانیه باشد.`;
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
            return `${actionLabel}: مقدار دقیق PWM باید بین ۰ تا ${targetMax} باشد.`;
          }
        }
      }
    }

    if (Array.isArray(range.conditions) && range.conditions.length > 0) {
      if (range.conditions.length > MAX_RULE_CONDITIONS_PER_ACTION) {
        return `بازه ${indexLabel}: حداکثر ${MAX_RULE_CONDITIONS_PER_ACTION} شرط برای هر بازه مجاز است.`;
      }

      if (segments) {
        for (let conditionIndex = 0; conditionIndex < range.conditions.length; conditionIndex++) {
          const condErr = validateConditionEntry(
            range.conditions[conditionIndex],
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
