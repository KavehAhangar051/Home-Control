import { useEffect, useId, useState } from "react";
import { DeleteButton } from "@/components/ui/delete-button";
import { Plus } from "@/components/ui/hugeicons-groups/shell";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { ConditionLogic, MacroHttpRequestConfig, RuleGuardCondition } from "@/features/iot";
import {
  clampAnalogValue,
  clampPwmResolution,
  DEFAULT_HOLD_REPEAT_INTERVAL_MS,
  getHoldRepeatIntervalMs,
  hasExplicitAnalogTargetValue,
  isAnalogOutputSegment,
  isHoldRepeatTrigger,
  isLightingOutputSegment,
  isReadOnlyInputSegment,
  MAX_HOLD_REPEAT_INTERVAL_MS,
  MIN_HOLD_REPEAT_INTERVAL_MS,
  normalizeRuleEffectConfig,
  percentToAnalogDuty,
  RuleEffectActionFields,
  type RuleEffectConfig,
  RuleGuardConditionsEditor,
  useIoTStore,
} from "@/features/iot";
import { MacroAnalogActionFields } from "@/features/settings/components/macros-section/MacroAnalogActionFields";
import { MacroHttpActionFields } from "@/features/settings/components/macros-section/MacroHttpActionFields";

export interface ConditionAction {
  reqHold: number;
  targetPin: string;
  actionOn: boolean;
  actionType?: number;
  delay?: number;
  periodicIntervalSec?: number;
  /** Optional explicit PWM duty cycle (`0..4095`). */
  targetValue?: number | null;
  analogMode?: "set" | "step" | "power" | "effect";
  stepDelta?: number;
  stepUnit?: "percent" | "raw";
  powerToggle?: boolean;
  effectConfig?: RuleEffectConfig;
  actionKind?: "segment" | "http" | "notify";
  httpRequest?: MacroHttpRequestConfig;
  notifyMessage?: string;
  notifyTone?: "info" | "success" | "warning" | "error";
  conditions?: RuleGuardCondition[];
  conditionLogic?: ConditionLogic;
}

interface Props {
  action: ConditionAction;
  idx: number;
  inputPin: string;
  digitalSensor?: boolean;
  canAddSameTrigger?: boolean;
  onAddSameTrigger?: () => void;
  onRemove: () => void;
  onUpdate: (updates: { [K in keyof ConditionAction]?: ConditionAction[K] | undefined }) => void;
}

export function ConditionActionItem({
  action,
  idx,
  inputPin,
  digitalSensor = false,
  canAddSameTrigger = false,
  onAddSameTrigger,
  onRemove,
  onUpdate,
}: Props) {
  const baseId = useId();
  const holdId = `${baseId}-hold`;
  const pinId = `${baseId}-pin`;
  const stateId = `${baseId}-state`;
  const typeId = `${baseId}-type`;
  const delayId = `${baseId}-delay`;

  const segments = useIoTStore((state) => state.segments);
  const pinsPwmResolution = useIoTStore((state) => state.pinsPwmResolution);

  const normalizedInputPin = inputPin.trim();
  const normalizedPin = action.targetPin.trim();
  const isHttpAction = action.actionKind === "http";
  const isNotifyAction = action.actionKind === "notify";
  const isNonHardwareAction = isHttpAction || isNotifyAction;
  const isPeriodic = (action.actionType || 0) === 3;
  const isRepeatHold = !digitalSensor && isHoldRepeatTrigger(action.reqHold);
  const repeatIntervalMs = getHoldRepeatIntervalMs(action.reqHold);
  const [repeatDraft, setRepeatDraft] = useState<string>(String(repeatIntervalMs));

  useEffect(() => {
    setRepeatDraft(String(repeatIntervalMs));
  }, [repeatIntervalMs]);

  const needsWorker =
    isHttpAction ||
    (action.conditions?.some(
      (condition) => condition.enabled !== false && condition.parameter === "time_range",
    ) ??
      false);

  const outputSegments = segments.filter(
    (s) =>
      s.type !== "placeholder" &&
      !isReadOnlyInputSegment(s) &&
      s.pin.trim().length > 0 &&
      s.pin.trim() !== normalizedInputPin,
  );

  const matchedSegment = normalizedPin
    ? segments.find((s) => s.type !== "placeholder" && s.pin.trim() === normalizedPin)
    : undefined;

  const hasOrphanTarget =
    Boolean(normalizedPin) && !outputSegments.some((s) => s.pin.trim() === normalizedPin);

  const isLightingTarget = isLightingOutputSegment(matchedSegment);

  const isAnalogTarget =
    isAnalogOutputSegment(matchedSegment) ||
    hasExplicitAnalogTargetValue(action.targetValue) ||
    (action.analogMode !== undefined && action.analogMode !== "effect") ||
    (action.analogMode === "effect" && action.effectConfig?.effectType === "fade");

  const resolution = clampPwmResolution(
    pinsPwmResolution[normalizedPin] ?? matchedSegment?.pwmResolution,
  );

  const handleTargetPinChange = (targetPin: string) => {
    const targetSegment = segments.find(
      (segment) => segment.type !== "placeholder" && segment.pin.trim() === targetPin,
    );

    if (isAnalogOutputSegment(targetSegment)) {
      const nextResolution = clampPwmResolution(
        pinsPwmResolution[targetPin] ?? targetSegment?.pwmResolution,
      );

      const nextDuty = hasExplicitAnalogTargetValue(action.targetValue)
        ? clampAnalogValue(action.targetValue, nextResolution)
        : percentToAnalogDuty(50, nextResolution);

      onUpdate({
        targetPin,
        analogMode: "set",
        targetValue: nextDuty,
        actionOn: nextDuty > 0,
        stepDelta: undefined,
        stepUnit: undefined,
        powerToggle: undefined,
        effectConfig: undefined,
      });

      return;
    }

    onUpdate({
      targetPin,
      targetValue: undefined,
      analogMode: undefined,
      stepDelta: undefined,
      stepUnit: undefined,
      powerToggle: undefined,
      effectConfig: undefined,
    });
  };

  return (
    <div className="relative min-w-0 border-t border-border-color/50 pt-2 first:border-t-0 first:pt-0">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span className="font-mono text-xs font-bold tabular-nums text-text-primary">
            #{idx + 1}
          </span>
          {onAddSameTrigger && (
            <button
              type="button"
              disabled={!canAddSameTrigger}
              onClick={onAddSameTrigger}
              className="inline-flex min-h-11 items-center gap-1 rounded-md border border-accent3/35 bg-accent3/10 px-2 text-xs font-semibold text-accent3 transition-colors hover:bg-accent3/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Plus aria-hidden="true" className="size-2.5" />
              <span>همین الگو</span>
            </button>
          )}
        </div>
        <DeleteButton size="sm" resetAfter={0} onConfirm={onRemove} label="حذف عملیات" />
      </div>
      <div className="flex min-w-0 flex-col gap-2 text-xs sm:gap-2.5 sm:text-xs">
        <div>
          <Label
            htmlFor={`${baseId}-action-kind`}
            className="mb-1 block text-xs font-medium leading-snug text-text-secondary sm:text-xs"
          >
            نوع عملیات
          </Label>
          <Select
            id={`${baseId}-action-kind`}
            value={isHttpAction ? "http" : isNotifyAction ? "notify" : "segment"}
            onChange={(event) => {
              const nextKind = event.target.value;

              if (nextKind === "http") {
                onUpdate({
                  actionKind: "http",
                  targetPin: "",
                  reqHold: 0,
                  actionOn: false,
                  actionType: 0,
                  delay: 0,
                  periodicIntervalSec: undefined,
                  analogMode: undefined,
                  targetValue: undefined,
                  effectConfig: undefined,
                  powerToggle: undefined,
                  stepDelta: undefined,
                  stepUnit: undefined,
                  notifyMessage: undefined,
                  notifyTone: undefined,
                });
              } else if (nextKind === "notify") {
                onUpdate({
                  actionKind: "notify",
                  targetPin: "",
                  reqHold: 0,
                  actionOn: false,
                  analogMode: undefined,
                  targetValue: undefined,
                  effectConfig: undefined,
                  powerToggle: undefined,
                  stepDelta: undefined,
                  stepUnit: undefined,
                  notifyMessage: action.notifyMessage ?? "",
                  notifyTone: action.notifyTone ?? "info",
                });
              } else {
                onUpdate({
                  actionKind: "segment",
                  targetPin: outputSegments[0]?.pin.trim() ?? "",
                  actionOn: true,
                  notifyMessage: undefined,
                  notifyTone: undefined,
                });
              }
            }}
            className="min-h-11 rounded-lg bg-card-bg-solid px-2.5 text-base sm:text-sm sm:min-h-11 sm:text-sm"
          >
            <option value="segment">کنترل قطعه (محلی روی ESP)</option>
            <option value="notify">نمایش پیام اعلان (فقط داشبورد)</option>
            <option value="http">درخواست HTTP/HTTPS (روی Worker)</option>
          </Select>
        </div>

        {isHttpAction && (
          <MacroHttpActionFields
            index={idx + 1}
            {...(action.httpRequest !== undefined ? { request: action.httpRequest } : {})}
            onChange={(httpRequest) => onUpdate({ httpRequest })}
          />
        )}

        {isNotifyAction && (
          <div className="space-y-2 rounded-lg border border-border-color/70 bg-card-bg-solid/50 p-2.5">
            <div>
              <Label
                htmlFor={`${baseId}-notify-message`}
                className="mb-1 block text-xs font-medium leading-snug text-text-secondary sm:text-xs"
              >
                متن پیام اعلان
              </Label>
              <Input
                id={`${baseId}-notify-message`}
                type="text"
                maxLength={200}
                placeholder="درب ورودی باز شد!"
                value={action.notifyMessage ?? ""}
                onChange={(event) => onUpdate({ notifyMessage: event.target.value })}
                className="min-h-11 rounded-lg bg-card-bg-solid px-2.5 text-base sm:text-sm"
              />
            </div>
            <div>
              <Label
                htmlFor={`${baseId}-notify-tone`}
                className="mb-1 block text-xs font-medium leading-snug text-text-secondary sm:text-xs"
              >
                نوع نمایش اعلان
              </Label>
              <Select
                id={`${baseId}-notify-tone`}
                value={action.notifyTone ?? "info"}
                onChange={(event) => {
                  const tone = event.target.value;
                  onUpdate({
                    notifyTone:
                      tone === "success" || tone === "warning" || tone === "error" ? tone : "info",
                  });
                }}
                className="min-h-11 rounded-lg bg-card-bg-solid px-2.5 text-base sm:text-sm"
              >
                <option value="info">اطلاع‌رسانی</option>
                <option value="warning">هشدار</option>
                <option value="success">موفقیت</option>
                <option value="error">خطا / بحرانی</option>
              </Select>
            </div>
            <p className="text-xs leading-relaxed text-text-muted">
              این عملیات هیچ دستور سخت‌افزاری ارسال نمی‌کند و فعلاً فقط هنگام باز بودن داشبورد نمایش
              داده می‌شود.
            </p>
          </div>
        )}

        <div hidden={isNonHardwareAction}>
          <Label
            htmlFor={holdId}
            className="mb-1 block text-xs font-medium leading-snug text-text-secondary sm:text-xs"
          >
            الگوی فشردن کلید
          </Label>
          <Select
            id={holdId}
            disabled={needsWorker}
            aria-label={digitalSensor ? "الگوی تحریک سنسور" : "الگوی فشردن کلید"}
            value={digitalSensor ? 0 : isRepeatHold ? "repeat" : action.reqHold}
            onChange={(e) => {
              if (e.target.value === "repeat") {
                onUpdate({
                  reqHold: isRepeatHold ? action.reqHold : -DEFAULT_HOLD_REPEAT_INTERVAL_MS,
                  actionType: 0,
                  delay: 0,
                });

                return;
              }

              const val = Number.parseInt(e.target.value, 10);
              onUpdate({ reqHold: Number.isFinite(val) ? val : 0 });
            }}
            className="min-h-11 rounded-lg bg-card-bg-solid px-2.5 text-base sm:text-sm sm:min-h-11 sm:text-sm"
          >
            {digitalSensor ? (
              <option value={0}>تغییر وضعیت (فوری)</option>
            ) : (
              <>
                <option value={0}>یک‌بار فشردن (لحظه‌ای)</option>
                <option value={-1}>دو بار فشردن سریع</option>
                <option value={3}>نگه‌داشتن به‌مدت 3 ثانیه</option>
                <option value={5}>نگه‌داشتن به‌مدت 5 ثانیه</option>
                <option value={10}>نگه‌داشتن به‌مدت 10 ثانیه</option>
                <option value="repeat">تکرار پیوسته حین نگه‌داشتن (میلی‌ثانیه)</option>
              </>
            )}
          </Select>
          {isRepeatHold && (
            <div className="mt-2 space-y-1">
              <Label
                htmlFor={`${baseId}-repeat-ms`}
                className="block text-xs font-medium leading-snug text-text-secondary sm:text-xs"
              >
                بازه تکرار حین نگه‌داشتن (میلی‌ثانیه)
              </Label>
              <Input
                id={`${baseId}-repeat-ms`}
                type="number"
                dir="ltr"
                min={MIN_HOLD_REPEAT_INTERVAL_MS}
                max={MAX_HOLD_REPEAT_INTERVAL_MS}
                step={50}
                value={repeatDraft}
                onChange={(e) => {
                  const raw = e.target.value;
                  setRepeatDraft(raw);
                  const parsed = Number.parseInt(raw, 10);

                  if (
                    Number.isFinite(parsed) &&
                    parsed >= MIN_HOLD_REPEAT_INTERVAL_MS &&
                    parsed <= MAX_HOLD_REPEAT_INTERVAL_MS
                  ) {
                    onUpdate({ reqHold: -parsed, actionType: 0, delay: 0 });
                  }
                }}
                onBlur={() => {
                  const parsed = Number.parseInt(repeatDraft, 10);

                  const clamped = Number.isFinite(parsed)
                    ? Math.min(
                        MAX_HOLD_REPEAT_INTERVAL_MS,
                        Math.max(MIN_HOLD_REPEAT_INTERVAL_MS, parsed),
                      )
                    : DEFAULT_HOLD_REPEAT_INTERVAL_MS;

                  setRepeatDraft(String(clamped));
                  onUpdate({ reqHold: -clamped, actionType: 0, delay: 0 });
                }}
                className="min-h-11 rounded-lg bg-card-bg-solid px-2.5 text-left font-mono text-base tabular-nums sm:min-h-11 sm:text-sm"
              />
              <p className="text-xs leading-relaxed text-text-muted">
                تا زمانی که کلید نگه داشته شود، هر {repeatIntervalMs} میلی‌ثانیه یک‌بار بدون تداخل با
                نگه‌داشتن‌های 3/5/10 ثانیه اجرا می‌شود.
              </p>
            </div>
          )}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:gap-2.5" hidden={isNonHardwareAction}>
          <div className="min-w-0 flex-1">
            <Label
              htmlFor={pinId}
              className="mb-1 block text-xs font-medium leading-snug text-text-secondary sm:text-xs"
            >
              خروجی هدف
            </Label>
            <Select
              id={pinId}
              aria-label="پایه هدف GPIO"
              value={normalizedPin}
              onChange={(e) => handleTargetPinChange(e.target.value)}
              className="min-h-11 rounded-lg bg-card-bg-solid px-2.5 text-base sm:text-sm sm:min-h-11 sm:text-sm"
            >
              <option value="">
                {outputSegments.length === 0 ? "اول یک قطعه خروجی بساز" : "انتخاب خروجی هدف…"}
              </option>
              {hasOrphanTarget && (
                <option value={normalizedPin}>GPIO {normalizedPin} (قطعه ثبت‌شده قبلی)</option>
              )}
              {outputSegments.map((segment) => (
                <option key={segment.id} value={segment.pin.trim()}>
                  {segment.title} — GPIO {segment.pin} (
                  {isAnalogOutputSegment(segment) ? "PWM آنالوگ" : "دیجیتال"})
                </option>
              ))}
            </Select>
            {normalizedPin === normalizedInputPin && normalizedPin.length > 0 && (
              <p className="mt-1 text-xs leading-relaxed text-destructive sm:text-xs">
                خروجی هدف نمی‌تواند همان پایه ورودی باشد.
              </p>
            )}
          </div>
          {!isAnalogTarget && (
            <div className="min-w-0 flex-1">
              <Label
                htmlFor={stateId}
                className="mb-1 block text-xs font-medium leading-snug text-text-secondary sm:text-xs"
              >
                وضعیت خروجی
              </Label>
              <Select
                id={stateId}
                aria-label="وضعیت خروجی"
                value={
                  isLightingTarget && action.analogMode === "effect"
                    ? "effect"
                    : isPeriodic && action.powerToggle === true
                      ? "toggle"
                      : action.actionOn
                        ? "1"
                        : "0"
                }
                onChange={(e) => {
                  const val = e.target.value;

                  if (val === "effect" && isLightingTarget) {
                    onUpdate({
                      actionOn: true,
                      analogMode: "effect",
                      powerToggle: undefined,
                      targetValue: undefined,
                      effectConfig: normalizeRuleEffectConfig(action.effectConfig, false),
                    });

                    return;
                  }

                  if (val === "toggle") {
                    onUpdate({
                      actionOn: true,
                      powerToggle: true,
                      analogMode: undefined,
                      effectConfig: undefined,
                      targetValue: undefined,
                    });

                    return;
                  }

                  onUpdate({
                    actionOn: val === "1",
                    powerToggle: undefined,
                    analogMode: undefined,
                    effectConfig: undefined,
                    targetValue: undefined,
                  });
                }}
                className="min-h-11 rounded-lg bg-card-bg-solid px-2.5 text-base sm:text-sm sm:min-h-11 sm:text-sm"
              >
                <option value="1">روشن</option>
                <option value="0">خاموش</option>
                {isPeriodic && (
                  <option value="toggle">تغییر وضعیت (Toggle — مستقل روی میکرو)</option>
                )}
                {isLightingTarget && !needsWorker && !isPeriodic && (
                  <option value="effect">افکت چشمک‌زن (مستقل روی میکرو)</option>
                )}
              </Select>
            </div>
          )}
        </div>

        {!needsWorker && !isAnalogTarget && isLightingTarget && action.analogMode === "effect" && (
          <RuleEffectActionFields
            index={idx + 1}
            isAnalog={false}
            {...(action.effectConfig !== undefined ? { value: action.effectConfig } : {})}
            onChange={(nextEffect) =>
              onUpdate({
                analogMode: "effect",
                actionOn: true,
                targetValue: undefined,
                effectConfig: nextEffect,
              })
            }
          />
        )}

        {!isNonHardwareAction && isAnalogTarget && (
          <MacroAnalogActionFields
            index={idx}
            action={{
              targetPin: action.targetPin,
              actionOn: action.actionOn,
              targetValue: action.targetValue,
              analogMode:
                action.analogMode ??
                (hasExplicitAnalogTargetValue(action.targetValue) ? "set" : "power"),
              stepDelta: action.stepDelta,
              stepUnit: action.stepUnit,
              powerToggle: action.powerToggle,
              effectConfig: action.effectConfig,
            }}
            pwmResolution={resolution}
            allowLightingEffect={isLightingTarget && !needsWorker}
            onSelectEffect={(nextEffect) =>
              onUpdate({
                analogMode: "effect",
                actionOn: true,
                targetValue: undefined,
                stepDelta: undefined,
                stepUnit: undefined,
                powerToggle: undefined,
                effectConfig: nextEffect,
              })
            }
            onChange={(updates) =>
              onUpdate({
                targetValue: "targetValue" in updates ? updates.targetValue : action.targetValue,
                actionOn:
                  "actionOn" in updates ? (updates.actionOn ?? action.actionOn) : action.actionOn,
                analogMode: "analogMode" in updates ? updates.analogMode : action.analogMode,
                stepDelta: "stepDelta" in updates ? updates.stepDelta : action.stepDelta,
                stepUnit: "stepUnit" in updates ? updates.stepUnit : action.stepUnit,
                powerToggle: "powerToggle" in updates ? updates.powerToggle : action.powerToggle,
                effectConfig: "analogMode" in updates ? undefined : action.effectConfig,
              })
            }
          />
        )}

        <div hidden={needsWorker || isRepeatHold}>
          <Label
            htmlFor={typeId}
            className="mb-1 block text-xs font-medium leading-snug text-text-secondary sm:text-xs"
          >
            زمان‌بندی عملیات
          </Label>
          <Select
            id={typeId}
            aria-label="زمان‌بندی عملیات"
            value={action.actionType || 0}
            onChange={(e) => {
              const nextType = Number.parseInt(e.target.value, 10);

              if (nextType === 3) {
                const nextInterval = Math.min(3600, Math.max(1, action.periodicIntervalSec || 1));
                const nextDuration = Math.min(3600, Math.max(nextInterval, action.delay || 10));
                onUpdate({
                  actionType: 3,
                  periodicIntervalSec: nextInterval,
                  delay: nextDuration,
                  analogMode: action.analogMode === "effect" ? undefined : action.analogMode,
                  effectConfig: action.analogMode === "effect" ? undefined : action.effectConfig,
                });

                return;
              }

              onUpdate({
                actionType: nextType,
                delay: nextType > 0 ? Math.min(60, Math.max(1, action.delay || 10)) : 0,
                periodicIntervalSec: undefined,
                powerToggle: !isAnalogTarget ? undefined : action.powerToggle,
              });
            }}
            className="min-h-11 rounded-lg bg-card-bg-solid px-2.5 text-base sm:text-sm sm:min-h-11 sm:text-sm"
          >
            <option value={0}>فوری</option>
            <option value={1}>اجرا پس از تأخیر</option>
            {!isNotifyAction && <option value={2}>اجرا برای مدت مشخص</option>}
            <option value={3}>تایمر دوره‌ای (مستقل روی میکرو)</option>
          </Select>
        </div>
        {!needsWorker && !isRepeatHold && (action.actionType || 0) === 3 && (
          <div className="space-y-2 rounded-lg border border-border-color/70 bg-card-bg-solid/50 p-2.5">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <Label
                  htmlFor={`${baseId}-periodic-interval`}
                  className="mb-1 block text-xs font-medium leading-snug text-text-secondary sm:text-xs"
                >
                  فاصله هر اجرا (ثانیه)
                </Label>
                <Input
                  id={`${baseId}-periodic-interval`}
                  aria-label="فاصله هر اجرا به ثانیه"
                  type="number"
                  min={1}
                  max={3600}
                  value={Math.max(1, action.periodicIntervalSec || 1)}
                  onChange={(e) => {
                    const parsed = Number.parseInt(e.target.value, 10);
                    const nextInterval = Number.isFinite(parsed)
                      ? Math.min(3600, Math.max(1, parsed))
                      : 1;
                    const nextTotal = Math.max(nextInterval, action.delay || 10);
                    onUpdate({
                      periodicIntervalSec: nextInterval,
                      delay: Math.min(3600, nextTotal),
                    });
                  }}
                  className="min-h-11 rounded-lg bg-card-bg-solid px-2.5 text-left font-mono text-base tabular-nums sm:min-h-11 sm:text-sm"
                  dir="ltr"
                />
              </div>
              <div>
                <Label
                  htmlFor={delayId}
                  className="mb-1 block text-xs font-medium leading-snug text-text-secondary sm:text-xs"
                >
                  مدت کل تکرار (ثانیه)
                </Label>
                <Input
                  id={delayId}
                  aria-label="مدت کل تکرار به ثانیه"
                  type="number"
                  min={Math.max(1, action.periodicIntervalSec || 1)}
                  max={3600}
                  value={Math.max(action.periodicIntervalSec || 1, action.delay || 10)}
                  onChange={(e) => {
                    const parsed = Number.parseInt(e.target.value, 10);
                    const minTotal = Math.max(1, action.periodicIntervalSec || 1);
                    onUpdate({
                      delay: Number.isFinite(parsed)
                        ? Math.min(3600, Math.max(minTotal, parsed))
                        : minTotal,
                    });
                  }}
                  className="min-h-11 rounded-lg bg-card-bg-solid px-2.5 text-left font-mono text-base tabular-nums sm:min-h-11 sm:text-sm"
                  dir="ltr"
                />
              </div>
            </div>
            <p className="text-xs leading-relaxed text-text-muted">
              {isNotifyAction
                ? "این اعلان فقط هنگام باز بودن داشبورد نمایش داده می‌شود و هر "
                : "تایمر دوره‌ای به‌صورت مستقل روی میکرو اجرا می‌شود و هر "}
              {Math.max(1, action.periodicIntervalSec || 1)} ثانیه یک‌بار به مدت{" "}
              {Math.max(action.periodicIntervalSec || 1, action.delay || 10)} ثانیه تکرار می‌شود.
            </p>
          </div>
        )}
        {!needsWorker &&
          !isRepeatHold &&
          (action.actionType || 0) > 0 &&
          (action.actionType || 0) !== 3 && (
            <div>
              <Label
                htmlFor={delayId}
                className="mb-1 block text-xs font-medium leading-snug text-text-secondary sm:text-xs"
              >
                {action.actionType === 1 ? "مدت تأخیر (ثانیه)" : "مدت اجرا (ثانیه)"}
              </Label>
              <Input
                id={delayId}
                aria-label={action.actionType === 1 ? "مدت تأخیر به ثانیه" : "مدت اجرا به ثانیه"}
                type="number"
                min="1"
                max="60"
                value={Math.max(1, action.delay || 10)}
                onChange={(e) => {
                  const parsed = Number.parseInt(e.target.value, 10);
                  onUpdate({
                    delay: Number.isFinite(parsed) ? Math.min(60, Math.max(1, parsed)) : 1,
                  });
                }}
                className="min-h-11 rounded-lg bg-card-bg-solid px-2.5 text-left font-mono text-base tabular-nums sm:min-h-11 sm:text-sm"
                dir="ltr"
              />
            </div>
          )}

        <div className="border-t border-border-color/60 pt-2">
          <RuleGuardConditionsEditor
            variant="inline"
            actionLabel={`عملیات ${idx + 1}`}
            {...(action.conditions !== undefined ? { conditions: action.conditions } : {})}
            {...(action.conditionLogic !== undefined
              ? { conditionLogic: action.conditionLogic }
              : {})}
            segments={segments}
            excludeSourcePin={inputPin}
            onChange={(conditions, conditionLogic) => {
              const needsWorker =
                conditions?.some(
                  (condition) =>
                    condition.enabled !== false && condition.parameter === "time_range",
                ) ?? false;

              const updates: { [K in keyof ConditionAction]?: ConditionAction[K] | undefined } = {
                conditions,
                conditionLogic,
              };

              if (needsWorker) {
                updates.reqHold = 0;
                updates.actionType = 0;
                updates.delay = 0;
              }

              onUpdate(updates);
            }}
          />
        </div>
      </div>
    </div>
  );
}
