"use client";

import { Type } from "lucide-react";
import { useCallback } from "react";
import { Grid } from "@/components/ui/grid";
import { Check } from "@/components/ui/hugeicons-groups/controls";
import { RefreshCw } from "@/components/ui/hugeicons-groups/shell";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import {
  DASHBOARD_FONTS,
  DEFAULT_DASHBOARD_FONT,
  ensureDashboardFontLoaded,
  getDashboardFontFamilyCss,
  getDashboardFontOption,
} from "@/lib/fonts";

export default function FontSection() {
  const selectedFont = useIoTStore((state) => state.selectedFont);
  const setSelectedFont = useIoTStore((state) => state.setSelectedFont);
  const resetFont = useIoTStore((state) => state.resetFont);

  const isDefaultSelected = selectedFont === DEFAULT_DASHBOARD_FONT;
  const activeOption = getDashboardFontOption(selectedFont);
  const activeFontFamily = getDashboardFontFamilyCss(selectedFont);

  const handleIntentLoad = useCallback((fontId: (typeof DASHBOARD_FONTS)[number]["id"]) => {
    ensureDashboardFontLoaded(fontId);
  }, []);

  return (
    <div className="space-y-3" dir="rtl">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <Type className="size-4 text-accent3 shrink-0" aria-hidden="true" />
          <h4 className="text-xs font-semibold text-text-secondary">فونت داشبورد</h4>
        </div>

        {!isDefaultSelected && (
          <button
            type="button"
            onClick={resetFont}
            className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-text-muted hover:text-text-primary transition-colors py-1 px-2 rounded-md hover:bg-card-hover-bg shrink-0 whitespace-nowrap"
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            <span>بازگشت به دانا</span>
          </button>
        )}
      </div>

      {/* Live Specimen Preview for Active Typeface */}
      <div className="rounded-xl border border-border-color bg-card-bg-solid p-3.5 dark:shadow-[inset_0_1px_0_0_oklch(1_0_0/0.06)]">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p
              data-font-preview="true"
              style={{ fontFamily: activeFontFamily }}
              className="text-sm font-bold text-text-primary truncate"
            >
              روشنایی پذیرایی و کنترل دما
            </p>
            <p
              data-font-preview="true"
              style={{ fontFamily: activeFontFamily }}
              className="mt-0.5 text-xs text-text-secondary truncate tabular-nums"
            >
              {activeOption.sampleText}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0" dir="ltr">
            <span className="rounded border border-accent4/30 bg-accent4-transparent px-1.5 py-0.5 font-mono text-[11px] font-medium tabular-nums text-accent4">
              GPIO 16
            </span>
            <span className="rounded border border-border-color bg-secondary px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-text-primary">
              78%
            </span>
          </div>
        </div>
      </div>

      <Grid cols={2} gap="sm" className="gap-2.5">
        {DASHBOARD_FONTS.map((font) => {
          const isSelected = selectedFont === font.id;
          const fontFamilyCss = getDashboardFontFamilyCss(font.id);

          return (
            <button
              key={font.id}
              type="button"
              onClick={() => {
                ensureDashboardFontLoaded(font.id);
                setSelectedFont(font.id);
              }}
              onPointerEnter={() => handleIntentLoad(font.id)}
              onFocus={() => handleIntentLoad(font.id)}
              aria-pressed={isSelected}
              className={`group flex flex-col justify-between gap-2.5 p-3.5 rounded-xl border text-right transition-[border-color,background-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 dark:shadow-[inset_0_1px_0_0_oklch(1_0_0/0.05)] ${
                isSelected
                  ? "border-accent3 bg-card-hover-bg"
                  : "border-border-color bg-card-bg-solid hover:border-text-muted hover:bg-card-hover-bg/60"
              }`}
            >
              <div className="flex items-start justify-between gap-2 w-full">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      data-font-preview="true"
                      style={{ fontFamily: fontFamilyCss }}
                      className="text-sm font-semibold text-text-primary"
                    >
                      {font.name}
                    </span>
                    <span className="text-[11px] text-text-muted" aria-hidden="true">
                      ·
                    </span>
                    <span
                      data-font-preview="true"
                      style={{ fontFamily: fontFamilyCss }}
                      className="text-[11px] text-text-muted"
                      dir="ltr"
                    >
                      {font.englishName}
                    </span>
                    {font.isDefault && (
                      <>
                        <span className="text-[11px] text-text-muted" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-[11px] text-text-muted">پیش‌فرض</span>
                      </>
                    )}
                  </div>
                  <p className="text-[11px] text-text-muted mt-1 leading-5">{font.description}</p>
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

              <div className="w-full pt-2 border-t border-border-color/70">
                <p
                  data-font-preview="true"
                  style={{ fontFamily: fontFamilyCss }}
                  className="text-xs leading-6 text-text-secondary truncate tabular-nums"
                >
                  {font.sampleText}
                </p>
              </div>
            </button>
          );
        })}
      </Grid>
    </div>
  );
}
