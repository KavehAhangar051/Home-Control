"use client";

import { useId } from "react";
import { GrainToggleEffect } from "@/components/dissolve/toggle";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { DeleteButton } from "@/components/ui/delete-button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { AnalogRangeRule, Segment } from "@/features/iot";
import { RuleGuardConditionsEditor, useIoTStore } from "@/features/iot";
import { triggerHaptic } from "@/lib/haptics";
import { AnalogRangeActionsEditor } from "./AnalogRangeActionsEditor";
import { AnalogRangeBarSlider } from "./AnalogRangeBarSlider";
import { AnalogRangeProportionalEditor } from "./AnalogRangeProportionalEditor";

const GAUGE_TONES = ["accent", "success", "warning", "danger", "neutral"] as const;

interface AnalogRangeRuleCardProps {
  rule: AnalogRangeRule;
  index: number;
  inputPin: string;
  minAdcValue?: number;
  maxAdcValue: number;
  liveValue: number;
  valueUnit?: string;
  valuePrecision?: number;
  maxHysteresis?: number;
  outputSegments: Segment[];
  onUpdate: (updates: Partial<AnalogRangeRule>) => void;
  onRemove: () => void;
}

export function AnalogRangeRuleCard({
  rule,
  index,
  inputPin,
  minAdcValue = 0,
  maxAdcValue,
  liveValue,
  valueUnit = "ADC",
  valuePrecision = 0,
  maxHysteresis: maxHysteresisOverride,
  outputSegments,
  onUpdate,
  onRemove,
}: AnalogRangeRuleCardProps) {
  const baseId = useId();
  const reduceMotion = useDashboardReducedMotion();

  const segments = useIoTStore((state) => state.segments);

  const isEnabled = rule.enabled !== false;
  const triggerOnBoot = rule.triggerOnBoot === true;

  const workerGuard =
    rule.conditions?.some(
      (condition) => condition.enabled !== false && condition.parameter === "time_range",
    ) ?? false;

  const domainSpan = Math.max(1, maxAdcValue - minAdcValue);

  const maxHysteresis =
    maxHysteresisOverride ?? (valuePrecision > 0 ? domainSpan / 2 : Math.floor(domainSpan / 2));

  const lowBound = Math.min(rule.minValue, rule.maxValue);
  const highBound = Math.max(rule.minValue, rule.maxValue);
  const isCurrentlyActive = isEnabled && liveValue >= lowBound && liveValue <= highBound;

  return (
    <div
      className={`rounded-lg border border-transparent p-2.5 ring-1 ring-inset transition-colors ${
        isCurrentlyActive
          ? "bg-success/5 ring-success/40"
          : isEnabled
            ? "bg-bg-primary/45 ring-border-color/60"
            : "bg-bg-primary/25 ring-border-color/40"
      }`}
    >
      {/* Header Row: Index, Live Range Status, Enable Toggle, Delete */}
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 sm:mb-4 sm:gap-3">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <span className="inline-flex items-center gap-1 rounded bg-card-bg-solid px-1.5 py-0.5 text-xs font-bold text-text-primary sm:text-xs">
            بازه {index + 1}
          </span>
          {isCurrentlyActive ? (
            <span className="inline-flex items-center gap-1 rounded bg-success/15 px-1.5 py-0.5 text-xs font-semibold text-success sm:text-xs">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-success animate-pulse" />
              مقدار فعلی داخل بازه است
            </span>
          ) : (
            <span
              className={`inline-flex items-center rounded px-1.5 py-0.5 text-xs font-medium sm:text-xs ${
                isEnabled
                  ? "border-border-color bg-bg-primary text-text-muted"
                  : "border-border-color/70 bg-bg-primary/60 text-text-muted"
              }`}
            >
              {isEnabled ? "در انتظار ورود به بازه" : "این بازه غیرفعال است"}
            </span>
          )}
          <span className="inline-flex items-center rounded bg-card-bg-solid/70 px-1.5 py-0.5 text-xs font-medium tabular-nums text-text-muted">
            ورود {rule.onEnterActions?.length ?? 0} · خروج {rule.onExitActions?.length ?? 0}
            {(rule.proportionalActions?.length ?? 0) > 0
              ? ` · تناسب ${rule.proportionalActions?.length ?? 0}`
              : ""}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            role="switch"
            aria-checked={isEnabled}
            aria-label={`وضعیت بازه ${index + 1}`}
            onClick={() => {
              const nextEnabled = !isEnabled;
              onUpdate({ enabled: nextEnabled });
              triggerHaptic(nextEnabled ? "toggleOn" : "toggleOff");
            }}
            className={`inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-md border px-2 py-1 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3 sm:text-xs ${
              isEnabled
                ? "border-accent3/50 bg-accent3/15 text-accent3"
                : "border-border-color bg-bg-primary text-text-muted"
            }`}
          >
            <span>{isEnabled ? "فعال" : "غیرفعال"}</span>
            <GrainToggleEffect
              value={isEnabled}
              size="xs"
              onColor="var(--accent3)"
              offColor="var(--bg-main)"
              reducedMotion={reduceMotion}
            />
          </button>
          <DeleteButton
            size="default"
            resetAfter={0}
            onConfirm={onRemove}
            label={`حذف بازه ${index + 1}`}
          />
        </div>
      </div>

      <div className="mb-2.5 space-y-2">
        <AnalogRangeBarSlider
          domainMin={minAdcValue}
          domainMax={maxAdcValue}
          minValue={rule.minValue}
          maxValue={rule.maxValue}
          hysteresis={rule.hysteresis}
          maxHysteresis={maxHysteresis}
          liveValue={liveValue}
          unit={valueUnit}
          precision={valuePrecision}
          tone={rule.gaugeTone ?? "success"}
          ariaLabelPrefix={`بازه ${index + 1}`}
          onRangeChange={(minValue, maxValue) => onUpdate({ minValue, maxValue })}
          onHysteresisChange={(hysteresis) => onUpdate({ hysteresis })}
        />

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-color/60 bg-card-bg-solid/55 px-2.5 py-2">
          <div className="min-w-0 flex-1 space-y-0.5">
            <span className="block text-xs font-semibold text-text-primary">
              شرط درون بازه در شروع / ریست
            </span>
            <p className="text-xs leading-snug text-text-muted">
              اگر دستگاه هنگام روشن‌شدن یا ریست از قبل داخل این بازه باشد، عملیات ورود بلافاصله اجرا
              شود.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={triggerOnBoot}
            aria-label={`شرط درون بازه در شروع برای بازه ${index + 1}`}
            onClick={() => {
              const nextBoot = !triggerOnBoot;
              onUpdate({ triggerOnBoot: nextBoot });
              triggerHaptic(nextBoot ? "toggleOn" : "toggleOff");
            }}
            className={`inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-semibold transition-colors ${
              triggerOnBoot
                ? "border-success/50 bg-success/15 text-success"
                : "border-border-color bg-bg-primary text-text-muted"
            }`}
          >
            <span>{triggerOnBoot ? "فعال" : "خاموش"}</span>
            <GrainToggleEffect
              value={triggerOnBoot}
              size="xs"
              onColor="var(--success)"
              offColor="var(--bg-main)"
              reducedMotion={reduceMotion}
            />
          </button>
        </div>
      </div>

      <div className="grid gap-2 text-xs sm:gap-2.5 sm:text-xs">
        <div className="space-y-2">
          <div className="space-y-1">
            <Label
              htmlFor={`analog-range-gauge-tone-${baseId}`}
              className="text-xs font-medium leading-snug text-text-secondary sm:text-xs"
            >
              رنگ Gauge هنگام فعال شدن این شرط
            </Label>
            <Select
              id={`analog-range-gauge-tone-${baseId}`}
              value={rule.gaugeTone ?? "success"}
              onChange={(event) => {
                const gaugeTone = GAUGE_TONES.find((tone) => tone === event.target.value);

                if (gaugeTone) {
                  onUpdate({ gaugeTone });
                }
              }}
              className="min-h-11 bg-card-bg-solid px-2.5 text-base sm:text-sm sm:min-h-11 sm:text-sm"
            >
              <option value="accent">رنگ اصلی</option>
              <option value="success">سبز — عادی</option>
              <option value="warning">زرد — هشدار</option>
              <option value="danger">قرمز — خطر</option>
              <option value="neutral">خنثی</option>
            </Select>
          </div>
          <AnalogRangeActionsEditor
            title={triggerOnBoot ? "هنگام ورود یا حضور اولیه درون بازه" : "هنگام ورود به بازه"}
            edge="enter"
            inputPin={inputPin}
            actions={rule.onEnterActions ?? []}
            outputSegments={outputSegments}
            workerGuard={workerGuard}
            onChange={(onEnterActions) => onUpdate({ onEnterActions })}
          />
          <AnalogRangeActionsEditor
            title="هنگام خروج از بازه"
            edge="exit"
            inputPin={inputPin}
            actions={rule.onExitActions ?? []}
            outputSegments={outputSegments}
            workerGuard={workerGuard}
            onChange={(onExitActions) => onUpdate({ onExitActions })}
          />
          <AnalogRangeProportionalEditor
            inputPin={inputPin}
            inputMinLabel={`${Number(rule.minValue.toFixed(valuePrecision))} ${valueUnit}`}
            inputMaxLabel={`${Number(rule.maxValue.toFixed(valuePrecision))} ${valueUnit}`}
            actions={rule.proportionalActions ?? []}
            outputSegments={outputSegments}
            onChange={(proportionalActions) => onUpdate({ proportionalActions })}
          />
        </div>

        <RuleGuardConditionsEditor
          variant="inline"
          actionLabel={`بازه ${index + 1}`}
          {...(rule.conditions !== undefined ? { conditions: rule.conditions } : {})}
          {...(rule.conditionLogic !== undefined ? { conditionLogic: rule.conditionLogic } : {})}
          segments={segments}
          excludeSourcePin={inputPin}
          onChange={(conditions, conditionLogic) => {
            const hasWorkerTimeGuard =
              conditions?.some(
                (condition) => condition.enabled !== false && condition.parameter === "time_range",
              ) ?? false;

            const updates: Partial<typeof rule> = {
              ...(conditions !== undefined ? { conditions } : {}),
              ...(conditionLogic !== undefined ? { conditionLogic } : {}),
            };

            if (hasWorkerTimeGuard) {
              updates.onEnterActions = (rule.onEnterActions ?? []).map((action) => ({
                ...action,
                actionType: 0 as const,
                delay: 0,
              }));
              updates.onExitActions = (rule.onExitActions ?? []).map((action) => ({
                ...action,
                actionType: 0 as const,
                delay: 0,
              }));
            }

            onUpdate(updates);
          }}
        />
      </div>
    </div>
  );
}
