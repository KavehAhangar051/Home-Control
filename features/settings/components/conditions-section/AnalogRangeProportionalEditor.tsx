"use client";

import { useId, useRef } from "react";
import { DeleteButton } from "@/components/ui/delete-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { AnalogRangeProportionalAction, Segment } from "@/features/iot";
import {
  clampPwmResolution,
  getAnalogMaxDuty,
  isAnalogOutputSegment,
  MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS,
  useIoTStore,
} from "@/features/iot";

interface AnalogRangeProportionalEditorProps {
  inputPin: string;
  inputMinLabel: string;
  inputMaxLabel: string;
  actions: AnalogRangeProportionalAction[];
  outputSegments: Segment[];
  onChange: (actions: AnalogRangeProportionalAction[]) => void;
}

export function AnalogRangeProportionalEditor({
  inputPin,
  inputMinLabel,
  inputMaxLabel,
  actions,
  outputSegments,
  onChange,
}: AnalogRangeProportionalEditorProps) {
  const baseId = useId();
  const nextIdRef = useRef(0);
  const pwmResolutions = useIoTStore((state) => state.pinsPwmResolution);

  const analogOutputSegments = outputSegments.filter(
    (segment) => isAnalogOutputSegment(segment) && segment.pin.trim() !== inputPin.trim(),
  );

  const handleAdd = () => {
    if (actions.length >= MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS) return;
    const defaultTarget = analogOutputSegments[0];
    onChange([
      ...actions,
      {
        id: `${baseId}-prop-${nextIdRef.current++}`,
        targetPin: defaultTarget?.pin.trim() ?? "",
        outMin: 0,
        outMax: 100,
        unit: "percent",
      },
    ]);
  };

  const handleUpdate = (index: number, updates: Partial<AnalogRangeProportionalAction>) => {
    onChange(actions.map((item, idx) => (idx === index ? { ...item, ...updates } : item)));
  };

  const handleRemove = (index: number) => {
    onChange(actions.filter((_, idx) => idx !== index));
  };

  return (
    <section className="space-y-2 rounded-lg border border-border-color/60 bg-card-bg-solid/50 p-2 sm:p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
        <div className="min-w-0">
          <h6 className="heading-subgroup">نسبت و تناسب</h6>
          <p className="text-xs leading-tight text-text-muted">
            با تغییر مقدار ورودی در بازه ({inputMinLabel} تا {inputMaxLabel})، خروجی آنالوگ به‌صورت
            پیوسته تنظیم می‌شود.
          </p>
        </div>
        <span
          dir="ltr"
          className="rounded bg-card-bg-solid px-1.5 py-0.5 font-mono text-xs tabular-nums text-text-secondary"
        >
          {actions.length}/{MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS}
        </span>
      </div>

      {actions.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border-color/70 px-2 py-2 text-xs text-text-muted sm:text-xs">
          عملیات نسبت و تناسب تعریف نشده است.
        </p>
      ) : (
        <div className="space-y-2">
          {actions.map((item, idx) => {
            const targetPin = String(item.targetPin ?? "").trim();
            const matchedTarget = analogOutputSegments.find((seg) => seg.pin.trim() === targetPin);
            const hasOrphanTarget = Boolean(targetPin) && !matchedTarget;
            const resolution = clampPwmResolution(
              pwmResolutions[targetPin] ?? matchedTarget?.pwmResolution,
            );
            const maxDuty = getAnalogMaxDuty(resolution);
            const isRaw = item.unit === "raw";
            const maxBound = isRaw ? maxDuty : 100;
            const unitLabel = isRaw ? "PWM" : "%";
            const isInverted = item.outMin > item.outMax;

            const itemBaseId = `${baseId}-item-${idx}`;

            return (
              <div
                key={item.id ?? itemBaseId}
                className="space-y-2 border-t border-border-color/50 pt-2 first:border-t-0 first:pt-0"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold tabular-nums text-text-primary">
                    نسبت #{idx + 1}
                  </span>
                  <DeleteButton
                    size="default"
                    resetAfter={0}
                    onConfirm={() => handleRemove(idx)}
                    label={`حذف نسبت ${idx + 1}`}
                  />
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <Label
                      htmlFor={`${itemBaseId}-target`}
                      className="mb-1 block text-xs font-medium leading-tight text-text-secondary sm:text-xs"
                    >
                      خروجی آنالوگ هدف
                    </Label>
                    <Select
                      id={`${itemBaseId}-target`}
                      value={targetPin}
                      onChange={(e) => handleUpdate(idx, { targetPin: e.target.value })}
                      className="min-h-11 rounded-lg bg-card-bg-solid px-2.5 text-base sm:text-sm sm:min-h-11 sm:text-sm"
                    >
                      <option value="">
                        {analogOutputSegments.length === 0
                          ? "ابتدا یک خروجی آنالوگ (PWM) بسازید"
                          : "انتخاب خروجی آنالوگ..."}
                      </option>
                      {hasOrphanTarget && (
                        <option value={targetPin}>GPIO {targetPin} (ثبت‌شده قبلی)</option>
                      )}
                      {analogOutputSegments.map((seg) => (
                        <option key={seg.id} value={seg.pin.trim()}>
                          {seg.title} — GPIO {seg.pin}
                        </option>
                      ))}
                    </Select>
                  </div>

                  <div>
                    <Label
                      htmlFor={`${itemBaseId}-unit`}
                      className="mb-1 block text-xs font-medium leading-tight text-text-secondary sm:text-xs"
                    >
                      واحد خروجی
                    </Label>
                    <Select
                      id={`${itemBaseId}-unit`}
                      value={isRaw ? "raw" : "percent"}
                      onChange={(e) => {
                        const nextRaw = e.target.value === "raw";
                        const nextMax = nextRaw ? maxDuty : 100;
                        const prevMax = isRaw ? maxDuty : 100;
                        const convertedMin = Math.round((item.outMin / prevMax) * nextMax);
                        const convertedMax = Math.round((item.outMax / prevMax) * nextMax);
                        handleUpdate(idx, {
                          unit: nextRaw ? "raw" : "percent",
                          outMin: Math.min(nextMax, Math.max(0, convertedMin)),
                          outMax: Math.min(nextMax, Math.max(0, convertedMax)),
                        });
                      }}
                      className="min-h-11 rounded-lg bg-card-bg-solid px-2.5 text-base sm:text-sm sm:min-h-11 sm:text-sm"
                    >
                      <option value="percent">درصد (۰ تا ۱۰۰٪)</option>
                      <option value="raw">مقدار خام (۰ تا {maxDuty})</option>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label
                      htmlFor={`${itemBaseId}-out-min`}
                      className="mb-1 block text-xs font-medium leading-tight text-text-secondary sm:text-xs"
                    >
                      مقدار خروجی در شروع بازه ({unitLabel})
                    </Label>
                    <Input
                      id={`${itemBaseId}-out-min`}
                      type="number"
                      dir="ltr"
                      min={0}
                      max={maxBound}
                      value={item.outMin}
                      onChange={(e) => {
                        const parsed = Number.parseInt(e.target.value, 10);
                        handleUpdate(idx, {
                          outMin: Number.isFinite(parsed)
                            ? Math.min(maxBound, Math.max(0, parsed))
                            : 0,
                        });
                      }}
                      className="min-h-11 rounded-lg bg-card-bg-solid px-2.5 text-left font-mono text-base tabular-nums sm:min-h-11 sm:text-sm"
                    />
                  </div>
                  <div>
                    <Label
                      htmlFor={`${itemBaseId}-out-max`}
                      className="mb-1 block text-xs font-medium leading-tight text-text-secondary sm:text-xs"
                    >
                      مقدار خروجی در پایان بازه ({unitLabel})
                    </Label>
                    <Input
                      id={`${itemBaseId}-out-max`}
                      type="number"
                      dir="ltr"
                      min={0}
                      max={maxBound}
                      value={item.outMax}
                      onChange={(e) => {
                        const parsed = Number.parseInt(e.target.value, 10);
                        handleUpdate(idx, {
                          outMax: Number.isFinite(parsed)
                            ? Math.min(maxBound, Math.max(0, parsed))
                            : maxBound,
                        });
                      }}
                      className="min-h-11 rounded-lg bg-card-bg-solid px-2.5 text-left font-mono text-base tabular-nums sm:min-h-11 sm:text-sm"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-text-secondary">
                  <span dir="ltr" className="font-mono tabular-nums">
                    {inputMinLabel} → {item.outMin}
                    {unitLabel} | {inputMaxLabel} → {item.outMax}
                    {unitLabel}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {isInverted && (
                      <span className="rounded bg-accent3/15 px-1.5 py-0.5 font-semibold text-accent3">
                        نگاشت معکوس
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        handleUpdate(idx, { outMin: item.outMax, outMax: item.outMin })
                      }
                      className="min-h-11 rounded border border-border-color bg-card-bg-solid px-2.5 py-1 text-xs font-medium text-text-secondary transition-colors hover:border-accent3/50 hover:text-text-primary"
                    >
                      معکوس‌کردن بازه
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <button
        type="button"
        onClick={handleAdd}
        disabled={
          actions.length >= MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS ||
          analogOutputSegments.length === 0
        }
        className="inline-flex min-h-11 items-center justify-center gap-1 rounded-md border border-dashed border-accent3/45 px-2 py-1 text-xs font-semibold text-accent3 transition-colors hover:bg-accent3/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3 disabled:cursor-not-allowed disabled:opacity-40 sm:text-xs"
      >
        {analogOutputSegments.length === 0
          ? "ابتدا یک خروجی آنالوگ بسازید"
          : "افزودن عملیات نسبت و تناسب"}
      </button>
    </section>
  );
}
