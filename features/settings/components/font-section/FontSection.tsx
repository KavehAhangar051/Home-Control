"use client";

import { LoaderCircle } from "lucide-react";
import { useState } from "react";
import { Check } from "@/components/ui/hugeicons-groups/controls";
import { RefreshCw } from "@/components/ui/hugeicons-groups/shell";
import { useIoTStore } from "@/features/iot";
import {
  DASHBOARD_FONTS,
  type DashboardFontId,
  type DashboardFontOption,
  DEFAULT_DASHBOARD_FONT,
  ensureDashboardFontLoaded,
} from "@/lib/fonts";
import { triggerHaptic } from "@/lib/haptics";

export default function FontSection() {
  const selectedFont = useIoTStore((state) => state.selectedFont);
  const setSelectedFont = useIoTStore((state) => state.setSelectedFont);
  const resetFont = useIoTStore((state) => state.resetFont);
  const [pendingFontId, setPendingFontId] = useState<DashboardFontId | null>(null);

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
    <div className="space-y-fluid-xs">
      <div className="flex flex-wrap items-start justify-between gap-2.5 sm:gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <h3 className="heading-group">فونت داشبورد</h3>
          <p className="text-xs leading-5 text-text-muted">
            پنج فونت محلی داشبورد؛ فونت انتخابی فقط یک‌بار دانلود و سپس روی همین دستگاه کش می‌شود و در
            بارهای بعد بدون درخواست شبکه لود می‌گردد.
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

      <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2 sm:grid-cols-3 sm:gap-2.5">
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
              }`}
            >
              <span className="flex w-full min-w-0 items-start justify-between gap-2">
                <span
                  className="min-w-0 truncate text-xs font-semibold text-text-primary"
                  title={font.name}
                >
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
                className="mt-1 block w-full min-w-0 truncate text-base leading-6 text-text-primary"
                style={{ fontFamily: font.cssFamily }}
              >
                {font.sampleText}
              </span>

              <span className="flex w-full items-center justify-between gap-2 text-[11px] leading-4 text-text-muted">
                <span className="min-w-0 truncate">{font.description}</span>
                {isPending && (
                  <LoaderCircle
                    className="size-3 shrink-0 animate-spin text-accent3"
                    aria-hidden="true"
                  />
                )}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
