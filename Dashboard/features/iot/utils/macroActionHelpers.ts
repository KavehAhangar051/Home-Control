import type {
  MacroAction,
  MacroActionCondition,
  MacroAnalogStepUnit,
  MacroHttpHeader,
  MacroHttpMethod,
  MacroHttpRequestConfig,
  RuleGuardCondition,
} from "@/features/iot/services/config/types";
import {
  analogDutyToPercent,
  clampAnalogValue,
  clampPwmResolution,
  getAnalogMaxDuty,
  hasExplicitAnalogTargetValue,
  percentToAnalogDuty,
} from "@/features/iot/utils/analogOutput";
import { normalizeRuleEffectConfig } from "@/features/iot/utils/outputDevice";
import { isJsonNumber } from "@/lib/json";
import type {
  MacroEvaluationContext,
  MacroSegmentSnapshot,
} from "@/features/iot/utils/macroEngine";

export const DEFAULT_MACRO_HTTP_TIMEOUT_MS = 5000;
export const MIN_MACRO_HTTP_TIMEOUT_MS = 500;
export const MAX_MACRO_HTTP_TIMEOUT_MS = 30000;

export const VALID_MACRO_HTTP_METHODS: readonly MacroHttpMethod[] = [
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
];

const VALID_HTTP_METHOD_SET = new Set<string>(VALID_MACRO_HTTP_METHODS);

function isMacroHttpMethod(value: string): value is MacroHttpMethod {
  return VALID_HTTP_METHOD_SET.has(value);
}

/** Returns true only when `raw` parses as an `http:` or `https:` URL with a non-empty host. */
function isValidHttpUrl(raw?: string | null): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();

  if (!trimmed) return false;

  try {
    const parsed = new URL(trimmed);

    return (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      parsed.hostname.trim().length > 0
    );
  } catch {
    return false;
  }
}

/** Normalizes a persisted or drafted HTTP/HTTPS macro action payload. */
export function normalizeMacroHttpRequest(
  raw?: Partial<MacroHttpRequestConfig> | null,
): MacroHttpRequestConfig | undefined {
  if (!raw) return undefined;

  const upperMethod = String(raw.method ?? "GET")
    .trim()
    .toUpperCase();

  const method: MacroHttpMethod = isMacroHttpMethod(upperMethod) ? upperMethod : "GET";

  const url = raw.url?.trim() ?? "";
  const label = raw.label?.trim() || undefined;
  const contentType = raw.contentType?.trim() || undefined;

  const headers: MacroHttpHeader[] | undefined = raw.headers
    ?.map((header) => {
      const normalizedHeader: MacroHttpHeader = {
        key: header.key.trim(),
        value: header.value,
      };

      if (header.id) normalizedHeader.id = header.id;

      return normalizedHeader;
    })
    .filter((header) => header.key.length > 0);

  const timeoutMs = isJsonNumber(raw.timeoutMs)
    ? Math.min(
        MAX_MACRO_HTTP_TIMEOUT_MS,
        Math.max(MIN_MACRO_HTTP_TIMEOUT_MS, Math.round(raw.timeoutMs)),
      )
    : DEFAULT_MACRO_HTTP_TIMEOUT_MS;

  const body = raw.body;

  const normalizedRequest: MacroHttpRequestConfig = {
    method,
    url,
    timeoutMs,
  };

  if (label) normalizedRequest.label = label;

  if (contentType) normalizedRequest.contentType = contentType;

  if (headers && headers.length > 0) normalizedRequest.headers = headers;

  if (body !== undefined) normalizedRequest.body = body;

  return normalizedRequest;
}

/**
 * Computes the target PWM duty cycle after applying a signed step delta.
 * Percentage deltas step cleanly in whole percent space before converting back to duty
 * so e.g. 50% (128/255) + 10% yields 60% = 153 rather than drifting by rounding.
 */
function resolveMacroAnalogStepTarget(
  currentDuty: number,
  stepDelta: number,
  stepUnit: MacroAnalogStepUnit | undefined,
  resolution: number,
): number {
  const safeRes = clampPwmResolution(resolution);
  const safeDelta = Number.isFinite(stepDelta) ? stepDelta : 0;

  if (stepUnit === "raw") {
    return clampAnalogValue(currentDuty + safeDelta, safeRes);
  }

  const currentPercent = analogDutyToPercent(currentDuty, safeRes);
  const nextPercent = Math.min(100, Math.max(0, currentPercent + safeDelta));

  return percentToAnalogDuty(nextPercent, safeRes);
}

/** Resolves an `analog_output` macro action into a concrete digital toggle or PWM duty command. */
export function resolveAnalogSegmentMacroDispatch(
  action: MacroAction,
  targetPin: string,
  targetSeg: MacroSegmentSnapshot,
  context: MacroEvaluationContext,
  runningAnalogByPin: Map<string, number>,
  runningBoolByPin: Map<string, boolean>,
):
  | { kind: "digital"; targetPin: string; actionOn: boolean }
  | { kind: "analog"; targetPin: string; targetValue: number; actionOn: boolean } {
  const resolution = clampPwmResolution(
    context.pinsPwmResolution?.[targetPin] ?? targetSeg.pwmResolution,
  );

  const currentBool =
    runningBoolByPin.get(targetPin) ??
    (Object.hasOwn(context.pinsState, targetPin)
      ? Boolean(context.pinsState[targetPin])
      : Boolean(targetSeg.state));

  const currentDuty =
    runningAnalogByPin.get(targetPin) ??
    clampAnalogValue(
      Object.hasOwn(context.pinsAnalogValue, targetPin)
        ? (context.pinsAnalogValue[targetPin] ?? 0)
        : (targetSeg.analogValue ?? 0),
      resolution,
    );

  if (action.analogMode === "power") {
    const nextOn = action.powerToggle ? !currentBool : Boolean(action.actionOn);
    runningBoolByPin.set(targetPin, nextOn);

    return { kind: "digital", targetPin, actionOn: nextOn };
  }

  if (action.analogMode === "step") {
    const delta = isJsonNumber(action.stepDelta) ? action.stepDelta : 0;

    const unit: MacroAnalogStepUnit = action.stepUnit === "raw" ? "raw" : "percent";
    const nextDuty = resolveMacroAnalogStepTarget(currentDuty, delta, unit, resolution);
    const nextOn = nextDuty > 0;
    runningAnalogByPin.set(targetPin, nextDuty);
    runningBoolByPin.set(targetPin, nextOn);

    return { kind: "analog", targetPin, targetValue: nextDuty, actionOn: nextOn };
  }

  if (hasExplicitAnalogTargetValue(action.targetValue)) {
    const clampedDuty = clampAnalogValue(action.targetValue, resolution);
    const nextOn = clampedDuty > 0;
    runningAnalogByPin.set(targetPin, clampedDuty);
    runningBoolByPin.set(targetPin, nextOn);

    return { kind: "analog", targetPin, targetValue: clampedDuty, actionOn: nextOn };
  }

  const nextOn = Boolean(action.actionOn);
  runningBoolByPin.set(targetPin, nextOn);

  return { kind: "digital", targetPin, actionOn: nextOn };
}

function attachNormalizedConditions(
  target: MacroAction,
  source: MacroAction,
  normalizeCondition: (
    raw?: Partial<MacroActionCondition> | null,
  ) => MacroActionCondition | undefined,
): MacroAction {
  const hasConditionsArray = Array.isArray(source.conditions);

  const normalizedConditions = hasConditionsArray
    ? source
        .conditions!.map((cond) => normalizeCondition(cond))
        .filter((cond): cond is MacroActionCondition => Boolean(cond))
    : undefined;

  const normalizedLegacy =
    !hasConditionsArray && source.condition ? normalizeCondition(source.condition) : undefined;

  if (normalizedConditions && normalizedConditions.length > 0) {
    target.conditions = normalizedConditions;

    if (source.conditionLogic === "or" && normalizedConditions.length > 1) {
      target.conditionLogic = "or";
    }
  } else if (normalizedLegacy) {
    target.condition = normalizedLegacy;
  }

  return target;
}

function attachNormalizedTiming(target: MacroAction, source: MacroAction): MacroAction {
  const rawType = source.actionType;

  let actionType: NonNullable<MacroAction["actionType"]> =
    rawType === 1 || rawType === 2 || rawType === 3 ? rawType : 0;

  if (actionType === 2 && source.actionKind !== undefined && source.actionKind !== "segment") {
    actionType = 0;
  }

  if (actionType === 3 && source.analogMode === "effect") {
    actionType = 0;
  }

  if (actionType > 0) {
    target.actionType = actionType;
    const rawDelay = Number(source.delay);
    target.delay = Number.isFinite(rawDelay)
      ? Math.min(3600, Math.max(1, Math.round(rawDelay)))
      : actionType === 3
        ? 10
        : 1;
  }

  if (actionType === 3) {
    const rawInterval = Number(source.periodicIntervalSec);

    const interval = Number.isFinite(rawInterval)
      ? Math.min(3600, Math.max(1, Math.round(rawInterval)))
      : 1;

    target.periodicIntervalSec = interval;
    target.delay = Math.max(interval, target.delay ?? 10);
  }

  return target;
}

/** Normalizes extended macro actions and preserves dashboard timers/effects/notifications. */
export function normalizeExtendedMacroAction(
  action: MacroAction,
  normalizeCondition: (
    raw?: Partial<MacroActionCondition> | null,
  ) => MacroActionCondition | undefined,
): MacroAction | null {
  if (action.actionKind === "http") {
    const normalizedReq = normalizeMacroHttpRequest(action.httpRequest) ?? {
      method: "GET",
      url: "",
      timeoutMs: DEFAULT_MACRO_HTTP_TIMEOUT_MS,
    };

    return attachNormalizedTiming(
      attachNormalizedConditions(
        {
          actionKind: "http",
          targetPin: "",
          actionOn: true,
          httpRequest: normalizedReq,
        },
        action,
        normalizeCondition,
      ),
      action,
    );
  }

  if (action.actionKind === "notify") {
    const tone =
      action.notifyTone === "success" ||
      action.notifyTone === "warning" ||
      action.notifyTone === "error"
        ? action.notifyTone
        : "info";

    const normalized: MacroAction = {
      actionKind: "notify",
      targetPin: "",
      actionOn: true,
      notifyMessage: String(action.notifyMessage ?? "")
        .trim()
        .slice(0, 200),
      notifyTone: tone,
    };

    return attachNormalizedTiming(
      attachNormalizedConditions(normalized, action, normalizeCondition),
      action,
    );
  }

  if (action.analogMode === "step") {
    const stepUnit: MacroAnalogStepUnit = action.stepUnit === "raw" ? "raw" : "percent";

    const stepDelta = isJsonNumber(action.stepDelta) ? Math.round(action.stepDelta) : 0;

    return attachNormalizedTiming(
      attachNormalizedConditions(
        {
          targetPin: String(action.targetPin ?? "").trim(),
          actionOn: true,
          analogMode: "step",
          stepDelta,
          stepUnit,
        },
        action,
        normalizeCondition,
      ),
      action,
    );
  }

  if (action.analogMode === "power") {
    const normalizedAction: MacroAction = {
      targetPin: String(action.targetPin ?? "").trim(),
      actionOn: action.powerToggle ? true : Boolean(action.actionOn),
      analogMode: "power",
    };

    if (action.powerToggle) normalizedAction.powerToggle = true;

    return attachNormalizedTiming(
      attachNormalizedConditions(normalizedAction, action, normalizeCondition),
      action,
    );
  }

  if (action.analogMode === "effect") {
    const normalizedAction: MacroAction = {
      targetPin: String(action.targetPin ?? "").trim(),
      actionOn: true,
      analogMode: "effect",
      effectConfig: normalizeRuleEffectConfig(
        action.effectConfig,
        action.effectConfig?.effectType === "fade",
      ),
    };

    return attachNormalizedTiming(
      attachNormalizedConditions(normalizedAction, action, normalizeCondition),
      action,
    );
  }

  return null;
}

/** Validates analog PWM `"step"` and `"power"` macro actions against hardware bounds. */
export function validateAnalogStepOrPowerAction(
  action: MacroAction,
  indexLabel: number,
  targetSegment: MacroSegmentSnapshot,
): string | null {
  if (action.analogMode === "power") {
    return null;
  }

  if (action.analogMode === "step") {
    const delta = action.stepDelta;

    if (!isJsonNumber(delta) || delta === 0) {
      return `عملیات ${indexLabel}: مقدار تغییر پله‌ای نباید صفر یا نامعتبر باشد.`;
    }

    const unit: MacroAnalogStepUnit = action.stepUnit === "raw" ? "raw" : "percent";
    const maxDuty = getAnalogMaxDuty(clampPwmResolution(targetSegment.pwmResolution));
    const bound = unit === "percent" ? 100 : maxDuty;

    if (Math.abs(delta) > bound) {
      return `عملیات ${indexLabel}: مقدار تغییر پله‌ای باید بین -${bound} تا +${bound} باشد.`;
    }
  }

  return null;
}

/** Validates HTTP/HTTPS macro action fields, JSON payload syntax, and attached conditions. */
export function validateHttpMacroAction(
  action: MacroAction,
  indexLabel: number,
  segments: readonly MacroSegmentSnapshot[],
  getConditions: (
    action?: Pick<MacroAction, "condition" | "conditions"> | null,
  ) => MacroActionCondition[],
  validateCondition: (
    cond: MacroActionCondition | RuleGuardCondition,
    labelPrefix: string,
    segments: readonly MacroSegmentSnapshot[],
  ) => string | null,
): string | null {
  const req = action.httpRequest;

  if (!req || !isValidHttpUrl(req.url)) {
    return `عملیات ${indexLabel}: نشانی HTTP/HTTPS معتبر وارد کن.`;
  }

  const upperMethod = String(req.method ?? "GET")
    .trim()
    .toUpperCase();

  if (!isMacroHttpMethod(upperMethod)) {
    return `عملیات ${indexLabel}: متد HTTP انتخاب‌شده معتبر نیست.`;
  }

  if (
    req.timeoutMs !== undefined &&
    (!Number.isFinite(req.timeoutMs) ||
      req.timeoutMs < MIN_MACRO_HTTP_TIMEOUT_MS ||
      req.timeoutMs > MAX_MACRO_HTTP_TIMEOUT_MS)
  ) {
    return `عملیات ${indexLabel}: زمان انتظار باید بین ${MIN_MACRO_HTTP_TIMEOUT_MS} تا ${MAX_MACRO_HTTP_TIMEOUT_MS} میلی‌ثانیه باشد.`;
  }

  if (
    upperMethod !== "GET" &&
    req.contentType?.toLowerCase().includes("json") &&
    req.body?.trim()
  ) {
    try {
      JSON.parse(req.body);
    } catch {
      return `عملیات ${indexLabel}: ساختار JSON بدنه درخواست معتبر نیست.`;
    }
  }

  const actionConditions = getConditions(action);

  for (let cIdx = 0; cIdx < actionConditions.length; cIdx++) {
    const condition = actionConditions[cIdx];
    if (!condition) continue;
    const condError = validateCondition(
      condition,
      actionConditions.length > 1
        ? `عملیات ${indexLabel} (شرط ${cIdx + 1})`
        : `عملیات ${indexLabel}`,
      segments,
    );

    if (condError) return condError;
  }

  return null;
}
