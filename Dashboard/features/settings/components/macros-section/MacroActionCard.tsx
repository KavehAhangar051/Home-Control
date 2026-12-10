"use client";

import { ArrowDown, ArrowUp, Cpu, Globe } from "lucide-react";
import { useId } from "react";
import { Tabs, TabsList, TabsTrigger } from "@/components/motion/tabs";
import { Button } from "@/components/ui/button";
import { DeleteButton } from "@/components/ui/delete-button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { MacroAction, MacroActionKind, Segment } from "@/features/iot";
import { useIoTStore } from "@/features/iot";
import {
  clampPwmResolution,
  hasExplicitAnalogTargetValue,
  isAnalogOutputSegment,
  percentToAnalogDuty,
} from "@/features/iot";
import { DEFAULT_MACRO_HTTP_TIMEOUT_MS, getMacroActionConditions } from "@/features/iot";
import { MacroAnalogActionFields } from "./MacroAnalogActionFields";
import { MacroConditionEditor } from "./MacroConditionEditor";
import { MacroHttpActionFields } from "./MacroHttpActionFields";

interface MacroActionCardProps {
  index: number;
  action: MacroAction;
  outputs: readonly Segment[];
  allSegments: readonly Segment[];
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onChange: (updates: Partial<MacroAction>) => void;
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
  const matchedOutput = outputs.find((seg) => seg.pin.trim() === action.targetPin.trim());
  const isAnalogTarget = !isHttpAction && isAnalogOutputSegment(matchedOutput);

  const pwmResolution = clampPwmResolution(
    pinsPwmResolution[action.targetPin] ?? matchedOutput?.pwmResolution,
  );

  const actionConditions = getMacroActionConditions(action);
  const activeConditionsCount = actionConditions.filter((c) => c.enabled !== false).length;

  const badgeLabel = isHttpAction
    ? `درخواست ${action.httpRequest?.method ?? "GET"}`
    : isAnalogTarget
      ? "خروجی آنالوگ"
      : "خروجی دیجیتال";

  const handleActionKindChange = (nextKind: MacroActionKind) => {
    if (nextKind === "http") {
      onChange({
        actionKind: "http",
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
      actionKind: undefined,
      httpRequest: undefined,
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
            className="inline-flex h-6 items-center rounded-md border border-border-color bg-bg-primary px-1.5 font-mono text-xs font-semibold tabular-nums text-text-primary"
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
            className="min-h-11 min-w-11 shrink-0 sm:min-h-8 sm:min-w-8"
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
            className="min-h-11 min-w-11 shrink-0 sm:min-h-8 sm:min-w-8"
          >
            <ArrowDown className="size-4" aria-hidden="true" />
          </Button>
          <DeleteButton
            size="sm"
            resetAfter={0}
            onConfirm={onRemove}
            label={`حذف عملیات ${index + 1}`}
            classNames={{ tile: "min-h-11 min-w-11 sm:min-h-8 sm:min-w-8" }}
          />
        </div>
      </div>

      {/* Action Kind Switcher: GPIO Segment vs HTTP/HTTPS Request */}
      <Tabs
        value={isHttpAction ? "http" : "segment"}
        onValueChange={handleActionKindChange}
        variant="pill"
        icons="selected"
        sound
      >
        <TabsList
          aria-label={`نوع عملیات ${index + 1}`}
          className="grid w-full grid-cols-2 gap-1 rounded-xl border border-border-color bg-bg-primary p-1"
        >
          <TabsTrigger
            value="segment"
            disabled={!outputs.length}
            icon={<Cpu className="size-3.5 shrink-0" aria-hidden="true" />}
            className="min-h-11 w-full min-w-0 gap-1.5 whitespace-normal px-2 py-1.5 text-center text-xs font-semibold leading-4 sm:px-3 sm:text-sm sm:leading-5"
          >
            کنترل قطعه
          </TabsTrigger>
          <TabsTrigger
            value="http"
            icon={<Globe className="size-3.5 shrink-0" aria-hidden="true" />}
            className="min-h-11 w-full min-w-0 gap-1.5 whitespace-normal px-2 py-1.5 text-center text-xs font-semibold leading-4 sm:px-3 sm:text-sm sm:leading-5"
          >
            درخواست HTTP
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {isHttpAction ? (
        <MacroHttpActionFields
          index={index}
          request={action.httpRequest}
          onChange={(httpRequest) => onChange({ httpRequest })}
        />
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
              className="min-h-11 bg-bg-primary text-base sm:text-sm"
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
              onChange={onChange}
            />
          ) : (
            <fieldset className="min-w-0 space-y-1.5 rounded-xl border border-border-color bg-bg-primary p-2">
              <legend className="px-1 text-xs font-semibold text-text-secondary">
                وضعیت خروجی
              </legend>
              <div className="grid grid-cols-2 gap-1.5">
                <Button
                  type="button"
                  variant={action.actionOn ? "accent" : "outline"}
                  size="sm"
                  aria-pressed={action.actionOn}
                  onClick={() => onChange({ actionOn: true, targetValue: undefined })}
                  className="min-h-11 w-full text-xs font-semibold sm:min-h-9 sm:text-sm"
                >
                  روشن
                </Button>
                <Button
                  type="button"
                  variant={!action.actionOn ? "accent" : "outline"}
                  size="sm"
                  aria-pressed={!action.actionOn}
                  onClick={() => onChange({ actionOn: false, targetValue: undefined })}
                  className="min-h-11 w-full text-xs font-semibold sm:min-h-9 sm:text-sm"
                >
                  خاموش
                </Button>
              </div>
            </fieldset>
          )}
        </>
      )}

      {/* Per-Action Dashboard Condition */}
      <MacroConditionEditor
        index={index}
        conditions={actionConditions}
        conditionLogic={action.conditionLogic}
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
