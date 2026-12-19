"use client";

import { LoaderCircle } from "@/components/ui/dashboard-direct-icons";
import { useState } from "react";
import { DashboardSlider } from "@/components/motion/dashboard-slider";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { Check } from "@/components/ui/hugeicons-groups/controls";
import { RefreshCw } from "@/components/ui/hugeicons-groups/shell";
import { useIoTStore, usePreferencesStore } from "@/features/iot";
import {
  DASHBOARD_BODY_SCALE_STEP,
  DASHBOARD_FONTS,
  DASHBOARD_HEADING_SCALE_STEP,
  type DashboardFontId,
  type DashboardFontOption,
  DEFAULT_DASHBOARD_BODY_SCALE,
  DEFAULT_DASHBOARD_FONT,
  DEFAULT_DASHBOARD_HEADING_SCALE,
  ensureDashboardFontLoaded,
  MAX_DASHBOARD_BODY_SCALE,
  MAX_DASHBOARD_HEADING_SCALE,
  MIN_DASHBOARD_BODY_SCALE,
  MIN_DASHBOARD_HEADING_SCALE,
} from "@/lib/fonts";
import { triggerHaptic } from "@/lib/haptics";

function formatScalePercent(scale: number): string {
  return `${Math.round(scale * 100)}%`;
}

export default function FontSection() {
  const selectedFont = useIoTStore((state) => state.selectedFont);
  const setSelectedFont = useIoTStore((state) => state.setSelectedFont);
  const resetFont = useIoTStore((state) => state.resetFont);
  const headingScale = usePreferencesStore((state) => state.headingScale);
  const bodyScale = usePreferencesStore((state) => state.bodyScale);
  const setHeadingScale = usePreferencesStore((state) => state.setHeadingScale);
  const setBodyScale = usePreferencesStore((state) => state.setBodyScale);
  const resetFontScales = usePreferencesStore((state) => state.resetFontScales);
  const [pendingFontId, setPendingFontId] = useState<DashboardFontId | null>(null);
  const reduceMotion = useDashboardReducedMotion();

  const hasCustomScales =
    headingScale !== DEFAULT_DASHBOARD_HEADING_SCALE || bodyScale !== DEFAULT_DASHBOARD_BODY_SCALE;

  const handleSelectFont = (font: DashboardFontOption) => {
    if (font.id === selectedFont) return;

    setSelectedFont(font.id);

    if (font.id === DEFAULT_DASHBOARD_FONT) {
      setPendingFontId(null);

      return;
    }

    setPendingFontId(font.id);
    void ensureDashboardFontLoaded(font.id)
      .catch(() => undefined)
      .finally(() => {
        setPendingFontId((current) => (current === font.id ? null : current));
      });
  };

  return (
    <div className="@container/fonts min-w-0 space-y-fluid-sm">
      <div className="min-w-0 space-y-fluid-xs">
        <div className="flex flex-wrap items-start justify-between gap-2.5 sm:gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <h3 className="heading-group">فونت داشبورد</h3>
            <p className="text-xs leading-5 text-text-muted">
              پنج فونت محلی داشبورد؛ فونت انتخابی فقط یک‌بار دانلود و سپس روی همین دستگاه کش می‌شود و
              در بارهای بعد بدون درخواست شبکه لود می‌گردد.
            </p>
          </div>
          {selectedFont !== DEFAULT_DASHBOARD_FONT && (
            <button
              type="button"
              onClick={() => {
                resetFont();
                triggerHaptic("toggleOn");
              }}
              className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-text-muted transition-colors hover:bg-card-hover-bg hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
            >
              <RefreshCw className="size-3.5" aria-hidden="true" />
              <span>استفاده از دانا</span>
            </button>
          )}
        </div>

        <div className="grid min-w-0 grid-cols-1 gap-2 @sm/fonts:grid-cols-2 @lg/fonts:grid-cols-3 @sm/fonts:gap-2.5">
          {DASHBOARD_FONTS.map((font) => {
            const isSelected = font.id === selectedFont;
            const isPending = pendingFontId === font.id;

            return (
              <button
                key={font.id}
                type="button"
                aria-pressed={isSelected}
                aria-label={`${font.name}${isSelected ? "؛ انتخاب شده" : ""}`}
                onClick={() => handleSelectFont(font)}
                className={`group flex min-h-[96px] w-full min-w-0 flex-col items-start justify-between gap-2 rounded-xl border p-3 text-start transition-[border-color,background-color] duration-150 ${
                  isSelected
                    ? "border-accent3 bg-card-hover-bg"
                    : "border-border-color bg-card-bg-solid hover:border-accent3/50"
                } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 focus-visible:ring-offset-2 focus-visible:ring-offset-bg-main`}
              >
                <span className="flex w-full min-w-0 items-start justify-between gap-2">
                  <span className="min-w-0 flex-1 break-words text-xs font-semibold text-text-primary">
                    {font.name}
                  </span>
                  <span
                    className={`flex size-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                      isSelected
                        ? "border-accent3 bg-accent3 text-accent3-foreground"
                        : "border-border-color text-transparent group-hover:border-accent3/50"
                    }`}
                    aria-hidden="true"
                  >
                    <Check className="size-3.5" />
                  </span>
                </span>

                <span
                  data-font-preview
                  className="mt-1 block w-full min-w-0 break-words text-base leading-6 text-text-primary"
                  style={{ fontFamily: font.cssFamily }}
                >
                  {font.sampleText}
                </span>

                <span className="flex w-full min-w-0 items-center justify-between gap-2 text-[11px] leading-4 text-text-muted">
                  <span className="min-w-0 flex-1 break-words">{font.description}</span>
                  {isPending && (
                    <LoaderCircle
                      className={`size-4 shrink-0 text-accent3 ${reduceMotion ? "" : "animate-spin"} motion-reduce:animate-none`}
                      aria-hidden="true"
                    />
                  )}
                </span>
              </button>
            );
          })}
        </div>
        <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
          {pendingFontId
            ? `در حال بارگذاری فونت ${DASHBOARD_FONTS.find((font) => font.id === pendingFontId)?.name ?? ""}`
            : ""}
        </p>
      </div>

      <div className="space-y-2.5 border-t border-border-color/70 pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 flex-1 space-y-0.5">
            <h4 className="heading-subgroup">مقیاس اندازه تیترها و متن</h4>
            <p className="text-xs leading-5 text-text-muted">
              اندازهٔ تیترها و متن‌های بدنه به‌صورت جداگانه و بدون تغییر چیدمان تنظیم می‌شوند.
            </p>
          </div>
          {hasCustomScales && (
            <button
              type="button"
              onClick={() => {
                resetFontScales();
                triggerHaptic("toggleOn");
              }}
              className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-text-muted transition-colors hover:bg-card-hover-bg hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
            >
              <RefreshCw className="size-3.5" aria-hidden="true" />
              <span>بازنشانی اندازه</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div className="flex min-w-0 flex-col justify-between gap-2.5 rounded-xl border border-border-color bg-card-bg-solid p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <span className="block text-xs font-semibold text-text-primary">اندازه تیترها</span>
                <p className="mt-0.5 text-xs leading-5 text-text-secondary">
                  عنوان‌های صفحات، پنل‌ها و کارت‌ها
                </p>
              </div>
              <span
                dir="ltr"
                className="shrink-0 rounded-md bg-bg-main px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-accent3"
              >
                {formatScalePercent(headingScale)}
              </span>
            </div>

            <DashboardSlider
              defaultVariant="inline"
              min={MIN_DASHBOARD_HEADING_SCALE}
              max={MAX_DASHBOARD_HEADING_SCALE}
              step={DASHBOARD_HEADING_SCALE_STEP}
              value={headingScale}
              onValueChange={setHeadingScale}
              label="اندازه تیترها"
              format={formatScalePercent}
              unit="%"
              aria-label="مقیاس اندازه تیترها"
              formatValueText={(v) => `${Math.round(v * 100)} درصد`}
              className="min-h-11 min-w-11"
            />
          </div>

          <div className="flex min-w-0 flex-col justify-between gap-2.5 rounded-xl border border-border-color bg-card-bg-solid p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <span className="block text-xs font-semibold text-text-primary">اندازه متن</span>
                <p className="mt-0.5 text-xs leading-5 text-text-secondary">
                  متن‌های بدنه، توضیحات و برچسب‌ها
                </p>
              </div>
              <span
                dir="ltr"
                className="shrink-0 rounded-md bg-bg-main px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-accent3"
              >
                {formatScalePercent(bodyScale)}
              </span>
            </div>

            <DashboardSlider
              defaultVariant="inline"
              min={MIN_DASHBOARD_BODY_SCALE}
              max={MAX_DASHBOARD_BODY_SCALE}
              step={DASHBOARD_BODY_SCALE_STEP}
              value={bodyScale}
              onValueChange={setBodyScale}
              label="اندازه متن"
              format={formatScalePercent}
              unit="%"
              aria-label="مقیاس اندازه متن"
              formatValueText={(v) => `${Math.round(v * 100)} درصد`}
              className="min-h-11 min-w-11"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
