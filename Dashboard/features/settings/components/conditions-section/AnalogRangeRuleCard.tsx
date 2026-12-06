"use client";

import { useId } from "react";
import { triggerHaptic } from "@/lib/haptics";
import { GrainToggleEffect } from "@/components/dissolve/toggle";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { DeleteButton } from "@/components/ui/delete-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { AnalogRangeRule, Segment } from "@/features/iot/hooks/store/types";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { RuleGuardConditionsEditor } from "@/features/settings/components/shared/ActionConditionsEditor";
import { AnalogRangeActionsEditor } from "./AnalogRangeActionsEditor";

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
      className={`rounded-xl border p-4 transition-colors ${
        isCurrentlyActive
          ? "border-success/60 bg-success/5"
          : isEnabled
            ? "border-border-color bg-card-bg-solid"
            : "border-border-color/70 bg-bg-primary/60"
      }`}
    >
      {/* Header Row: Index, Live Range Status, Enable Toggle, Delete */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-border-color pb-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-bg-primary px-2.5 py-1 text-xs font-bold text-text-primary border border-border-color">
            بازه {index + 1}
          </span>
          {isCurrentlyActive ? (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-success/40 bg-success/15 px-2 py-0.5 text-xs font-semibold text-success">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-success animate-pulse" />
              فعال در مقدار فعلی
            </span>
          ) : (
            <span className="inline-flex items-center rounded-md border border-border-color bg-bg-primary px-2 py-0.5 text-xs text-text-muted">
              {`ورود: ${rule.onEnterActions?.length ?? 0} · خروج: ${rule.onExitActions?.length ?? 0} عملیات`}
            </span>
          )}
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
            className={`inline-flex min-h-11 items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3 ${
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

      {/* Visual Range Band Preview over 0..maxAdcValue */}
      <div className="mb-3 space-y-1">
        <div
          dir="ltr"
          aria-hidden="true"
          className="relative h-2 w-full overflow-hidden rounded-full border border-border-color bg-bg-primary"
        >
          <div
            className={`absolute inset-y-0 rounded-full transition-colors ${
              isCurrentlyActive ? "bg-success/80" : "bg-accent3/60"
            }`}
            style={{
              left: `${leftTrackPct}%`,
              width: `${widthTrackPct}%`,
            }}
          />
          <span
            className="absolute inset-y-0 w-0.5 bg-text-primary"
            style={{ left: `${Math.min(99.5, Math.max(0, (liveValue / maxAdcValue) * 100))}%` }}
          />
        </div>
      </div>

      <div className="grid gap-3 text-xs">
        {/* Min Value, Max Value, Hysteresis */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-1">
              <Label htmlFor={minId} className="font-semibold">
                حداقل ({valueUnit})
              </Label>
              <span dir="ltr" className="font-mono text-xs text-text-muted tabular-nums">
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
              value={rule.minValue}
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
              className="h-11 bg-bg-primary p-2.5 rounded-lg text-left font-mono text-base tabular-nums sm:text-sm"
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between gap-1">
              <Label htmlFor={maxId} className="font-semibold">
                حداکثر ({valueUnit})
              </Label>
              <span dir="ltr" className="font-mono text-xs text-text-muted tabular-nums">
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
              value={rule.maxValue}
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
              className="h-11 bg-bg-primary p-2.5 rounded-lg text-left font-mono text-base tabular-nums sm:text-sm"
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between gap-1">
              <Label htmlFor={hystId} className="font-semibold">
                مقدار هیسترزیس ({valueUnit})
              </Label>
              <span dir="ltr" className="font-mono text-xs text-text-muted tabular-nums">
                0..{maxHysteresis}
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
              value={rule.hysteresis}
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
              className="h-11 bg-bg-primary p-2.5 rounded-lg text-left font-mono text-base tabular-nums sm:text-sm"
            />
          </div>
        </div>

        {isInvertedBounds && (
          <p id={boundsHintId} className="text-xs font-semibold leading-relaxed text-destructive">
            حداقل باید کمتر یا برابر حداکثر باشد؛ یکی از دو مقدار را اصلاح کنید.
          </p>
        )}

        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor={`analog-range-gauge-tone-${baseId}`} className="text-xs font-semibold">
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
              className="h-10 text-sm"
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
            onChange={(onEnterActions) => onUpdate({ onEnterActions })}
          />
          <AnalogRangeActionsEditor
            title="هنگام خروج از بازه"
            edge="exit"
            inputPin={inputPin}
            actions={rule.onExitActions ?? []}
            outputSegments={outputSegments}
            onChange={(onExitActions) => onUpdate({ onExitActions })}
          />
        </div>

        <RuleGuardConditionsEditor
          actionLabel={`بازه ${index + 1}`}
          conditions={rule.conditions}
          conditionLogic={rule.conditionLogic}
          segments={segments}
          excludeSourcePin={inputPin}
          onChange={(conditions, conditionLogic) => onUpdate({ conditions, conditionLogic })}
        />
      </div>
    </div>
  );
}
