"use client";

import { useState } from "react";
import { AutoHeight, Blur } from "@/components/animate-ui/primitives/effects";
import { DashboardSlider } from "@/components/motion/dashboard-slider";
import { Grid } from "@/components/ui/grid";
import { Check } from "@/components/ui/hugeicons-groups/controls";
import { RefreshCw, Sliders } from "@/components/ui/hugeicons-groups/shell";
import { usePreferencesStore } from "@/features/iot";
import { DEFAULT_SLIDER_STYLE, SLIDER_STYLE_OPTIONS, type SliderVariant } from "@/lib/sliderStyles";

const AUTO_CONTEXT_BADGES = [
  { context: "کارت دیمر PWM", style: "Fluid" },
  { context: "تنظیمات ظاهر", style: "Inline" },
  { context: "تایمر خاموشی", style: "Ruler" },
  { context: "ساخت قطعه", style: "Bubble" },
  { context: "شروط و قوانین", style: "Range" },
] as const;

export default function SliderStyleSection() {
  const sliderStyle = usePreferencesStore((state) => state.sliderStyle);
  const setSliderStyle = usePreferencesStore((state) => state.setSliderStyle);
  const resetSliderStyle = usePreferencesStore((state) => state.resetSliderStyle);
  const [previewValue, setPreviewValue] = useState(64);

  const isDefaultSelected = sliderStyle === DEFAULT_SLIDER_STYLE;

  const activeOption =
    SLIDER_STYLE_OPTIONS.find((item) => item.id === sliderStyle) ?? SLIDER_STYLE_OPTIONS[0];

  const previewVariant: SliderVariant = sliderStyle === "auto" ? "inline" : sliderStyle;

  return (
    <div className="space-y-3" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <Sliders className="size-4 text-accent3 shrink-0" aria-hidden="true" />
          <h3 className="heading-group">سبک اسلایدرها</h3>
        </div>

        {!isDefaultSelected && (
          <button
            type="button"
            onClick={resetSliderStyle}
            className="inline-flex min-h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-xs text-text-muted transition-colors hover:bg-card-hover-bg hover:text-text-primary max-[359px]:whitespace-normal sm:min-h-0 sm:whitespace-nowrap"
          >
            <RefreshCw className="size-3.5 shrink-0" aria-hidden="true" />
            <span>بازگشت به هوشمند</span>
          </button>
        )}
      </div>

      {/* Live interactive preview for the currently selected slider style */}
      <div className="space-y-2.5 rounded-xl border border-border-color bg-card-bg-solid p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs">
          <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <span className="font-medium text-text-primary break-words">
              پیش‌نمایش زنده: {activeOption.title}
            </span>
            <span className="text-[11px] text-text-muted shrink-0" dir="ltr">
              ({activeOption.englishName})
            </span>
          </div>
          <span
            className="shrink-0 font-mono text-xs font-semibold tabular-nums text-accent3"
            dir="ltr"
          >
            {previewValue}%
          </span>
        </div>

        <AutoHeight deps={[sliderStyle, previewVariant]} className="py-0.5">
          <div className="space-y-2.5">
            <Blur key={previewVariant} initialBlur={8}>
              <DashboardSlider
                defaultVariant="inline"
                variantOverride={previewVariant}
                min={0}
                max={100}
                step={1}
                value={previewValue}
                onValueChange={setPreviewValue}
                label="روشنایی نمونه"
                icon={({ color, size }) => (
                  <Sliders style={{ color, width: size, height: size }} aria-hidden="true" />
                )}
                format={(v) => `${v}%`}
                unit="%"
                aria-label="پیش‌نمایش زنده اسلایدر"
                formatValueText={(v) => `${v} درصد`}
              />
            </Blur>

            {sliderStyle === "auto" && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-border-color/60">
                {AUTO_CONTEXT_BADGES.map((item) => (
                  <span
                    key={item.context}
                    className="inline-flex items-center gap-1 rounded-md border border-border-color bg-bg-main px-2 py-0.5 text-[10px] text-text-secondary"
                  >
                    <span>{item.context}:</span>
                    <span className="font-mono text-text-primary" dir="ltr">
                      {item.style}
                    </span>
                  </span>
                ))}
              </div>
            )}
          </div>
        </AutoHeight>
      </div>

      <Grid cols={2} gap="sm" className="gap-2.5">
        {SLIDER_STYLE_OPTIONS.map((option) => {
          const isSelected = sliderStyle === option.id;

          return (
            <button
              key={option.id}
              type="button"
              onClick={() => setSliderStyle(option.id)}
              aria-pressed={isSelected}
              className={`group flex flex-col justify-between gap-2 p-3 rounded-lg border text-right transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${
                option.id === "auto" ? "col-span-full" : ""
              } ${
                isSelected
                  ? "border-accent3 bg-card-hover-bg"
                  : "border-border-color bg-card-bg-solid hover:border-text-muted hover:bg-card-hover-bg/60"
              }`}
            >
              <div className="flex items-start justify-between gap-2 w-full">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs sm:text-sm font-semibold text-text-primary">
                      {option.title}
                    </span>
                    <span className="text-[11px] text-text-muted" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-[11px] font-mono text-text-muted" dir="ltr">
                      {option.englishName}
                    </span>
                    {option.isDefault && (
                      <>
                        <span className="text-[11px] text-text-muted" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-[11px] text-accent3">پیش‌فرض</span>
                      </>
                    )}
                  </div>
                  <p className="text-[11px] text-text-muted mt-1 leading-5">{option.description}</p>
                </div>

                <span
                  className={`flex size-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                    isSelected
                      ? "border-accent3 bg-accent3 text-accent3-foreground"
                      : "border-border-color bg-transparent text-transparent"
                  }`}
                  aria-hidden="true"
                >
                  <Check className="size-3.5" />
                </span>
              </div>
            </button>
          );
        })}
      </Grid>
    </div>
  );
}
