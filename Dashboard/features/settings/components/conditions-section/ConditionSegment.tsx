"use client";

import { Settings2 } from "@/components/ui/hugeicons-groups/shell";
import type { AnalogRangeRule, Segment, SegmentRule } from "@/features/iot";
import {
  clampAdcResolution,
  getAdcMaxValue,
  isAnalogInputSegment,
  isDigitalSensorInput,
} from "@/features/iot";
import { AnalogRangeRuleEditor } from "./AnalogRangeRuleEditor";
import type { ConditionAction } from "./ConditionActionItem";
import { ConditionActionsList } from "./ConditionActionsList";
import { getConditionComponentLabel } from "./conditionSegmentFilters";

interface Props {
  segment: Segment;
  rule: SegmentRule;
  updateLocalRule: (type: "high" | "low", newActions: ConditionAction[]) => void;
  updateAnalogRanges: (newRanges: AnalogRangeRule[]) => void;
}

export function ConditionSegment({ segment, rule, updateLocalRule, updateAnalogRanges }: Props) {
  const isAnalogInput = isAnalogInputSegment(segment);

  const isDigitalSensor = isDigitalSensorInput(segment.type, segment.digitalInputSource);

  const componentLabel = getConditionComponentLabel(segment);

  const resolution = isAnalogInput ? clampAdcResolution(segment.adcResolution) : 12;
  const maxAdcValue = isAnalogInput ? getAdcMaxValue(resolution) : 4095;
  const titleId = `condition-segment-title-${segment.id}`;

  return (
    <section
      aria-labelledby={titleId}
      className="@container/rule flex flex-col gap-3 rounded-lg border border-border-color/70 bg-card-bg-solid p-2.5 [content-visibility:auto] [contain-intrinsic-size:auto_220px] [contain:layout_style] @min-[420px]/rule:gap-4 @min-[420px]/rule:rounded-xl @min-[420px]/rule:border-border-color"
    >
      <header className="flex flex-col gap-2.5 border-b border-border-color/70 pb-3.5 @min-[420px]/rule:flex-row @min-[420px]/rule:flex-wrap @min-[420px]/rule:items-center @min-[420px]/rule:justify-between @min-[420px]/rule:gap-3 @min-[420px]/rule:pb-4">
        <div className="flex min-w-0 flex-1 items-center gap-2.5 @min-[420px]/rule:gap-3">
          <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent3-transparent text-accent3 @min-[420px]/rule:size-10 @min-[420px]/rule:rounded-xl">
            <Settings2 aria-hidden="true" className="size-4 @min-[420px]/rule:size-5" />
          </div>
          <div className="min-w-0 space-y-0.5">
            <h3 id={titleId} className="heading-item min-w-0 break-words">
              {segment.title}
            </h3>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs leading-relaxed @min-[420px]/rule:gap-x-3">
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
            className="w-fit shrink-0 rounded-md border border-border-color bg-bg-primary px-2 py-1 font-mono text-xs font-medium tabular-nums text-text-secondary @min-[420px]/rule:rounded-lg @min-[420px]/rule:px-3 @min-[420px]/rule:py-2"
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
        <div className="grid grid-cols-1 gap-2.5 @min-[420px]/rule:gap-3">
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
    </section>
  );
}
