"use client";

import { useId, useRef } from "react";
import { DeleteButton } from "@/components/ui/delete-button";
import { ChevronDown } from "@/components/ui/hugeicons-groups/shell";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { AnalogRangeAction, RuleActionType, Segment } from "@/features/iot";
import {
  clampAnalogValue,
  clampPwmResolution,
  hasExplicitAnalogTargetValue,
  isAnalogOutputSegment,
  isLightingOutputSegment,
  MAX_ANALOG_RANGE_ACTIONS_PER_EDGE,
  normalizeRuleEffectConfig,
  percentToAnalogDuty,
  RuleEffectActionFields,
  useIoTStore,
} from "@/features/iot";
import { MacroAnalogActionFields } from "@/features/settings/components/macros-section/MacroAnalogActionFields";
import { MacroHttpActionFields } from "@/features/settings/components/macros-section/MacroHttpActionFields";

interface AnalogRangeActionsEditorProps {
  title: string;
  edge: "enter" | "exit";
  inputPin: string;
  actions: AnalogRangeAction[];
  outputSegments: Segment[];
  workerGuard?: boolean;
  onChange: (actions: AnalogRangeAction[]) => void;
}

interface AnalogRangeActionCardProps extends AnalogRangeActionsEditorProps {
  action: AnalogRangeAction;
  index: number;
  onUpdate: (updates: { [K in keyof AnalogRangeAction]?: AnalogRangeAction[K] | undefined }) => void;
  onRemove: () => void;
  onMove: (direction: -1 | 1) => void;
  canMoveUp: boolean;
  canMoveDown: boolean;
}

function AnalogRangeActionCard({
  action,
  index,
  inputPin,
  outputSegments,
  workerGuard = false,
  onUpdate,
  onRemove,
  onMove,
  canMoveUp,
  canMoveDown,
}: AnalogRangeActionCardProps) {
  const baseId = useId();
  const targetId = `${baseId}-target`;
  const stateId = `${baseId}-state`;
  const typeId = `${baseId}-type`;
  const delayId = `${baseId}-delay`;
  const pwmResolutions = useIoTStore((state) => state.pinsPwmResolution);
  const targetPin = String(action.targetPin ?? "").trim();
  const isHttpAction = action.actionKind === "http";
  const isNotifyAction = action.actionKind === "notify";
  const isNonHardwareAction = isHttpAction || isNotifyAction;
  const isPeriodic = (action.actionType ?? 0) === 3;
  const matchedTarget = outputSegments.find((segment) => segment.pin.trim() === targetPin);
  const hasOrphanTarget = Boolean(targetPin) && !matchedTarget;

  const isLightingTarget = isLightingOutputSegment(matchedTarget);

  const isAnalogTarget =
    isAnalogOutputSegment(matchedTarget) ||
    hasExplicitAnalogTargetValue(action.targetValue) ||
    (action.analogMode !== undefined && action.analogMode !== "effect") ||
    (action.analogMode === "effect" && action.effectConfig?.effectType === "fade");

  const resolution = clampPwmResolution(pwmResolutions[targetPin] ?? matchedTarget?.pwmResolution);

  const handleTargetChange = (nextPin: string) => {
    const nextTarget = outputSegments.find((segment) => segment.pin.trim() === nextPin);

    if (isAnalogOutputSegment(nextTarget)) {
      const nextResolution = clampPwmResolution(
        pwmResolutions[nextPin] ?? nextTarget?.pwmResolution,
      );

      const nextDuty = hasExplicitAnalogTargetValue(action.targetValue)
        ? clampAnalogValue(action.targetValue, nextResolution)
        : action.actionState
          ? percentToAnalogDuty(50, nextResolution)
          : 0;

      onUpdate({
        targetPin: nextPin,
        targetValue: nextDuty,
        actionState: nextDuty > 0,
        analogMode: "set",
        stepDelta: undefined,
        stepUnit: undefined,
        powerToggle: undefined,
        effectConfig: undefined,
      });

      return;
    }

    onUpdate({
      targetPin: nextPin,
      targetValue: null,
      analogMode: undefined,
      stepDelta: undefined,
      stepUnit: undefined,
      powerToggle: undefined,
      effectConfig: undefined,
    });
  };

  return (
    <div className="space-y-2 border-t border-border-color/50 pt-2 first:border-t-0 first:pt-0">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-xs font-bold tabular-nums text-text-primary">
          #{index + 1}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={!canMoveUp}
            onClick={() => onMove(-1)}
            aria-label={`انتقال عملیات ${index + 1} به بالا`}
            className="grid size-11 shrink-0 place-items-center rounded-md border border-border-color bg-card-bg-solid text-text-secondary transition-colors hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ChevronDown aria-hidden="true" className="size-3.5 rotate-180" />
          </button>
          <button
            type="button"
            disabled={!canMoveDown}
            onClick={() => onMove(1)}
            aria-label={`انتقال عملیات ${index + 1} به پایین`}
            className="grid size-11 shrink-0 place-items-center rounded-md border border-border-color bg-card-bg-solid text-text-secondary transition-colors hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ChevronDown aria-hidden="true" className="size-3.5" />
          </button>
          <DeleteButton
            size="default"
            resetAfter={0}
            onConfirm={onRemove}
            label={`حذف عملیات ${index + 1}`}
          />
        </div>
      </div>
      <div className="space-y-1">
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
                actionState: false,
                actionType: 0,
                delay: 0,
                periodicIntervalSec: undefined,
                analogMode: undefined,
                targetValue: null,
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
                actionState: false,
                analogMode: undefined,
                targetValue: null,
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
                actionState: true,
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
          index={index + 1}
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
              placeholder="دما از حد مجاز گذشت!"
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
            این عملیات هیچ دستور سخت‌افزاری ارسال نمی‌کند و فعلاً فقط هنگام باز بودن داشبورد نمایش داده
            می‌شود.
          </p>
        </div>
      )}

      <div hidden={isNonHardwareAction}>
        <Label
          htmlFor={targetId}
          className="mb-1 block text-xs font-medium leading-snug text-text-secondary sm:text-xs"
        >
          خروجی هدف
        </Label>
        <Select
          id={targetId}
          value={targetPin}
          onChange={(event) => handleTargetChange(event.target.value)}
          className="min-h-11 rounded-lg bg-card-bg-solid px-2.5 text-base sm:text-sm sm:min-h-11 sm:text-sm"
        >
          <option value="">
            {outputSegments.length === 0 ? "اول یک قطعه خروجی بساز" : "انتخاب خروجی هدف…"}
          </option>
          {hasOrphanTarget && (
            <option value={targetPin}>GPIO {targetPin} (قطعه ثبت‌شده قبلی)</option>
          )}
          {outputSegments.map((segment) => (
            <option key={segment.id} value={segment.pin.trim()}>
              {segment.title} — GPIO {segment.pin} (
              {isAnalogOutputSegment(segment) ? "PWM آنالوگ" : "دیجیتال"})
            </option>
          ))}
        </Select>
        {targetPin === inputPin.trim() && (
          <p className="mt-1 text-xs leading-relaxed text-destructive sm:text-xs">
            خروجی هدف نمی‌تواند همان پایه ورودی باشد.
          </p>
        )}
      </div>
      {!isNonHardwareAction && isAnalogTarget && (
        <MacroAnalogActionFields
          index={index + 1}
          action={{
            targetPin,
            actionOn: action.actionState ?? true,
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
          allowLightingEffect={isLightingTarget && !workerGuard}
          onSelectEffect={(nextEffect) =>
            onUpdate({
              analogMode: "effect",
              actionState: true,
              targetValue: null,
              stepDelta: undefined,
              stepUnit: undefined,
              powerToggle: undefined,
              effectConfig: nextEffect,
            })
          }
          onChange={(updates) => {
            const { actionOn, ...rest } = updates;
            const nextAction = { ...rest, effectConfig: undefined };

            if (actionOn === undefined) {
              onUpdate(nextAction);
            } else {
              onUpdate({ ...nextAction, actionState: actionOn });
            }
          }}
        />
      )}
      {!isNonHardwareAction && !isAnalogTarget && (
        <div className="space-y-2">
          <div>
            <Label
              htmlFor={stateId}
              className="mb-1 block text-xs font-medium leading-snug text-text-secondary sm:text-xs"
            >
              وضعیت خروجی
            </Label>
            <Select
              id={stateId}
              value={
                isLightingTarget && action.analogMode === "effect"
                  ? "effect"
                  : isPeriodic && action.powerToggle === true
                    ? "toggle"
                    : action.actionState
                      ? "1"
                      : "0"
              }
              onChange={(event) => {
                const val = event.target.value;

                if (val === "effect" && isLightingTarget && !workerGuard) {
                  onUpdate({
                    actionState: true,
                    analogMode: "effect",
                    powerToggle: undefined,
                    targetValue: null,
                    effectConfig: normalizeRuleEffectConfig(action.effectConfig, false),
                  });

                  return;
                }

                if (val === "toggle") {
                  onUpdate({
                    actionState: true,
                    powerToggle: true,
                    analogMode: undefined,
                    effectConfig: undefined,
                    targetValue: null,
                  });

                  return;
                }

                onUpdate({
                  actionState: val === "1",
                  powerToggle: undefined,
                  analogMode: undefined,
                  effectConfig: undefined,
                  targetValue: null,
                });
              }}
              className="min-h-11 rounded-lg bg-card-bg-solid px-2.5 text-base sm:text-sm sm:min-h-11 sm:text-sm"
            >
              <option value="1">روشن</option>
              <option value="0">خاموش</option>
              {isPeriodic && <option value="toggle">تغییر وضعیت (Toggle — مستقل روی میکرو)</option>}
              {isLightingTarget && !workerGuard && !isPeriodic && (
                <option value="effect">افکت چشمک‌زن (مستقل روی میکرو)</option>
              )}
            </Select>
          </div>

          {!workerGuard && isLightingTarget && action.analogMode === "effect" && (
            <RuleEffectActionFields
              index={index + 1}
              isAnalog={false}
              {...(action.effectConfig !== undefined ? { value: action.effectConfig } : {})}
              onChange={(nextEffect) =>
                onUpdate({
                  analogMode: "effect",
                  actionState: true,
                  targetValue: null,
                  effectConfig: nextEffect,
                })
              }
            />
          )}
        </div>
      )}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" hidden={isHttpAction}>
        <div>
          <Label
            htmlFor={typeId}
            className="mb-1 block text-xs font-medium leading-snug text-text-secondary sm:text-xs"
          >
            زمان‌بندی عملیات
          </Label>
          <Select
            id={typeId}
            value={String(action.actionType ?? 0)}
            disabled={workerGuard || isHttpAction}
            onChange={(event) => {
              const parsedType = Number.parseInt(event.target.value, 10);

              if (parsedType === 3) {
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

              if (parsedType !== 0 && parsedType !== 1 && parsedType !== 2) return;

              const nextType: RuleActionType = parsedType === 1 ? 1 : parsedType === 2 ? 2 : 0;

              onUpdate({
                actionType: nextType,
                delay: nextType > 0 ? Math.min(60, Math.max(1, action.delay || 5)) : 0,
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
        {(action.actionType ?? 0) === 3 && (
          <div className="space-y-2 rounded-lg border border-border-color/70 bg-card-bg-solid/50 p-2.5 sm:col-span-2">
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
                  type="number"
                  dir="ltr"
                  min={1}
                  max={3600}
                  value={Math.max(1, action.periodicIntervalSec ?? 1)}
                  onChange={(event) => {
                    const parsed = Number.parseInt(event.target.value, 10);
                    const nextInterval = Number.isFinite(parsed)
                      ? Math.min(3600, Math.max(1, parsed))
                      : 1;
                    onUpdate({
                      periodicIntervalSec: nextInterval,
                      delay: Math.min(3600, Math.max(nextInterval, action.delay ?? 10)),
                    });
                  }}
                  className="min-h-11 rounded-lg bg-card-bg-solid px-2.5 text-left font-mono text-base tabular-nums sm:min-h-11 sm:text-sm"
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
                  type="number"
                  dir="ltr"
                  min={Math.max(1, action.periodicIntervalSec ?? 1)}
                  max={3600}
                  value={Math.max(action.periodicIntervalSec ?? 1, action.delay ?? 10)}
                  onChange={(event) => {
                    const parsed = Number.parseInt(event.target.value, 10);
                    const minTotal = Math.max(1, action.periodicIntervalSec ?? 1);
                    onUpdate({
                      delay: Number.isFinite(parsed)
                        ? Math.min(3600, Math.max(minTotal, parsed))
                        : minTotal,
                    });
                  }}
                  className="min-h-11 rounded-lg bg-card-bg-solid px-2.5 text-left font-mono text-base tabular-nums sm:min-h-11 sm:text-sm"
                />
              </div>
            </div>
            <p className="text-xs leading-relaxed text-text-muted">
              {isNotifyAction
                ? "این اعلان فقط هنگام باز بودن داشبورد نمایش داده می‌شود."
                : "تایمر دوره‌ای به‌صورت مستقل روی میکرو اجرا می‌شود."}
            </p>
          </div>
        )}
        {(action.actionType ?? 0) > 0 && (action.actionType ?? 0) !== 3 && (
          <div>
            <Label
              htmlFor={delayId}
              className="mb-1 block text-xs font-medium leading-snug text-text-secondary sm:text-xs"
            >
              {(action.actionType ?? 0) === 1
                ? "تأخیر (1 تا 60 ثانیه)"
                : "مدت زمان (1 تا 60 ثانیه)"}
            </Label>
            <Input
              id={delayId}
              type="number"
              dir="ltr"
              min={1}
              max={60}
              value={Math.max(1, action.delay ?? 5)}
              onChange={(event) => {
                const parsed = Number.parseInt(event.target.value, 10);
                onUpdate({
                  delay: Number.isFinite(parsed) ? Math.min(60, Math.max(1, parsed)) : 1,
                });
              }}
              className="min-h-11 rounded-lg bg-card-bg-solid px-2.5 text-left font-mono text-base tabular-nums sm:min-h-11 sm:text-sm"
            />
          </div>
        )}
      </div>
    </div>
  );
}

export function AnalogRangeActionsEditor({
  title,
  edge,
  inputPin,
  actions,
  outputSegments,
  workerGuard = false,
  onChange,
}: AnalogRangeActionsEditorProps) {
  const actionIdPrefix = useId();
  const nextActionIdRef = useRef(0);

  const addAction = () => {
    if (actions.length >= MAX_ANALOG_RANGE_ACTIONS_PER_EDGE) return;
    const target = outputSegments[0];
    const targetPin = target?.pin.trim() ?? "";
    const isAnalogTarget = isAnalogOutputSegment(target);
    const resolution = clampPwmResolution(target?.pwmResolution);
    const duty = isAnalogTarget ? percentToAnalogDuty(50, resolution) : null;
    onChange([
      ...actions,
      {
        id: `${actionIdPrefix}-${nextActionIdRef.current++}`,
        targetPin,
        actionState: true,
        targetValue: duty,
        ...(isAnalogOutputSegment(target) ? { analogMode: "set" as const } : {}),
        actionType: 0,
        delay: 0,
      },
    ]);
  };

  const updateAction = (
    index: number,
    updates: { [K in keyof AnalogRangeAction]?: AnalogRangeAction[K] | undefined },
  ) =>
    onChange(
      actions.map((action, position) =>
        position === index ? ({ ...action, ...updates } as AnalogRangeAction) : action,
      ),
    );

  const removeAction = (index: number) =>
    onChange(actions.filter((_, position) => position !== index));

  const moveAction = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;

    if (targetIndex < 0 || targetIndex >= actions.length) return;
    const next = [...actions];
    const current = next[index];
    const target = next[targetIndex];
    if (!current || !target) return;
    next[index] = target;
    next[targetIndex] = current;

    onChange(next);
  };

  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
        <div>
          <h6 className="heading-subgroup">{title}</h6>
          <p className="text-xs leading-relaxed text-text-muted">
            عملیات به‌ترتیب فهرست اجرا می‌شوند.
          </p>
        </div>
        <span
          dir="ltr"
          className="rounded bg-card-bg-solid px-1.5 py-0.5 font-mono text-xs tabular-nums text-text-secondary"
        >
          {actions.length}/{MAX_ANALOG_RANGE_ACTIONS_PER_EDGE}
        </span>
      </div>
      {actions.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border-color/70 px-2 py-2 text-xs text-text-muted sm:text-xs">
          برای این رویداد هنوز عملیاتی تعریف نشده است.
        </p>
      ) : (
        <div className="space-y-2">
          {actions.map((action, index) => (
            <AnalogRangeActionCard
              key={action.id}
              title={title}
              edge={edge}
              inputPin={inputPin}
              actions={actions}
              outputSegments={outputSegments}
              workerGuard={workerGuard}
              onChange={onChange}
              action={action}
              index={index}
              onUpdate={(updates) => updateAction(index, updates)}
              onRemove={() => removeAction(index)}
              onMove={(direction) => moveAction(index, direction)}
              canMoveUp={index > 0}
              canMoveDown={index < actions.length - 1}
            />
          ))}
        </div>
      )}
      <button
        type="button"
        onClick={addAction}
        disabled={actions.length >= MAX_ANALOG_RANGE_ACTIONS_PER_EDGE}
        className="inline-flex min-h-11 w-full items-center justify-center gap-1 rounded-md border border-dashed border-accent3/45 px-2 py-1 text-xs font-semibold text-accent3 transition-colors hover:bg-accent3/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3 disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto sm:text-xs"
      >
        افزودن عملیات
      </button>
    </section>
  );
}
