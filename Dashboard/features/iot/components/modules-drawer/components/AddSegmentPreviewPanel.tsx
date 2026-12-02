"use client";

import { useState } from "react";
import { useReducedMotion } from "motion/react";
import { Edit2 } from "@/components/ui/hugeicons-groups/controls";
import { Layers, Zap } from "@/components/ui/hugeicons-groups/shell";
import type { AuxNodeConfig } from "@/features/iot/services/config/types";
import { getAdcMaxValue, isAnalogInputType } from "@/features/iot/utils/analogInput";
import {
  getAnalogMaxDuty,
  isAnalogOutputType,
  percentToAnalogDuty,
} from "@/features/iot/utils/analogOutput";
import { MAX_TOTAL_SEGMENTS } from "@/features/iot/utils/auxNodeUtils";
import { getSegmentIcon, hasIcon } from "@/features/iot/utils/icons";
import { cn } from "@/lib/utils";
import type { AddSegmentWizardStep, SegmentSourceMode } from "../hooks/useAddSegmentForm";
import {
  formatPwmFrequency,
  getDefaultSegmentTitle,
  getSegmentTypeMeta,
} from "./segmentWizardMeta";

interface AddSegmentPreviewPanelProps {
  step: AddSegmentWizardStep;
  maxUnlockedStep: AddSegmentWizardStep;
  onJumpToStep: (stepIndex: number) => void;
  selectedType: string;
  sourceMode: SegmentSourceMode;
  selectedAuxNode: AuxNodeConfig | null;
  targetPin: string;
  remotePin: string;
  customTitle: string;
  segmentIcon: string;
  resolvedGroup: string;
  buttonMode: "switch" | "push";
  pwmResolution: number;
  pwmFrequency: number;
  initialPercent: number;
  adcResolution: number;
  adcSampleIntervalMs: number;
  adcDeltaThreshold: number;
  adcHighThreshold: number;
  adcLowThreshold: number;
  activeSegmentCount: number;
  compact?: boolean;
  animationsEnabled?: boolean;
}

/**
 * Real-time live preview of the dashboard segment card being configured.
 * Mirrors ActiveCard visual geometry and token contrast without nested bezel shells.
 */
export default function AddSegmentPreviewPanel({
  step,
  maxUnlockedStep,
  onJumpToStep,
  selectedType,
  sourceMode,
  selectedAuxNode,
  targetPin,
  remotePin,
  customTitle,
  segmentIcon,
  resolvedGroup,
  buttonMode,
  pwmResolution,
  pwmFrequency,
  initialPercent,
  adcResolution,
  adcSampleIntervalMs,
  adcDeltaThreshold,
  adcHighThreshold,
  adcLowThreshold,
  activeSegmentCount,
  compact = false,
  animationsEnabled = true,
}: AddSegmentPreviewPanelProps) {
  const [previewActive, setPreviewActive] = useState(false);
  const prefersReducedMotion = useReducedMotion();
  const reduceMotion = !animationsEnabled || Boolean(prefersReducedMotion);

  const typeMeta = getSegmentTypeMeta(selectedType);
  const TypeFallbackIcon = typeMeta.icon;
  const isAnalogOutput = isAnalogOutputType(selectedType);
  const isAnalogInput = isAnalogInputType(selectedType);
  const isDigitalInput = selectedType === "input";
  const isToggle = selectedType === "gpio_toggle";

  const activePin = sourceMode === "virtual" ? remotePin.trim() : targetPin.trim();
  const displayTitle = customTitle.trim() || getDefaultSegmentTitle(selectedType, activePin);

  const pinDisplay =
    sourceMode === "virtual"
      ? selectedAuxNode
        ? activePin
          ? `${selectedAuxNode.name} · D${activePin}`
          : selectedAuxNode.name
        : "—"
      : activePin
        ? `ESP32 · GPIO ${activePin}`
        : "ESP32 · GPIO —";

  const maxDuty = getAnalogMaxDuty(pwmResolution);
  const initialDuty = percentToAnalogDuty(initialPercent, pwmResolution);
  const adcMaxVal = getAdcMaxValue(adcResolution);

  const behaviorSummary = isToggle
    ? buttonMode === "push"
      ? "شستی لحظه‌ای"
      : "کلید دوحالته"
    : isAnalogOutput
      ? `${pwmResolution}-bit · ${formatPwmFrequency(pwmFrequency)} · ${initialPercent}%`
      : isAnalogInput
        ? `${adcResolution}-bit · ${adcSampleIntervalMs}ms · Δ${adcDeltaThreshold}`
        : "ورودی دیجیتال (خواندنی)";

  const isCardLit = isToggle ? previewActive : isAnalogOutput ? initialPercent > 0 : false;

  const isCustomNamedIcon = Boolean(segmentIcon && hasIcon(segmentIcon));
  const isCustomEmojiIcon = Boolean(segmentIcon && !hasIcon(segmentIcon));
  const ResolvedIcon = isCustomNamedIcon ? getSegmentIcon(segmentIcon) : TypeFallbackIcon;

  const capacityPercent = Math.min(
    100,
    Math.round((activeSegmentCount / MAX_TOTAL_SEGMENTS) * 100),
  );
  const isNearCapacity = activeSegmentCount >= MAX_TOTAL_SEGMENTS - 6;

  const athPercent =
    adcMaxVal > 0 ? Math.min(100, Math.round((adcHighThreshold / adcMaxVal) * 100)) : 0;
  const atlPercent =
    adcMaxVal > 0 ? Math.min(100, Math.round((adcLowThreshold / adcMaxVal) * 100)) : 0;

  if (compact) {
    return (
      <div
        className={cn(
          "rounded-xl border p-3.5",
          !reduceMotion && "transition-colors",
          "motion-reduce:transition-none",
          isCardLit ? "border-accent3 bg-card-bg" : "border-border-color bg-bg-main",
        )}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span
              className={cn(
                "flex size-10 shrink-0 items-center justify-center rounded-xl border",
                !reduceMotion && "transition-colors",
                "motion-reduce:transition-none",
                isCardLit
                  ? "border-accent3/30 bg-accent3 text-accent3-foreground"
                  : "border-border-color bg-card-bg-solid text-accent3",
              )}
            >
              {isCustomEmojiIcon ? (
                <span className="text-lg leading-none" aria-hidden="true">
                  {segmentIcon}
                </span>
              ) : (
                <ResolvedIcon className="size-5" strokeWidth={1.75} aria-hidden="true" />
              )}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-text-primary">{displayTitle}</p>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-text-secondary">
                <span>{typeMeta.label}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-text-primary" dir="ltr">
                  {pinDisplay}
                </span>
                <span aria-hidden="true">·</span>
                <span>{resolvedGroup}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onJumpToStep(1)}
            className={cn(
              "inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1 rounded-lg px-2 text-xs font-semibold text-accent3 hover:bg-accent3/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3",
              !reduceMotion && "transition-colors",
              "motion-reduce:transition-none",
            )}
          >
            <Edit2 className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>ویرایش اتصال</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <aside
      aria-label="پیش‌نمایش زنده کارت قطعه"
      className="flex flex-col justify-between gap-5 border-t border-border-color/80 pt-5 lg:border-t-0 lg:border-s lg:border-border-color/80 lg:pt-0 lg:ps-6"
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold tracking-tight text-text-primary">
            پیش‌نمایش کارت داشبورد
          </span>
          <span className="font-sans text-xs font-medium tabular-nums text-text-muted">
            مرحله {step + 1} از ۳
          </span>
        </div>

        {/* Live Segment Card Surface mirroring ActiveCard */}
        <div
          className={cn(
            "relative flex flex-col justify-between gap-4 rounded-xl border p-4 dark:shadow-[inset_0_1px_0_0_oklch(1_0_0/0.06)]",
            !reduceMotion && "transition-[border-color,background-color] duration-200",
            "motion-reduce:transition-none",
            isCardLit ? "border-accent3 bg-card-bg" : "border-border-color bg-bg-main",
          )}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span
                className={cn(
                  "flex size-10 shrink-0 items-center justify-center rounded-xl border",
                !reduceMotion && "transition-colors",
                "motion-reduce:transition-none",
                  isCardLit
                    ? "border-accent3/35 bg-accent3 text-accent3-foreground"
                    : "border-border-color bg-card-bg-solid text-text-primary",
                )}
              >
                {isCustomEmojiIcon ? (
                  <span className="text-lg leading-none" aria-hidden="true">
                    {segmentIcon}
                  </span>
                ) : (
                  <ResolvedIcon className="size-5" strokeWidth={1.75} aria-hidden="true" />
                )}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold leading-5 text-text-primary">
                  {displayTitle}
                </p>
                <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-text-secondary">
                  <Layers className="size-3 shrink-0 text-text-muted" aria-hidden="true" />
                  <span className="truncate">{resolvedGroup}</span>
                </p>
              </div>
            </div>

            <span
              aria-hidden="true"
              className={cn(
                "mt-1 size-2 shrink-0 rounded-full",
                !reduceMotion && "transition-colors",
                "motion-reduce:transition-none",
                isCardLit ? "bg-accent3" : "bg-text-muted/40",
              )}
            />
          </div>

          {/* Type-adaptive Control Preview */}
          {isToggle && buttonMode === "switch" && (
            <div className="flex items-center justify-between gap-3 border-t border-border-color/70 pt-3">
              <span className="text-xs font-medium text-text-secondary">
                {previewActive ? "روشن (پیش‌نمایش)" : "خاموش (برای تست لمس کنید)"}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={previewActive}
                aria-label="تست پیش‌نمایش کلید"
                onClick={() => setPreviewActive((v) => !v)}
                className="inline-flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "relative inline-flex h-6 w-11 items-center rounded-[7px] border p-[2px]",
                    !reduceMotion && "transition-colors",
                    "motion-reduce:transition-none",
                    previewActive
                      ? "border-accent3 bg-accent3"
                      : "border-border-color bg-card-bg-solid",
                  )}
                >
                  <span
                    className={cn(
                      "block size-[18px] rounded-[4px]",
                      !reduceMotion && "transition-transform duration-200",
                      "motion-reduce:transition-none",
                      previewActive
                        ? "-translate-x-5 bg-accent3-foreground"
                        : "translate-x-0 bg-text-secondary/70",
                    )}
                  />
                </span>
              </button>
            </div>
          )}

          {isToggle && buttonMode === "push" && (
            <div className="flex items-center justify-between gap-3 border-t border-border-color/70 pt-3">
              <span className="text-xs font-medium text-text-secondary">
                <span id="segment-preview-push-status" role="status" aria-live="polite" aria-atomic="true">
                  {previewActive ? "فشرده (پیش‌نمایش)" : "رها (پیش‌نمایش)"}
                </span>
              </span>
              <button
                type="button"
                aria-describedby="segment-preview-push-status"
                onPointerDown={(event) => {
                  if (event.button === 0) setPreviewActive(true);
                }}
                onPointerUp={() => setPreviewActive(false)}
                onPointerLeave={() => setPreviewActive(false)}
                onPointerCancel={() => setPreviewActive(false)}
                onLostPointerCapture={() => setPreviewActive(false)}
                onKeyDown={(event) => {
                  if ((event.key === " " || event.key === "Enter") && !event.repeat) {
                    event.preventDefault();
                    setPreviewActive(true);
                  }
                }}
                onKeyUp={(event) => {
                  if (event.key === " " || event.key === "Enter") setPreviewActive(false);
                }}
                onBlur={() => setPreviewActive(false)}
                className={cn(
                  "inline-flex min-h-11 cursor-pointer select-none items-center gap-1.5 rounded-lg border px-4 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3",
                  !reduceMotion && "transition-colors",
                  "motion-reduce:transition-none",
                  previewActive
                    ? "border-accent3 bg-accent3 text-accent3-foreground"
                    : "border-border-color bg-card-bg-solid text-text-primary hover:border-accent3/60",
                )}
              >
                <Zap className="size-3.5" strokeWidth={2} aria-hidden="true" />
                <span>نگه دارید</span>
              </button>
            </div>
          )}

          {isAnalogOutput && (
            <div className="space-y-2 border-t border-border-color/70 pt-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-text-secondary">شدت اولیه خروجی</span>
                <span className="font-mono font-bold tabular-nums text-text-primary" dir="ltr">
                  {initialPercent}%
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-secondary" dir="ltr">
                <div
                  className={cn("h-full w-full origin-left rounded-full bg-accent3", !reduceMotion && "transition-transform duration-200", "motion-reduce:transition-none")}
                  style={{ transform: `scaleX(${initialPercent / 100})` }}
                />
              </div>
              <div
                className="flex items-center justify-between font-mono text-[11px] tabular-nums text-text-muted"
                dir="ltr"
              >
                <span>
                  Duty {initialDuty}/{maxDuty}
                </span>
                <span>{formatPwmFrequency(pwmFrequency)}</span>
              </div>
            </div>
          )}

          {isDigitalInput && (
            <div className="flex items-center justify-between gap-2 border-t border-border-color/70 pt-3 text-xs">
              <span className="text-text-secondary">حالت خواندنی</span>
              <span className="font-semibold text-text-primary">ورودی دیجیتال</span>
            </div>
          )}

          {isAnalogInput && (
            <div className="space-y-2 border-t border-border-color/70 pt-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-text-secondary">بازه ADC1</span>
                <span className="font-mono font-semibold tabular-nums text-text-primary" dir="ltr">
                  0..{adcMaxVal}
                </span>
              </div>
              <div
                className="relative h-2 w-full overflow-hidden rounded-full bg-secondary"
                dir="ltr"
              >
                {adcHighThreshold > 0 && adcLowThreshold <= adcHighThreshold ? (
                  <>
                    <div
                      className="absolute inset-y-0 bg-accent3/35"
                      style={{
                        left: `${atlPercent}%`,
                        width: `${Math.max(2, athPercent - atlPercent)}%`,
                      }}
                    />
                    <div
                      className="absolute inset-y-0 w-0.5 bg-accent3"
                      style={{ left: `${athPercent}%` }}
                    />
                  </>
                ) : (
                  <div className="h-full w-1/3 rounded-full bg-accent3/55" />
                )}
              </div>
              <div
                className="flex items-center justify-between font-mono text-[11px] tabular-nums text-text-muted"
                dir="ltr"
              >
                <span>{adcSampleIntervalMs}ms</span>
                <span>
                  {adcHighThreshold > 0
                    ? `ATL ${adcLowThreshold} / ATH ${adcHighThreshold}`
                    : `Δ ${adcDeltaThreshold}`}
                </span>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 border-t border-border-color/60 pt-2.5 text-[11px] text-text-muted">
            <span className="truncate">{typeMeta.label}</span>
            <span
              className="shrink-0 font-mono font-semibold tabular-nums text-text-secondary"
              dir="ltr"
            >
              {pinDisplay}
            </span>
          </div>
        </div>

        {/* Clean Unboxed Configuration Summary */}
        <dl className="divide-y divide-border-color/60 text-xs">
          <div className="flex items-center justify-between gap-2 py-2.5">
            <dt className="text-text-secondary">نوع قطعه</dt>
            <dd className="flex items-center gap-2 font-semibold text-text-primary">
              <span>{typeMeta.label}</span>
              {step !== 0 && (
                <button
                  type="button"
                  onClick={() => onJumpToStep(0)}
                  className="inline-flex min-h-11 cursor-pointer items-center rounded-sm px-2 text-[11px] font-medium text-accent3 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
                >
                  تغییر
                </button>
              )}
            </dd>
          </div>

          <div className="flex items-center justify-between gap-2 py-2.5">
            <dt className="text-text-secondary">اتصال سخت‌افزاری</dt>
            <dd className="flex items-center gap-2 font-medium text-text-primary">
              <span className="max-w-36 truncate font-mono tabular-nums" dir="ltr">
                {pinDisplay}
              </span>
              {step !== 1 && maxUnlockedStep >= 1 && (
                <button
                  type="button"
                  onClick={() => onJumpToStep(1)}
                  className="inline-flex min-h-11 cursor-pointer items-center rounded-sm px-2 font-sans text-[11px] font-medium text-accent3 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
                >
                  تغییر
                </button>
              )}
            </dd>
          </div>

          <div className="flex items-center justify-between gap-2 py-2.5">
            <dt className="text-text-secondary">رفتار و دقت</dt>
            <dd
              className={cn(
                "max-w-40 truncate font-medium text-text-primary",
                (isAnalogOutput || isAnalogInput) && "font-mono tabular-nums",
              )}
              dir={isAnalogOutput || isAnalogInput ? "ltr" : "rtl"}
            >
              {behaviorSummary}
            </dd>
          </div>

          <div className="flex items-center justify-between gap-2 py-2.5">
            <dt className="text-text-secondary">گروه نمایش</dt>
            <dd className="max-w-36 truncate font-semibold text-text-primary">{resolvedGroup}</dd>
          </div>
        </dl>
      </div>

      {/* Subtle Hub Capacity Meter */}
      <div className="space-y-1.5 border-t border-border-color/70 pt-3.5">
        <div className="flex items-center justify-between text-[11px]">
          <span className="text-text-secondary">ظرفیت هاب مرکزی</span>
          <span
            className={cn(
              "font-mono font-semibold tabular-nums",
              isNearCapacity ? "text-warning-foreground" : "text-text-primary",
            )}
            dir="ltr"
          >
            {activeSegmentCount} / {MAX_TOTAL_SEGMENTS}
          </span>
        </div>
        <div
          className="h-1.5 w-full overflow-hidden rounded-full bg-secondary"
          role="progressbar"
          aria-label="ظرفیت مصرف‌شده هاب مرکزی"
          aria-valuemin={0}
          aria-valuemax={MAX_TOTAL_SEGMENTS}
          aria-valuenow={Math.min(activeSegmentCount, MAX_TOTAL_SEGMENTS)}
          aria-valuetext={`${activeSegmentCount} از ${MAX_TOTAL_SEGMENTS} قطعه فعال`}
          dir="ltr"
        >
          <div
            className={cn(
              "h-full w-full origin-left rounded-full",
              !reduceMotion && "transition-transform duration-300",
              "motion-reduce:transition-none",
              activeSegmentCount >= MAX_TOTAL_SEGMENTS
                ? "bg-destructive"
                : isNearCapacity
                  ? "bg-warning"
                  : "bg-accent3/80",
            )}
            style={{ transform: `scaleX(${capacityPercent / 100})` }}
          />
        </div>
      </div>
    </aside>
  );
}
