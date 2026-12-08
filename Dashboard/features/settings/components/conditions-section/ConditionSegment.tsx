"use client";

import { Settings2 } from "@/components/ui/hugeicons-groups/shell";
import type { AnalogRangeRule, Segment, SegmentRule } from "@/features/iot/hooks/store/types";
import {
  clampAdcResolution,
  getAdcMaxValue,
  isAnalogInputSegment,
} from "@/features/iot/utils/analogInput";
import { isDigitalSensorInput } from "@/features/iot/utils/digitalInput";
import { AnalogRangeRuleEditor } from "./AnalogRangeRuleEditor";
import type { ConditionAction } from "./ConditionActionItem";
import { ConditionActionsList } from "./ConditionActionsList";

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

  const digitalInputLabel =
    isDigitalSensor && segment.digitalSensorModel === "pir"
      ? "سنسور حرکتی · PIR"
      : isDigitalSensor
        ? "سنسور دیجیتال"
        : "کلید یا شستی";

  const resolution = isAnalogInput ? clampAdcResolution(segment.adcResolution) : 12;
  const maxAdcValue = isAnalogInput ? getAdcMaxValue(resolution) : 4095;
  const titleId = `condition-segment-title-${segment.id}`;

  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-4 rounded-2xl border border-border-color bg-card-bg-solid p-4 sm:gap-5 sm:p-5"
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border-color/70 pb-4">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent3-transparent text-accent3">
            <Settings2 aria-hidden="true" className="size-5" />
          </div>
          <div className="min-w-0 space-y-1">
            <h3 id={titleId} className="min-w-0 break-words text-sm font-bold text-text-primary">
              {segment.title}
            </h3>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <span className="font-semibold text-accent3">
                {isAnalogInput ? "ورودی آنالوگ" : digitalInputLabel}
              </span>
              <span dir="ltr" className="font-mono tabular-nums text-text-muted">
                GPIO {segment.pin}
              </span>
            </div>
          </div>
        </div>

        {isAnalogInput && (
          <span
            dir="ltr"
            className="rounded-lg border border-border-color bg-bg-primary px-3 py-2 font-mono text-xs font-medium tabular-nums text-text-secondary"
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
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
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

      <div className="flex justify-end pt-1">
        <button
          type="button"
          onClick={onSave}
          className="min-h-11 w-full cursor-pointer rounded-xl bg-accent3 px-5 py-2.5 text-sm font-bold text-accent3-foreground transition-colors hover:bg-accent3-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3 sm:w-auto sm:min-w-40"
        >
          ثبت و ارسال
        </button>
      </div>
    </section>
  );
}
