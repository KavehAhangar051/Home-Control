"use client";

import { Settings2 } from "@/components/ui/hugeicons-groups/shell";
import { Button } from "@/components/ui/button";
import type { AnalogRangeRule, Segment, SegmentRule } from "@/features/iot";
import { clampAdcResolution, getAdcMaxValue, isAnalogInputSegment } from "@/features/iot";
import { isDigitalSensorInput } from "@/features/iot";
import { AnalogRangeRuleEditor } from "./AnalogRangeRuleEditor";
import type { ConditionAction } from "./ConditionActionItem";
import { ConditionActionsList } from "./ConditionActionsList";
import { getConditionComponentLabel } from "./conditionSegmentFilters";

interface Props {
  segment: Segment;
  rule: SegmentRule;
  updateLocalRule: (type: "high" | "low", newActions: ConditionAction[]) => void;
  updateAnalogRanges: (newRanges: AnalogRangeRule[]) => void;
  onSave: () => void;
}

export function ConditionSegment({
  segment,
  rule,
  updateLocalRule,
  updateAnalogRanges,
  onSave,
}: Props) {
  const isAnalogInput = isAnalogInputSegment(segment);

  const isDigitalSensor = isDigitalSensorInput(segment.type, segment.digitalInputSource);

  const componentLabel = getConditionComponentLabel(segment);

  const resolution = isAnalogInput ? clampAdcResolution(segment.adcResolution) : 12;
  const maxAdcValue = isAnalogInput ? getAdcMaxValue(resolution) : 4095;
  const titleId = `condition-segment-title-${segment.id}`;

  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-3.5 rounded-xl border border-border-color bg-card-bg-solid p-3.5 sm:gap-5 sm:rounded-2xl sm:p-5"
    >
      <header className="flex flex-col gap-2.5 border-b border-border-color/70 pb-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3 sm:pb-4">
        <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
          <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent3-transparent text-accent3 sm:size-10 sm:rounded-xl">
            <Settings2 aria-hidden="true" className="size-4 sm:size-5" />
          </div>
          <div className="min-w-0 space-y-0.5">
            <h3
              id={titleId}
              className="min-w-0 break-words text-[13px] font-bold leading-snug text-text-primary sm:text-sm"
            >
              {segment.title}
            </h3>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] leading-relaxed sm:gap-x-3 sm:text-xs">
              <span className="font-semibold text-accent3">
                {isAnalogInput ? "ورودی آنالوگ" : "ورودی دیجیتال"}
              </span>
              <span className="text-text-secondary">{componentLabel}</span>
              <span dir="ltr" className="font-mono tabular-nums text-text-muted">
                GPIO {segment.pin}
              </span>
            </div>
          </div>
        </div>

        {isAnalogInput && (
          <span
            dir="ltr"
            className="w-fit shrink-0 rounded-md border border-border-color bg-bg-primary px-2 py-1 font-mono text-[10px] font-medium tabular-nums text-text-secondary sm:rounded-lg sm:px-3 sm:py-2 sm:text-xs"
          >
            ADC {resolution}-bit · 0..{maxAdcValue}
          </span>
        )}
      </header>

      {isAnalogInput ? (
        <AnalogRangeRuleEditor
          segment={segment}
          ranges={rule.analogRanges || []}
          onUpdate={updateAnalogRanges}
        />
      ) : (
        <div className="grid grid-cols-1 gap-2.5 sm:gap-3 lg:grid-cols-2">
          <ConditionActionsList
            type="high"
            inputPin={segment.pin}
            isDigitalSensor={isDigitalSensor}
            actions={rule.highActions || []}
            onUpdate={(newActions) => updateLocalRule("high", newActions)}
          />
          <ConditionActionsList
            type="low"
            inputPin={segment.pin}
            isDigitalSensor={isDigitalSensor}
            actions={rule.lowActions || []}
            onUpdate={(newActions) => updateLocalRule("low", newActions)}
          />
        </div>
      )}

      <div className="flex justify-stretch pt-0.5 sm:justify-end">
        <Button
          type="button"
          variant="accent"
          size="lg"
          onClick={onSave}
          className="min-h-11 w-full rounded-xl px-4 py-2.5 text-xs font-bold sm:w-auto sm:min-w-40 sm:px-5 sm:text-sm"
        >
          ثبت و ارسال
        </Button>
      </div>
    </section>
  );
}
