"use client";

import { useId } from "react";
import { triggerHaptic } from "@/lib/haptics";
import { GrainToggleEffect } from "@/components/dissolve/toggle";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { DeleteButton } from "@/components/ui/delete-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { AnalogRangeRule, Segment } from "@/features/iot";
import { useIoTStore } from "@/features/iot";
import { RuleGuardConditionsEditor } from "@/features/iot";
import { AnalogRangeActionsEditor } from "./AnalogRangeActionsEditor";
import { AnalogRangeProportionalEditor } from "./AnalogRangeProportionalEditor";

const GAUGE_TONES = ["accent", "success", "warning", "danger", "neutral"] as const;

interface AnalogRangeRuleCardProps {
  rule: AnalogRangeRule;
  index: number;
  inputPin: string;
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
  const minId = `${baseId}-min`;
  const maxId = `${baseId}-max`;
  const hystId = `${baseId}-hyst`;
  const boundsHintId = `${baseId}-bounds-hint`;

  const segments = useIoTStore((state) => state.segments);

  const isEnabled = rule.enabled !== false;

  const workerGuard =
    rule.conditions?.some(
      (condition) => condition.enabled !== false && condition.parameter === "time_range",
    ) ?? false;

  const maxHysteresis =
    maxHysteresisOverride ?? (valuePrecision > 0 ? maxAdcValue / 2 : Math.floor(maxAdcValue / 2));

  const lowBound = Math.min(rule.minValue, rule.maxValue);
  const highBound = Math.max(rule.minValue, rule.maxValue);
  const isInvertedBounds = rule.minValue > rule.maxValue;
  const isCurrentlyActive = isEnabled && liveValue >= lowBound && liveValue <= highBound;

  const minPercent = Math.round((rule.minValue / maxAdcValue) * 100);
  const maxPercent = Math.round((rule.maxValue / maxAdcValue) * 100);
  const leftTrackPct = Math.min(100, Math.max(0, (lowBound / maxAdcValue) * 100));

  const widthTrackPct = Math.max(
    2,
    Math.min(100 - leftTrackPct, ((highBound - lowBound) / maxAdcValue) * 100),
  );

  return (
    <div
      className={`rounded-lg p-2.5 ring-1 ring-inset transition-colors ${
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
          <span className="inline-flex items-center gap-1 rounded bg-card-bg-solid px-1.5 py-0.5 text-[10px] font-bold text-text-primary sm:text-[11px]">
            بازه {index + 1}
          </span>
          {isCurrentlyActive ? (
            <span className="inline-flex items-center gap-1 rounded bg-success/15 px-1.5 py-0.5 text-[10px] font-semibold text-success sm:text-[11px]">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-success animate-pulse" />
              مقدار فعلی داخل بازه است
            </span>
          ) : (
            <span
              className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-medium sm:text-[11px] ${
                isEnabled
                  ? "border-border-color bg-bg-primary text-text-muted"
                  : "border-border-color/70 bg-bg-primary/60 text-text-muted"
              }`}
            >
              {isEnabled ? "در انتظار ورود به بازه" : "این بازه غیرفعال است"}
            </span>
          )}
          <span className="inline-flex items-center rounded bg-card-bg-solid/70 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-text-muted">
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
            className={`inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3 sm:text-[11px] ${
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

      <div className="mb-2 space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 sm:gap-x-3">
          <span className="text-[10px] font-semibold text-text-secondary sm:text-[11px]">
            محدوده اندازه‌گیری
          </span>
          <span className="text-[10px] text-text-muted sm:text-[11px]">
            مقدار فعلی:
            <b dir="ltr" className="ms-1 font-mono tabular-nums text-text-primary">
              {liveValue.toFixed(valuePrecision)} {valueUnit}
            </b>
          </span>
        </div>
        <div
          dir="ltr"
          aria-hidden="true"
          className="relative h-3 w-full overflow-hidden rounded-full border border-border-color bg-card-bg-solid"
        >
          <div
            className={`absolute inset-y-0 rounded-full transition-colors ${
              isCurrentlyActive ? "bg-success/80" : "bg-accent3/65"
            }`}
            style={{
              left: `${leftTrackPct}%`,
              width: `${widthTrackPct}%`,
            }}
          />
          <span
            className="absolute inset-y-[-2px] z-10 w-0.5 rounded-full bg-text-primary shadow-[0_0_0_1px_var(--bg-main)]"
            style={{ left: `${Math.min(99.5, Math.max(0, (liveValue / maxAdcValue) * 100))}%` }}
          />
        </div>
        <div
          dir="ltr"
          className="flex items-center justify-between font-mono text-[10px] tabular-nums text-text-muted"
        >
          <span>0 {valueUnit}</span>
          <span>
            {maxAdcValue} {valueUnit}
          </span>
        </div>
      </div>

      <div className="grid gap-2 text-[10px] sm:gap-2.5 sm:text-[11px]">
        <section aria-label="تنظیم محدوده شرط" className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
            <h5 className="heading-subgroup">حدود فعال شدن شرط</h5>
            <span className="text-[10px] text-text-muted">{valueUnit}</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
            <div className="min-w-0 space-y-1">
              <div className="flex min-h-3.5 items-center justify-between gap-1">
                <Label
                  htmlFor={minId}
                  className="truncate text-[10px] font-medium leading-tight text-text-secondary sm:text-[11px]"
                >
                  حداقل ({valueUnit})
                </Label>
                <span
                  dir="ltr"
                  className="font-mono text-[10px] tabular-nums text-text-muted sm:text-xs"
                >
                  {minPercent}%
                </span>
              </div>
              <Input
                id={minId}
                aria-label={`حداقل مقدار بازه ${index + 1}`}
                aria-invalid={isInvertedBounds}
                aria-describedby={isInvertedBounds ? boundsHintId : undefined}
                type="number"
                dir="ltr"
                min={0}
                max={maxAdcValue}
                step={valuePrecision > 0 ? 0.1 : 1}
                value={Number(rule.minValue.toFixed(valuePrecision))}
                onChange={(e) => {
                  const parsed =
                    valuePrecision > 0
                      ? Number.parseFloat(e.target.value)
                      : Number.parseInt(e.target.value, 10);

                  const next = Number.isFinite(parsed)
                    ? Math.min(maxAdcValue, Math.max(0, parsed))
                    : 0;

                  onUpdate({ minValue: next });
                }}
                className="h-9 rounded-lg bg-card-bg-solid px-2 text-left font-mono text-base tabular-nums sm:h-10 sm:text-sm"
              />
            </div>

            <div className="min-w-0 space-y-1">
              <div className="flex min-h-3.5 items-center justify-between gap-1">
                <Label
                  htmlFor={maxId}
                  className="truncate text-[10px] font-medium leading-tight text-text-secondary sm:text-[11px]"
                >
                  حداکثر ({valueUnit})
                </Label>
                <span
                  dir="ltr"
                  className="font-mono text-[10px] tabular-nums text-text-muted sm:text-xs"
                >
                  {maxPercent}%
                </span>
              </div>
              <Input
                id={maxId}
                aria-label={`حداکثر مقدار بازه ${index + 1}`}
                aria-invalid={isInvertedBounds}
                aria-describedby={isInvertedBounds ? boundsHintId : undefined}
                type="number"
                dir="ltr"
                min={0}
                max={maxAdcValue}
                step={valuePrecision > 0 ? 0.1 : 1}
                value={Number(rule.maxValue.toFixed(valuePrecision))}
                onChange={(e) => {
                  const parsed =
                    valuePrecision > 0
                      ? Number.parseFloat(e.target.value)
                      : Number.parseInt(e.target.value, 10);

                  const next = Number.isFinite(parsed)
                    ? Math.min(maxAdcValue, Math.max(0, parsed))
                    : 0;

                  onUpdate({ maxValue: next });
                }}
                className="h-9 rounded-lg bg-card-bg-solid px-2 text-left font-mono text-base tabular-nums sm:h-10 sm:text-sm"
              />
            </div>

            <div className="min-w-0 space-y-1">
              <div className="flex min-h-3.5 items-center justify-between gap-1">
                <Label
                  htmlFor={hystId}
                  className="truncate text-[10px] font-medium leading-tight text-text-secondary sm:text-[11px]"
                >
                  مقدار هیسترزیس ({valueUnit})
                </Label>
                <span
                  dir="ltr"
                  className="font-mono text-[10px] tabular-nums text-text-muted sm:text-xs"
                >
                  0..{maxHysteresis.toFixed(valuePrecision)}
                </span>
              </div>
              <Input
                id={hystId}
                aria-label={`هیسترزیس بازه ${index + 1}`}
                type="number"
                dir="ltr"
                min={0}
                max={maxHysteresis}
                step={valuePrecision > 0 ? 0.1 : 1}
                value={Number(rule.hysteresis.toFixed(valuePrecision))}
                onChange={(e) => {
                  const parsed =
                    valuePrecision > 0
                      ? Number.parseFloat(e.target.value)
                      : Number.parseInt(e.target.value, 10);

                  const next = Number.isFinite(parsed)
                    ? Math.min(maxHysteresis, Math.max(0, parsed))
                    : 0;

                  onUpdate({ hysteresis: next });
                }}
                className="h-9 rounded-lg bg-card-bg-solid px-2 text-left font-mono text-base tabular-nums sm:h-10 sm:text-sm"
              />
            </div>
          </div>
        </section>

        {isInvertedBounds && (
          <p
            id={boundsHintId}
            className="text-[10px] font-semibold leading-relaxed text-destructive sm:text-[11px]"
          >
            حداقل باید کمتر یا برابر حداکثر باشد؛ یکی از دو مقدار را اصلاح کنید.
          </p>
        )}

        <div className="space-y-2">
          <div className="space-y-1">
            <Label
              htmlFor={`analog-range-gauge-tone-${baseId}`}
              className="text-[10px] font-medium leading-tight text-text-secondary sm:text-[11px]"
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
              className="h-9 bg-card-bg-solid px-2.5 text-[13px] sm:h-10 sm:text-sm"
            >
              <option value="accent">رنگ اصلی</option>
              <option value="success">سبز — عادی</option>
              <option value="warning">زرد — هشدار</option>
              <option value="danger">قرمز — خطر</option>
              <option value="neutral">خنثی</option>
            </Select>
          </div>
          <AnalogRangeActionsEditor
            title="هنگام ورود به بازه"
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
          conditions={rule.conditions}
          conditionLogic={rule.conditionLogic}
          segments={segments}
          excludeSourcePin={inputPin}
          onChange={(conditions, conditionLogic) => {
            const hasWorkerTimeGuard =
              conditions?.some(
                (condition) => condition.enabled !== false && condition.parameter === "time_range",
              ) ?? false;

            const updates: Partial<typeof rule> = { conditions, conditionLogic };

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
