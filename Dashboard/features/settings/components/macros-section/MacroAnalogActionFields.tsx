"use client";

import { ArrowUpDown, Power, SlidersHorizontal, Sparkles } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { DashboardSlider } from "@/components/motion/dashboard-slider";
import { Tabs, TabsList, TabsTrigger } from "@/components/motion/tabs";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type {
  MacroAction,
  MacroAnalogMode,
  MacroAnalogStepUnit,
} from "@/features/iot/hooks/store/types";
import {
  analogDutyToPercent,
  clampAnalogValue,
  getAnalogMaxDuty,
  hasExplicitAnalogTargetValue,
  percentToAnalogDuty,
} from "@/features/iot/utils/analogOutput";
import {
  normalizeRuleEffectConfig,
  type RuleEffectConfig,
} from "@/features/iot/utils/outputDevice";
import { RuleEffectActionFields } from "@/features/settings/components/conditions-section/RuleEffectActionFields";
import { isJsonNumber } from "@/lib/json";

type AnalogTabMode = MacroAnalogMode | "effect";

export interface AnalogControlActionValue {
  targetPin: string;
  actionOn: boolean;
  targetValue?: number | null;
  analogMode?: AnalogTabMode;
  stepDelta?: number;
  stepUnit?: MacroAnalogStepUnit;
  powerToggle?: boolean;
  effectConfig?: RuleEffectConfig;
}

interface MacroAnalogActionFieldsProps {
  index: number;
  action: AnalogControlActionValue;
  pwmResolution: number;
  allowLightingEffect?: boolean;
  onSelectEffect?: (effect: RuleEffectConfig) => void;
  onChange: (updates: Partial<MacroAction>) => void;
}

const PERCENT_PRESETS = [0, 25, 50, 75, 100] as const;
const STEP_PERCENT_PRESETS = [-25, -10, -5, 5, 10, 25] as const;

export function MacroAnalogActionFields({
  index,
  action,
  pwmResolution,
  allowLightingEffect = false,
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
    <div className="space-y-4 text-xs">
      <Tabs value={mode} onValueChange={handleModeChange} variant="pill" icons="selected" sound>
        <TabsList
          aria-label={`حالت کنترل آنالوگ عملیات ${index + 1}`}
          className={`grid w-full min-w-0 gap-1 rounded-xl border border-border-color bg-bg-primary p-1 ${allowLightingEffect ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3"}`}
        >
          <TabsTrigger
            value="set"
            icon={<SlidersHorizontal className="size-3.5 shrink-0" aria-hidden="true" />}
            className="min-h-12 w-full min-w-0 whitespace-normal px-2 py-2 text-center text-xs font-semibold leading-5 sm:min-h-11 sm:px-2.5 sm:text-sm"
          >
            مقدار دقیق
          </TabsTrigger>
          <TabsTrigger
            value="step"
            icon={<ArrowUpDown className="size-3.5 shrink-0" aria-hidden="true" />}
            className="min-h-12 w-full min-w-0 whitespace-normal px-2 py-2 text-center text-xs font-semibold leading-5 sm:min-h-11 sm:px-2.5 sm:text-sm"
          >
            تغییر پله‌ای
          </TabsTrigger>
          <TabsTrigger
            value="power"
            icon={<Power className="size-3.5 shrink-0" aria-hidden="true" />}
            className="min-h-12 w-full min-w-0 whitespace-normal px-2 py-2 text-center text-xs font-semibold leading-5 sm:min-h-11 sm:px-2.5 sm:text-sm"
          >
            روشن/خاموش
          </TabsTrigger>
          {allowLightingEffect && (
            <TabsTrigger
              value="effect"
              icon={<Sparkles className="size-3.5 shrink-0" aria-hidden="true" />}
              className="min-h-12 w-full min-w-0 whitespace-normal px-2 py-2 text-center text-xs font-semibold leading-5 sm:min-h-11 sm:px-2.5 sm:text-sm"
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
          value={action.effectConfig}
          onChange={(nextEffect) => onSelectEffect?.(nextEffect)}
        />
      )}

      {mode === "set" && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-text-secondary">شدت هدف ({pwmResolution} بیت)</span>
            <span dir="ltr" className="font-mono font-semibold tabular-nums text-accent3">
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

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5" dir="ltr">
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
                    className="min-h-11 min-w-12 px-2 font-mono text-xs tabular-nums sm:min-h-9"
                  >
                    {pct}%
                  </Button>
                );
              })}
            </div>
            <div className="flex items-center gap-1.5">
              <Label htmlFor={rawInputId} className="text-xs text-text-muted">
                خام:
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
                className="h-11 w-24 bg-card-bg-solid px-2 font-mono text-base tabular-nums sm:h-9 sm:text-sm"
              />
            </div>
          </div>
        </div>
      )}

      {mode === "step" && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 gap-1 rounded-xl border border-border-color bg-card-bg-solid p-1">
            <Button
              type="button"
              size="sm"
              variant={stepUnit === "percent" ? "accent" : "outline"}
              aria-pressed={stepUnit === "percent"}
              onClick={() => onChange({ analogMode: "step", stepUnit: "percent" })}
              className="min-h-11 w-full px-2 text-xs font-semibold sm:min-h-9"
            >
              تغییر درصدی (٪)
            </Button>
            <Button
              type="button"
              size="sm"
              variant={stepUnit === "raw" ? "accent" : "outline"}
              aria-pressed={stepUnit === "raw"}
              onClick={() => onChange({ analogMode: "step", stepUnit: "raw" })}
              className="min-h-11 w-full px-2 text-xs font-semibold sm:min-h-9"
            >
              تغییر خام (۰..{maxDuty})
            </Button>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor={stepInputId} className="font-semibold text-text-secondary">
                مقدار گام تغییر ({stepUnit === "percent" ? "درصد" : "مقدار خام"})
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
              className="min-h-11 bg-card-bg-solid font-mono text-base tabular-nums sm:min-h-9 sm:text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5" dir="ltr">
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
                  className="min-h-11 min-w-12 px-2 font-mono text-xs tabular-nums sm:min-h-9"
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
          <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-border-color bg-card-bg-solid p-1">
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
              className="min-h-11 w-full px-2 py-1 text-xs font-semibold sm:min-h-9"
            >
              روشن کردن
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
              className="min-h-11 w-full px-2 py-1 text-xs font-semibold sm:min-h-9"
            >
              خاموش کردن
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
              className="min-h-11 w-full px-2 py-1 text-xs font-semibold sm:min-h-9"
            >
              معکوس (Toggle)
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
