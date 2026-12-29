"use client";

import {
  ArrowUpDown,
  Power,
  SlidersHorizontal,
  Sparkles,
} from "@/components/ui/dashboard-direct-icons";
import { useEffect, useId, useState } from "react";
import { DashboardSlider } from "@/components/motion/dashboard-slider";
import { Tabs, TabsList, TabsTrigger } from "@/components/motion/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { MacroAction, MacroAnalogMode, MacroAnalogStepUnit } from "@/features/iot";
import {
  analogDutyToPercent,
  clampAnalogValue,
  getAnalogMaxDuty,
  hasExplicitAnalogTargetValue,
  normalizeRuleEffectConfig,
  percentToAnalogDuty,
  RuleEffectActionFields,
  type RuleEffectConfig,
} from "@/features/iot";
import { isJsonNumber } from "@/lib/json";

type AnalogTabMode = MacroAnalogMode | "effect";

export interface AnalogControlActionValue {
  targetPin: string;
  actionOn: boolean;
  targetValue?: number | null | undefined;
  analogMode?: AnalogTabMode | undefined;
  stepDelta?: number | undefined;
  stepUnit?: MacroAnalogStepUnit | undefined;
  powerToggle?: boolean | undefined;
  effectConfig?: RuleEffectConfig | undefined;
}

interface MacroAnalogActionFieldsProps {
  index: number;
  action: AnalogControlActionValue;
  pwmResolution: number;
  allowLightingEffect?: boolean;
  executionTarget?: "hardware" | "dashboard";
  onSelectEffect?: (effect: RuleEffectConfig) => void;
  onChange: (updates: { [K in keyof MacroAction]?: MacroAction[K] | undefined }) => void;
}

const PERCENT_PRESETS = [0, 25, 50, 75, 100] as const;
const STEP_PERCENT_PRESETS = [-25, -10, -5, 5, 10, 25] as const;

export function MacroAnalogActionFields({
  index,
  action,
  pwmResolution,
  allowLightingEffect = false,
  executionTarget = "hardware",
  onSelectEffect,
  onChange,
}: MacroAnalogActionFieldsProps) {
  const baseId = useId();
  const stepInputId = `${baseId}-step`;
  const rawInputId = `${baseId}-raw`;

  const maxDuty = getAnalogMaxDuty(pwmResolution);

  const mode: AnalogTabMode =
    action.analogMode === "effect" && allowLightingEffect
      ? "effect"
      : action.analogMode === "step" || action.analogMode === "power"
        ? action.analogMode
        : "set";

  const currentDuty = hasExplicitAnalogTargetValue(action.targetValue)
    ? clampAnalogValue(action.targetValue, pwmResolution)
    : action.actionOn
      ? percentToAnalogDuty(50, pwmResolution)
      : 0;

  const currentPercent = analogDutyToPercent(currentDuty, pwmResolution);

  const stepUnit: MacroAnalogStepUnit = action.stepUnit === "raw" ? "raw" : "percent";
  const stepDelta = isJsonNumber(action.stepDelta) ? action.stepDelta : 10;
  const maxStepBound = stepUnit === "percent" ? 100 : maxDuty;
  const [stepDraft, setStepDraft] = useState<string>(String(stepDelta));

  useEffect(() => {
    setStepDraft(String(stepDelta));
  }, [stepDelta]);

  const handleModeChange = (nextMode: AnalogTabMode) => {
    if (nextMode === mode) return;

    if (nextMode === "effect" && allowLightingEffect && onSelectEffect) {
      onSelectEffect(normalizeRuleEffectConfig(action.effectConfig, true));

      return;
    }

    if (nextMode === "set") {
      onChange({
        analogMode: "set",
        targetValue: currentDuty,
        actionOn: currentDuty > 0,
        stepDelta: undefined,
        stepUnit: undefined,
        powerToggle: undefined,
      });

      return;
    }

    if (nextMode === "step") {
      onChange({
        analogMode: "step",
        stepDelta:
          Number.isFinite(action.stepDelta) && action.stepDelta !== 0 ? action.stepDelta : 10,
        stepUnit: action.stepUnit === "raw" ? "raw" : "percent",
        targetValue: undefined,
        powerToggle: undefined,
        actionOn: true,
      });

      return;
    }

    onChange({
      analogMode: "power",
      powerToggle: action.powerToggle ?? true,
      actionOn: action.powerToggle === false ? action.actionOn : true,
      targetValue: undefined,
      stepDelta: undefined,
      stepUnit: undefined,
    });
  };

  return (
    <div className="min-w-0 space-y-3 text-xs sm:space-y-4">
      <Tabs value={mode} onValueChange={handleModeChange} variant="pill" icons="selected" sound>
        <TabsList
          aria-label={`حالت کنترل آنالوگ عملیات ${index + 1}`}
          className={`grid w-full min-w-0 gap-0.5 rounded-lg border border-border-color bg-bg-primary p-0.5 ${allowLightingEffect ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-1 min-[360px]:grid-cols-3"}`}
        >
          <TabsTrigger
            value="set"
            icon={<SlidersHorizontal className="size-3 shrink-0 sm:size-3.5" aria-hidden="true" />}
            className="min-h-10 w-full min-w-0 gap-1 whitespace-normal px-1.5 py-1 text-center text-xs font-semibold leading-4 sm:gap-1.5 sm:px-2.5 sm:text-sm sm:leading-5"
          >
            مقدار دقیق
          </TabsTrigger>
          <TabsTrigger
            value="step"
            icon={<ArrowUpDown className="size-3 shrink-0 sm:size-3.5" aria-hidden="true" />}
            className="min-h-10 w-full min-w-0 gap-1 whitespace-normal px-1.5 py-1 text-center text-xs font-semibold leading-4 sm:gap-1.5 sm:px-2.5 sm:text-sm sm:leading-5"
          >
            تغییر پله‌ای
          </TabsTrigger>
          <TabsTrigger
            value="power"
            icon={<Power className="size-3 shrink-0 sm:size-3.5" aria-hidden="true" />}
            className="min-h-10 w-full min-w-0 gap-1 whitespace-normal px-1.5 py-1 text-center text-xs font-semibold leading-4 sm:gap-1.5 sm:px-2.5 sm:text-sm sm:leading-5"
          >
            روشن/خاموش
          </TabsTrigger>
          {allowLightingEffect && (
            <TabsTrigger
              value="effect"
              icon={<Sparkles className="size-3 shrink-0 sm:size-3.5" aria-hidden="true" />}
              className="min-h-10 w-full min-w-0 gap-1 whitespace-normal px-1.5 py-1 text-center text-xs font-semibold leading-4 sm:gap-1.5 sm:px-2.5 sm:text-sm sm:leading-5"
            >
              افکت نوری
            </TabsTrigger>
          )}
        </TabsList>
      </Tabs>

      {mode === "effect" && allowLightingEffect && (
        <RuleEffectActionFields
          index={index + 1}
          isAnalog
          {...(action.effectConfig !== undefined ? { value: action.effectConfig } : {})}
          executionTarget={executionTarget}
          onChange={(nextEffect) => {
            onSelectEffect?.(nextEffect);
          }}
        />
      )}

      {mode === "set" && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <span className="text-xs font-semibold text-text-secondary">
              شدت هدف ({pwmResolution} بیت)
            </span>
            <span dir="ltr" className="font-mono text-xs font-semibold tabular-nums text-accent3">
              {currentPercent}% ({currentDuty}/{maxDuty})
            </span>
          </div>

          <DashboardSlider
            defaultVariant="range"
            min={0}
            max={maxDuty}
            step={1}
            value={currentDuty}
            onValueChange={(nextDuty) => {
              const clamped = clampAnalogValue(nextDuty, pwmResolution);
              onChange({ analogMode: "set", targetValue: clamped, actionOn: clamped > 0 });
            }}
            label="شدت خروجی"
            format={(val) => `${analogDutyToPercent(val, pwmResolution)}%`}
            unit="%"
            rulerScale={{
              min: 0,
              max: 100,
              step: 1,
              majorEvery: 10,
              unit: "%",
              toDisplay: (raw) => analogDutyToPercent(raw, pwmResolution),
              fromDisplay: (pct) => percentToAnalogDuty(pct, pwmResolution),
            }}
            aria-label={`شدت PWM عملیات ${index + 1}`}
            formatValueText={(val) => `${analogDutyToPercent(val, pwmResolution)} درصد`}
          />

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div
              className="flex flex-wrap gap-1 min-[360px]:grid min-[360px]:grid-cols-5"
              dir="ltr"
            >
              {PERCENT_PRESETS.map((pct) => {
                const presetDuty = percentToAnalogDuty(pct, pwmResolution);
                const selected = currentPercent === pct;

                return (
                  <Button
                    key={pct}
                    type="button"
                    size="sm"
                    variant={selected ? "accent" : "outline"}
                    aria-pressed={selected}
                    onClick={() =>
                      onChange({
                        analogMode: "set",
                        targetValue: presetDuty,
                        actionOn: presetDuty > 0,
                      })
                    }
                    className="min-h-10 min-w-[3.25rem] flex-1 px-1.5 font-mono text-xs tabular-nums min-[360px]:min-w-0 min-[360px]:px-1 sm:min-h-9 sm:px-2"
                  >
                    {pct}%
                  </Button>
                );
              })}
            </div>
            <div className="flex min-w-0 items-center justify-between gap-2 sm:justify-end sm:gap-1.5">
              <Label
                htmlFor={rawInputId}
                className="shrink-0 text-xs font-medium text-text-secondary"
              >
                مقدار خام
              </Label>
              <Input
                id={rawInputId}
                type="number"
                dir="ltr"
                min={0}
                max={maxDuty}
                value={currentDuty}
                onChange={(e) => {
                  const parsed = Number.parseInt(e.target.value, 10);

                  const clamped = clampAnalogValue(
                    Number.isFinite(parsed) ? parsed : 0,
                    pwmResolution,
                  );

                  onChange({ analogMode: "set", targetValue: clamped, actionOn: clamped > 0 });
                }}
                className="h-10 w-24 shrink-0 bg-card-bg-solid px-2 font-mono text-base tabular-nums sm:h-9 sm:text-sm"
              />
            </div>
          </div>
        </div>
      )}

      {mode === "step" && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-0.5 rounded-lg border border-border-color bg-card-bg-solid p-0.5">
            <Button
              type="button"
              size="sm"
              variant={stepUnit === "percent" ? "accent" : "outline"}
              aria-pressed={stepUnit === "percent"}
              onClick={() => onChange({ analogMode: "step", stepUnit: "percent" })}
              className="min-h-10 w-full px-1.5 text-xs font-semibold sm:min-h-9 sm:px-2"
            >
              درصدی (٪)
            </Button>
            <Button
              type="button"
              size="sm"
              variant={stepUnit === "raw" ? "accent" : "outline"}
              aria-pressed={stepUnit === "raw"}
              onClick={() => onChange({ analogMode: "step", stepUnit: "raw" })}
              className="min-h-10 w-full px-1.5 font-mono text-xs font-semibold tabular-nums sm:min-h-9 sm:px-2"
            >
              خام (0..{maxDuty})
            </Button>
          </div>

          <div className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
              <Label htmlFor={stepInputId} className="text-xs font-semibold text-text-secondary">
                مقدار گام ({stepUnit === "percent" ? "درصد" : "خام"})
              </Label>
              <span dir="ltr" className="font-mono text-xs text-text-muted tabular-nums">
                -{maxStepBound} .. +{maxStepBound}
              </span>
            </div>
            <Input
              id={stepInputId}
              type="number"
              dir="ltr"
              min={-maxStepBound}
              max={maxStepBound}
              value={stepDraft}
              onChange={(e) => {
                const raw = e.target.value;
                setStepDraft(raw);

                if (raw === "" || raw === "-" || raw === "+") return;

                const parsed = Number.parseInt(raw, 10);

                if (!Number.isFinite(parsed)) return;

                const clamped = Math.min(maxStepBound, Math.max(-maxStepBound, parsed));
                onChange({
                  analogMode: "step",
                  stepUnit,
                  stepDelta: clamped,
                });
              }}
              onBlur={() => {
                setStepDraft(String(stepDelta));
              }}
              className="min-h-10 bg-card-bg-solid font-mono text-base tabular-nums sm:min-h-9 sm:text-sm"
            />
          </div>

          <div
            className="grid grid-cols-2 gap-1 min-[360px]:grid-cols-3 sm:flex sm:flex-wrap sm:items-center sm:gap-1.5"
            dir="ltr"
          >
            {STEP_PERCENT_PRESETS.map((delta) => {
              const targetDelta =
                stepUnit === "percent"
                  ? delta
                  : (delta < 0 ? -1 : 1) *
                    Math.max(1, percentToAnalogDuty(Math.abs(delta), pwmResolution));

              const isSelected = stepDelta === targetDelta;

              return (
                <Button
                  key={delta}
                  type="button"
                  size="sm"
                  variant={isSelected ? "accent" : "outline"}
                  aria-pressed={isSelected}
                  onClick={() =>
                    onChange({
                      analogMode: "step",
                      stepUnit,
                      stepDelta: targetDelta,
                    })
                  }
                  className="min-h-10 min-w-0 px-1 font-mono text-xs tabular-nums sm:min-h-9 sm:px-2"
                >
                  {targetDelta > 0 ? `+${targetDelta}` : targetDelta}
                  {stepUnit === "percent" ? "%" : ""}
                </Button>
              );
            })}
          </div>
        </div>
      )}

      {mode === "power" && (
        <div className="space-y-2">
          <div className="grid grid-cols-1 gap-1 rounded-lg border border-border-color bg-card-bg-solid p-0.5 min-[360px]:grid-cols-3 min-[360px]:gap-0.5">
            <Button
              type="button"
              size="sm"
              variant={!action.powerToggle && action.actionOn ? "accent" : "outline"}
              aria-pressed={!action.powerToggle && action.actionOn}
              onClick={() =>
                onChange({
                  analogMode: "power",
                  powerToggle: false,
                  actionOn: true,
                  targetValue: undefined,
                })
              }
              className="min-h-10 w-full px-1 text-xs font-semibold sm:min-h-9 sm:px-2"
            >
              روشن
            </Button>
            <Button
              type="button"
              size="sm"
              variant={!action.powerToggle && !action.actionOn ? "accent" : "outline"}
              aria-pressed={!action.powerToggle && !action.actionOn}
              onClick={() =>
                onChange({
                  analogMode: "power",
                  powerToggle: false,
                  actionOn: false,
                  targetValue: undefined,
                })
              }
              className="min-h-10 w-full px-1 text-xs font-semibold sm:min-h-9 sm:px-2"
            >
              خاموش
            </Button>
            <Button
              type="button"
              size="sm"
              variant={action.powerToggle ? "accent" : "outline"}
              aria-pressed={Boolean(action.powerToggle)}
              onClick={() =>
                onChange({
                  analogMode: "power",
                  powerToggle: true,
                  actionOn: true,
                  targetValue: undefined,
                })
              }
              className="min-h-10 w-full px-1 text-xs font-semibold sm:min-h-9 sm:px-2"
            >
              معکوس
            </Button>
          </div>
          <p className="text-xs leading-5 text-text-muted">
            شدت PWM ذخیره‌شده حفظ می‌شود و تنها وضعیت روشن یا خاموش خروجی ارسال می‌گردد.
          </p>
        </div>
      )}
    </div>
  );
}
