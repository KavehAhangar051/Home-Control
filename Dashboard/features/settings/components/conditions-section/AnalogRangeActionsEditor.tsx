"use client";

import { useId, useRef } from "react";
import { ChevronDown } from "@/components/ui/hugeicons-groups/shell";
import { DeleteButton } from "@/components/ui/delete-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { AnalogRangeAction, RuleActionType, Segment } from "@/features/iot";
import { useIoTStore } from "@/features/iot";
import { MAX_ANALOG_RANGE_ACTIONS_PER_EDGE } from "@/features/iot";
import { MacroAnalogActionFields } from "@/features/settings/components/macros-section/MacroAnalogActionFields";
import { MacroHttpActionFields } from "@/features/settings/components/macros-section/MacroHttpActionFields";
import { isLightingOutputSegment, normalizeRuleEffectConfig } from "@/features/iot";
import { RuleEffectActionFields } from "@/features/iot";
import {
  clampAnalogValue,
  clampPwmResolution,
  hasExplicitAnalogTargetValue,
  isAnalogOutputSegment,
  percentToAnalogDuty,
} from "@/features/iot";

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
  onUpdate: (updates: Partial<AnalogRangeAction>) => void;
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
    <div className="space-y-2.5 rounded-xl border border-border-color bg-bg-primary/60 p-2.5 sm:space-y-3 sm:p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-text-primary sm:text-xs">
          عملیات {index + 1}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={!canMoveUp}
            onClick={() => onMove(-1)}
            aria-label={`انتقال عملیات ${index + 1} به بالا`}
            className="grid size-11 shrink-0 place-items-center rounded-lg border border-border-color text-text-secondary transition-colors hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ChevronDown aria-hidden="true" className="size-3.5 sm:size-4 rotate-180" />
          </button>
          <button
            type="button"
            disabled={!canMoveDown}
            onClick={() => onMove(1)}
            aria-label={`انتقال عملیات ${index + 1} به پایین`}
            className="grid size-11 shrink-0 place-items-center rounded-lg border border-border-color text-text-secondary transition-colors hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ChevronDown aria-hidden="true" className="size-3.5 sm:size-4" />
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
          className="mb-1 block text-[11px] font-semibold leading-tight sm:mb-1.5 sm:text-xs"
        >
          نوع عملیات
        </Label>
        <Select
          id={`${baseId}-action-kind`}
          value={isHttpAction ? "http" : "segment"}
          onChange={(event) => {
            if (event.target.value === "http") {
              onUpdate({
                actionKind: "http",
                targetPin: "",
                actionState: false,
                actionType: 0,
                delay: 0,
                analogMode: undefined,
                targetValue: null,
                effectConfig: undefined,
                powerToggle: undefined,
                stepDelta: undefined,
                stepUnit: undefined,
              });
            } else {
              onUpdate({
                actionKind: "segment",
                targetPin: outputSegments[0]?.pin.trim() ?? "",
                actionState: true,
              });
            }
          }}
          className="h-11 rounded-lg bg-card-bg-solid p-2 text-base sm:p-2.5 sm:text-sm"
        >
          <option value="segment">کنترل قطعه (محلی روی ESP)</option>
          <option value="http">درخواست HTTP/HTTPS (روی Worker)</option>
        </Select>
      </div>

      {isHttpAction && (
        <MacroHttpActionFields
          index={index + 1}
          request={action.httpRequest}
          onChange={(httpRequest) => onUpdate({ httpRequest })}
        />
      )}

      <div hidden={isHttpAction}>
        <Label
          htmlFor={targetId}
          className="mb-1 block text-[11px] font-semibold leading-tight sm:mb-1.5 sm:text-xs"
        >
          خروجی هدف
        </Label>
        <Select
          id={targetId}
          value={targetPin}
          onChange={(event) => handleTargetChange(event.target.value)}
          className="h-11 rounded-lg bg-card-bg-solid p-2 text-base sm:p-2.5 sm:text-sm"
        >
          <option value="">
            {outputSegments.length === 0 ? "ابتدا یک قطعه خروجی بسازید" : "انتخاب خروجی هدف..."}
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
          <p className="mt-1 text-[11px] leading-relaxed text-destructive sm:text-xs">
            خروجی هدف نمی‌تواند همان پایه ورودی باشد.
          </p>
        )}
      </div>
      {!isHttpAction && isAnalogTarget && (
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
      {!isHttpAction && !isAnalogTarget && (
        <div className="space-y-2.5 sm:space-y-3">
          <div>
            <Label
              htmlFor={stateId}
              className="mb-1 block text-[11px] font-semibold leading-tight sm:mb-1.5 sm:text-xs"
            >
              وضعیت خروجی
            </Label>
            <Select
              id={stateId}
              value={
                isLightingTarget && action.analogMode === "effect"
                  ? "effect"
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
                    targetValue: null,
                    effectConfig: normalizeRuleEffectConfig(action.effectConfig, false),
                  });

                  return;
                }

                onUpdate({
                  actionState: val === "1",
                  analogMode: undefined,
                  effectConfig: undefined,
                  targetValue: null,
                });
              }}
              className="h-11 rounded-lg bg-card-bg-solid p-2 text-base sm:p-2.5 sm:text-sm"
            >
              <option value="1">روشن</option>
              <option value="0">خاموش</option>
              {isLightingTarget && !workerGuard && (
                <option value="effect">افکت چشمک‌زن (مستقل روی میکرو)</option>
              )}
            </Select>
          </div>

          {!workerGuard && isLightingTarget && action.analogMode === "effect" && (
            <RuleEffectActionFields
              index={index + 1}
              isAnalog={false}
              value={action.effectConfig}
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
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3" hidden={isHttpAction}>
        <div>
          <Label
            htmlFor={typeId}
            className="mb-1 block text-[11px] font-semibold leading-tight sm:mb-1.5 sm:text-xs"
          >
            نوع عملیات
          </Label>
          <Select
            id={typeId}
            value={String(action.actionType ?? 0)}
            disabled={workerGuard || isHttpAction}
            onChange={(event) => {
              const parsedType = Number.parseInt(event.target.value, 10);

              if (parsedType !== 0 && parsedType !== 1 && parsedType !== 2) return;

              const nextType: RuleActionType = parsedType === 1 ? 1 : parsedType === 2 ? 2 : 0;

              onUpdate({
                actionType: nextType,
                delay: nextType > 0 ? Math.max(1, action.delay || 5) : 0,
              });
            }}
            className="h-11 rounded-lg bg-card-bg-solid p-2 text-base sm:p-2.5 sm:text-sm"
          >
            <option value={0}>فوری</option>
            <option value={1}>اجرا پس از تأخیر</option>
            <option value={2}>اجرا برای مدت مشخص</option>
          </Select>
        </div>
        {(action.actionType ?? 0) > 0 && (
          <div>
            <Label
              htmlFor={delayId}
              className="mb-1 block text-[11px] font-semibold leading-tight sm:mb-1.5 sm:text-xs"
            >
              {(action.actionType ?? 0) === 1
                ? "تأخیر (۱ تا ۶۰ ثانیه)"
                : "مدت زمان (۱ تا ۶۰ ثانیه)"}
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
              className="h-11 rounded-lg bg-card-bg-solid p-2 text-left font-mono text-base tabular-nums sm:p-2.5 sm:text-sm"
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
        analogMode: isAnalogOutputSegment(target) ? "set" : undefined,
        actionType: 0,
        delay: 0,
      },
    ]);
  };

  const updateAction = (index: number, updates: Partial<AnalogRangeAction>) =>
    onChange(
      actions.map((action, position) => (position === index ? { ...action, ...updates } : action)),
    );

  const removeAction = (index: number) =>
    onChange(actions.filter((_, position) => position !== index));

  const moveAction = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;

    if (targetIndex < 0 || targetIndex >= actions.length) return;
    const next = [...actions];
    [next[index], next[targetIndex]] = [next[targetIndex], next[index]];

    onChange(next);
  };

  return (
    <section className="space-y-2.5 rounded-xl border border-border-color p-2.5 sm:space-y-3 sm:p-3">
      <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
        <div>
          <h5 className="text-xs font-bold text-text-primary sm:text-sm">{title}</h5>
          <p className="mt-0.5 text-[11px] text-text-muted sm:text-xs">
            عملیات به‌ترتیب فهرست اجرا می‌شوند.
          </p>
        </div>
        <span
          dir="ltr"
          className="rounded-md border border-border-color bg-bg-primary px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-text-secondary sm:px-2 sm:py-1 sm:text-xs"
        >
          {actions.length}/{MAX_ANALOG_RANGE_ACTIONS_PER_EDGE}
        </span>
      </div>
      {actions.length === 0 ? (
        <p className="rounded-lg bg-bg-primary px-2.5 py-2.5 text-[11px] text-text-muted sm:px-3 sm:py-3 sm:text-xs">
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
        className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-accent3/50 px-3 py-2 text-xs font-semibold text-accent3 transition-colors hover:bg-accent3/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3 disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto sm:px-4 sm:text-sm"
      >
        افزودن عملیات
      </button>
    </section>
  );
}
