"use client";

import { ArrowDown, ArrowUp, Cpu, Globe } from "@/components/ui/dashboard-direct-icons";
import { useId } from "react";
import { Tabs, TabsList, TabsTrigger } from "@/components/motion/tabs";
import { Button } from "@/components/ui/button";
import { DeleteButton } from "@/components/ui/delete-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { MacroAction, MacroActionKind, Segment } from "@/features/iot";
import {
  clampPwmResolution,
  DEFAULT_MACRO_HTTP_TIMEOUT_MS,
  getMacroActionConditions,
  hasExplicitAnalogTargetValue,
  isAnalogOutputSegment,
  isLightingOutputSegment,
  normalizeRuleEffectConfig,
  RuleEffectActionFields,
  percentToAnalogDuty,
  useIoTStore,
} from "@/features/iot";
import { MacroAnalogActionFields } from "./MacroAnalogActionFields";
import { MacroConditionEditor } from "./MacroConditionEditor";
import { MacroHttpActionFields } from "./MacroHttpActionFields";
import { MacroTimingFields } from "./MacroTimingFields";

interface MacroActionCardProps {
  index: number;
  action: MacroAction;
  outputs: readonly Segment[];
  allSegments: readonly Segment[];
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onChange: (updates: { [K in keyof MacroAction]?: MacroAction[K] | undefined }) => void;
  onRemove: () => void;
}

export function MacroActionCard({
  index,
  action,
  outputs,
  allSegments,
  canMoveUp,
  canMoveDown,
  onMoveUp,
  onMoveDown,
  onChange,
  onRemove,
}: MacroActionCardProps) {
  const baseId = useId();
  const targetPinId = `${baseId}-target`;
  const actionHeadingId = `${baseId}-heading`;
  const pinsPwmResolution = useIoTStore((state) => state.pinsPwmResolution);

  const isHttpAction = action.actionKind === "http";
  const isNotifyAction = action.actionKind === "notify";
  const matchedOutput = outputs.find((seg) => seg.pin.trim() === action.targetPin.trim());
  const isAnalogTarget = !isHttpAction && !isNotifyAction && isAnalogOutputSegment(matchedOutput);
  const isLightingTarget =
    !isHttpAction && !isNotifyAction && isLightingOutputSegment(matchedOutput);

  const pwmResolution = clampPwmResolution(
    pinsPwmResolution[action.targetPin] ?? matchedOutput?.pwmResolution,
  );

  const actionConditions = getMacroActionConditions(action);
  const activeConditionsCount = actionConditions.filter((c) => c.enabled !== false).length;

  const badgeLabel = isHttpAction
    ? `درخواست ${action.httpRequest?.method ?? "GET"}`
    : isNotifyAction
      ? "اعلان داشبورد"
      : isAnalogTarget
        ? "خروجی آنالوگ"
        : "خروجی دیجیتال";

  const handleActionKindChange = (nextKind: MacroActionKind) => {
    if (nextKind === "notify") {
      onChange({
        actionKind: "notify",
        targetPin: "",
        actionOn: true,
        analogMode: undefined,
        targetValue: undefined,
        stepDelta: undefined,
        stepUnit: undefined,
        powerToggle: undefined,
        effectConfig: undefined,
        httpRequest: undefined,
        notifyMessage: action.notifyMessage ?? "عملیات با موفقیت انجام شد.",
        notifyTone: action.notifyTone ?? "success",
        actionType: action.actionType === 2 ? undefined : action.actionType,
        delay: action.actionType === 2 ? undefined : action.delay,
        periodicIntervalSec: action.actionType === 2 ? undefined : action.periodicIntervalSec,
      });

      return;
    }

    if (nextKind === "http") {
      onChange({
        actionKind: "http",
        actionType: action.actionType === 2 ? undefined : action.actionType,
        delay: action.actionType === 2 ? undefined : action.delay,
        periodicIntervalSec: action.actionType === 2 ? undefined : action.periodicIntervalSec,
        effectConfig: undefined,
        notifyMessage: undefined,
        notifyTone: undefined,
        targetPin: "",
        actionOn: true,
        targetValue: undefined,
        analogMode: undefined,
        stepDelta: undefined,
        stepUnit: undefined,
        powerToggle: undefined,
        httpRequest: action.httpRequest ?? {
          method: "POST",
          url: "",
          contentType: "application/json",
          timeoutMs: DEFAULT_MACRO_HTTP_TIMEOUT_MS,
        },
      });

      return;
    }

    const fallbackSeg = matchedOutput ?? outputs[0];

    if (!fallbackSeg) return;

    const nextIsAnalog = isAnalogOutputSegment(fallbackSeg);

    const nextRes = clampPwmResolution(
      pinsPwmResolution[fallbackSeg.pin] ?? fallbackSeg.pwmResolution,
    );

    onChange({
      actionKind: "segment",
      httpRequest: undefined,
      actionType: undefined,
      delay: undefined,
      periodicIntervalSec: undefined,
      effectConfig: undefined,
      notifyMessage: undefined,
      notifyTone: undefined,
      targetPin: fallbackSeg.pin,
      actionOn: true,
      analogMode: nextIsAnalog ? "set" : undefined,
      targetValue: nextIsAnalog ? percentToAnalogDuty(50, nextRes) : undefined,
      stepDelta: undefined,
      stepUnit: undefined,
      powerToggle: undefined,
    });
  };

  const handleTargetPinChange = (nextPin: string) => {
    const nextSegment = outputs.find((seg) => seg.pin.trim() === nextPin.trim());

    if (isAnalogOutputSegment(nextSegment)) {
      const nextRes = clampPwmResolution(pinsPwmResolution[nextPin] ?? nextSegment?.pwmResolution);

      const nextDuty = hasExplicitAnalogTargetValue(action.targetValue)
        ? action.targetValue
        : percentToAnalogDuty(50, nextRes);

      onChange({
        targetPin: nextPin,
        analogMode: "set",
        effectConfig: undefined,
        targetValue: nextDuty,
        actionOn: nextDuty > 0,
        stepDelta: undefined,
        stepUnit: undefined,
        powerToggle: undefined,
      });

      return;
    }

    onChange({
      targetPin: nextPin,
      targetValue: undefined,
      analogMode: undefined,
      effectConfig: undefined,
      stepDelta: undefined,
      stepUnit: undefined,
      powerToggle: undefined,
    });
  };

  return (
    <section
      aria-labelledby={actionHeadingId}
      className="min-w-0 space-y-3 rounded-xl border border-border-color bg-card-bg-solid p-2.5 sm:space-y-4 sm:p-4"
    >
      <div className="flex min-w-0 flex-col gap-2 border-b border-border-color/70 pb-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-1">
          <h4
            id={actionHeadingId}
            className="heading-subgroup inline-flex min-h-6 items-center rounded-md border border-border-color bg-bg-primary px-1.5 py-0.5 font-mono tabular-nums"
          >
            عملیات {index + 1}
          </h4>
          <span className="inline-flex h-6 min-w-0 items-center truncate rounded-md border border-border-color bg-secondary px-1.5 text-xs font-medium text-text-secondary">
            {badgeLabel}
          </span>
          {activeConditionsCount > 0 && (
            <span className="inline-flex h-6 items-center rounded-md border border-accent3/40 bg-accent3/15 px-1.5 text-xs font-semibold text-accent3">
              {activeConditionsCount === 1 ? "شرط‌دار" : `${activeConditionsCount} شرط`}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            disabled={!canMoveUp}
            onClick={onMoveUp}
            aria-label={`انتقال عملیات ${index + 1} به بالا`}
            className="min-h-10 min-w-10 shrink-0 sm:min-h-8 sm:min-w-8"
          >
            <ArrowUp className="size-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            disabled={!canMoveDown}
            onClick={onMoveDown}
            aria-label={`انتقال عملیات ${index + 1} به پایین`}
            className="min-h-10 min-w-10 shrink-0 sm:min-h-8 sm:min-w-8"
          >
            <ArrowDown className="size-4" aria-hidden="true" />
          </Button>
          <DeleteButton
            size="sm"
            resetAfter={0}
            onConfirm={onRemove}
            label={`حذف عملیات ${index + 1}`}
            classNames={{ tile: "min-h-10 min-w-10 sm:min-h-8 sm:min-w-8" }}
          />
        </div>
      </div>

      {/* Action Kind Switcher: GPIO Segment vs HTTP/HTTPS Request */}
      <Tabs
        value={isNotifyAction ? "notify" : isHttpAction ? "http" : "segment"}
        onValueChange={handleActionKindChange}
        variant="pill"
        icons="selected"
        sound
      >
        <TabsList
          aria-label={`نوع عملیات ${index + 1}`}
          className="grid w-full grid-cols-3 gap-1 rounded-xl border border-border-color bg-bg-primary p-1"
        >
          <TabsTrigger
            value="segment"
            disabled={!outputs.length}
            icon={<Cpu className="size-3.5 shrink-0" aria-hidden="true" />}
            className="min-h-10 w-full min-w-0 gap-1.5 whitespace-normal px-2 py-1 text-center text-xs font-semibold leading-4 sm:px-3 sm:text-sm sm:leading-5"
          >
            کنترل قطعه
          </TabsTrigger>
          <TabsTrigger
            value="notify"
            className="min-h-10 w-full min-w-0 px-1 text-xs font-semibold sm:px-2 sm:text-sm"
          >
            اعلان
          </TabsTrigger>
          <TabsTrigger
            value="http"
            icon={<Globe className="size-3.5 shrink-0" aria-hidden="true" />}
            className="min-h-10 w-full min-w-0 gap-1.5 whitespace-normal px-2 py-1 text-center text-xs font-semibold leading-4 sm:px-3 sm:text-sm sm:leading-5"
          >
            درخواست HTTP
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {isHttpAction ? (
        <MacroHttpActionFields
          index={index}
          {...(action.httpRequest !== undefined ? { request: action.httpRequest } : {})}
          onChange={(httpRequest) => onChange({ httpRequest })}
        />
      ) : isNotifyAction ? (
        <div className="space-y-2 rounded-xl border border-border-color bg-bg-primary/60 p-2.5">
          <div className="space-y-1">
            <Label htmlFor={`${baseId}-notify-message`} className="text-xs font-semibold">
              متن اعلان
            </Label>
            <Input
              id={`${baseId}-notify-message`}
              value={action.notifyMessage ?? ""}
              maxLength={200}
              onChange={(event) => onChange({ notifyMessage: event.target.value })}
              placeholder="متن اعلان را وارد کن"
              className="min-h-10 bg-card-bg-solid"
            />
            <p className="text-micro text-text-muted">
              حداکثر 200 نویسه؛ فقط هنگام باز بودن داشبورد نمایش داده می‌شود.
            </p>
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${baseId}-notify-tone`} className="text-xs font-semibold">
              نوع اعلان
            </Label>
            <Select
              id={`${baseId}-notify-tone`}
              value={action.notifyTone ?? "info"}
              onChange={(event) => {
                const value = event.target.value;

                onChange({
                  notifyTone:
                    value === "success"
                      ? "success"
                      : value === "warning"
                        ? "warning"
                        : value === "error"
                          ? "error"
                          : "info",
                });
              }}
              className="min-h-10 bg-card-bg-solid"
            >
              <option value="info">اطلاع‌رسانی</option>
              <option value="success">موفقیت</option>
              <option value="warning">هشدار</option>
              <option value="error">خطا</option>
            </Select>
          </div>
        </div>
      ) : (
        <>
          {/* Target Output Selection */}
          <div className="space-y-1.5">
            <Label htmlFor={targetPinId} className="text-xs font-semibold">
              قطعه هدف
            </Label>
            <Select
              id={targetPinId}
              aria-label={`پایه عملیات ${index + 1}`}
              value={action.targetPin}
              onChange={(event) => handleTargetPinChange(event.target.value)}
              className="min-h-10 bg-bg-primary text-ui sm:text-sm"
            >
              {outputs.map((segment) => (
                <option key={segment.id} value={segment.pin}>
                  {segment.title} — GPIO {segment.pin} (
                  {isAnalogOutputSegment(segment) ? "PWM آنالوگ" : "دیجیتال"})
                </option>
              ))}
            </Select>
          </div>

          {/* Target Action Value: Analog (Set / Step / Power) vs Digital ON/OFF */}
          {isAnalogTarget ? (
            <MacroAnalogActionFields
              index={index}
              action={action}
              pwmResolution={pwmResolution}
              allowLightingEffect={isLightingTarget}
              executionTarget="dashboard"
              onSelectEffect={(effectConfig) =>
                onChange({
                  analogMode: "effect",
                  actionOn: true,
                  targetValue: undefined,
                  actionType: undefined,
                  delay: undefined,
                  periodicIntervalSec: undefined,
                  stepDelta: undefined,
                  stepUnit: undefined,
                  powerToggle: undefined,
                  effectConfig,
                })
              }
              onChange={onChange}
            />
          ) : (
            <div className="space-y-2">
              {isLightingTarget && (
                <div className="space-y-1.5">
                  <Label htmlFor={`${baseId}-digital-effect`} className="text-xs font-semibold">
                    حالت خروجی روشنایی
                  </Label>
                  <Select
                    id={`${baseId}-digital-effect`}
                    value={action.analogMode === "effect" ? "effect" : "power"}
                    onChange={(event) => {
                      if (event.target.value === "effect") {
                        onChange({
                          analogMode: "effect",
                          actionOn: true,
                          actionType: undefined,
                          delay: undefined,
                          periodicIntervalSec: undefined,
                          powerToggle: undefined,
                          effectConfig: normalizeRuleEffectConfig(action.effectConfig, false),
                        });
                      } else {
                        onChange({
                          analogMode: undefined,
                          effectConfig: undefined,
                          powerToggle: undefined,
                          actionOn: true,
                        });
                      }
                    }}
                    className="min-h-10 bg-bg-primary"
                  >
                    <option value="power">روشن / خاموش</option>
                    <option value="effect">افکت چشمک‌زن</option>
                  </Select>
                </div>
              )}
              {action.analogMode === "effect" && isLightingTarget ? (
                <RuleEffectActionFields
                  index={index + 1}
                  isAnalog={false}
                  {...(action.effectConfig !== undefined ? { value: action.effectConfig } : {})}
                  executionTarget="dashboard"
                  onChange={(effectConfig) => onChange({ effectConfig })}
                />
              ) : (
                <fieldset className="min-w-0 space-y-1.5 rounded-xl border border-border-color bg-bg-primary p-2">
                  <legend className="px-1 text-xs font-semibold text-text-secondary">
                    وضعیت خروجی
                  </legend>
                  <div className="grid grid-cols-3 gap-1.5">
                    <Button
                      type="button"
                      variant={!action.powerToggle && action.actionOn ? "accent" : "outline"}
                      size="sm"
                      aria-pressed={!action.powerToggle && action.actionOn}
                      onClick={() =>
                        onChange({ actionOn: true, powerToggle: undefined, targetValue: undefined })
                      }
                      className="min-h-10 w-full text-xs font-semibold sm:min-h-9 sm:text-sm"
                    >
                      روشن
                    </Button>
                    <Button
                      type="button"
                      variant={!action.powerToggle && !action.actionOn ? "accent" : "outline"}
                      size="sm"
                      aria-pressed={!action.powerToggle && !action.actionOn}
                      onClick={() =>
                        onChange({
                          actionOn: false,
                          powerToggle: undefined,
                          targetValue: undefined,
                        })
                      }
                      className="min-h-10 w-full text-xs font-semibold sm:min-h-9 sm:text-sm"
                    >
                      خاموش
                    </Button>
                    <Button
                      type="button"
                      variant={action.powerToggle ? "accent" : "outline"}
                      size="sm"
                      aria-pressed={Boolean(action.powerToggle)}
                      onClick={() =>
                        onChange({ actionOn: true, powerToggle: true, targetValue: undefined })
                      }
                      className="min-h-10 w-full text-xs font-semibold sm:min-h-9 sm:text-sm"
                    >
                      تغییر وضعیت
                    </Button>
                  </div>
                  {action.powerToggle && (
                    <p className="text-micro leading-5 text-text-muted">
                      وضعیت فعلی خروجی در لحظه اجرای دکمه معکوس می‌شود.
                    </p>
                  )}
                </fieldset>
              )}
            </div>
          )}
        </>
      )}

      <MacroTimingFields action={action} index={index + 1} onChange={onChange} />

      {/* Per-Action Dashboard Condition */}
      <MacroConditionEditor
        index={index}
        conditions={actionConditions}
        {...(action.conditionLogic !== undefined
          ? { conditionLogic: action.conditionLogic }
          : {})}
        segments={allSegments}
        onChange={(nextConditions, nextLogic) =>
          onChange({
            condition: undefined,
            conditions: nextConditions.length > 0 ? nextConditions : undefined,
            conditionLogic: nextConditions.length > 1 ? nextLogic : undefined,
          })
        }
      />
    </section>
  );
}
