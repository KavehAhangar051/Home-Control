"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ColorPicker,
  ColorPickerArea,
  ColorPickerContent,
  ColorPickerEyeDropper,
  ColorPickerHexInput,
  ColorPickerHue,
  ColorPickerPreset,
  ColorPickerPresets,
  ColorPickerTrigger,
} from "@/components/motion/color-picker";
import { DashboardSlider } from "@/components/motion/dashboard-slider";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Palette, RefreshCw, SlidersHorizontal } from "@/components/ui/dashboard-direct-icons";
import { Select } from "@/components/ui/select";
import type { Segment } from "@/features/iot/hooks/store/types";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import {
  type SegmentPersonalization,
  usePreferencesStore,
} from "@/features/iot/hooks/usePreferencesStore";
import { isAnalogInputSegment } from "@/features/iot/utils/analogInput";
import { isAnalogOutputSegment } from "@/features/iot/utils/analogOutput";
import { SLIDER_STYLE_OPTIONS } from "@/lib/sliderStyles";

const QUICK_SWATCHES = [
  "#E5E7EB",
  "#3B82F6",
  "#06B6D4",
  "#10B981",
  "#F59E0B",
  "#8B5CF6",
  "#EC4899",
  "#F97316",
] as const;

const EMPTY_PERSONALIZATION: SegmentPersonalization = {};

function getSegmentTypeLabel(segment: Segment): string {
  if (isAnalogOutputSegment(segment)) return "خروجی آنالوگ";

  if (isAnalogInputSegment(segment)) return "ورودی آنالوگ";

  if (segment.type === "input") return "ورودی دیجیتال";

  return "خروجی دیجیتال";
}

export default function SegmentPersonalizationSection() {
  const segments = useIoTStore((state) => state.segments);

  const editableSegments = useMemo(
    () => segments.filter((segment) => segment.type !== "placeholder"),
    [segments],
  );

  const [selectedSegmentId, setSelectedSegmentId] = useState(() => editableSegments[0]?.id ?? "");
  const [previewValue, setPreviewValue] = useState(62);
  const [draftPersonalization, setDraftPersonalization] = useState<SegmentPersonalization>({});
  const [openPicker, setOpenPicker] = useState<"background" | "accent" | null>(null);

  const personalization = usePreferencesStore(
    (state) => state.segmentPersonalizations[selectedSegmentId] ?? EMPTY_PERSONALIZATION,
  );

  const setSegmentPersonalization = usePreferencesStore((state) => state.setSegmentPersonalization);

  const selectedSegment = editableSegments.find((segment) => segment.id === selectedSegmentId);
  const isAnalogOutput = selectedSegment ? isAnalogOutputSegment(selectedSegment) : false;
  const selectedSliderVariant = draftPersonalization.sliderVariant ?? "auto";

  const hasUnsavedChanges =
    (draftPersonalization.backgroundColor ?? "") !== (personalization.backgroundColor ?? "") ||
    (draftPersonalization.accentColor ?? "") !== (personalization.accentColor ?? "") ||
    (draftPersonalization.sliderVariant ?? "auto") !== (personalization.sliderVariant ?? "auto");

  useEffect(() => {
    if (!editableSegments.length) {
      setSelectedSegmentId("");

      return;
    }

    const firstSegment = editableSegments[0];
    if (firstSegment && !editableSegments.some((segment) => segment.id === selectedSegmentId)) {
      setSelectedSegmentId(firstSegment.id);
    }
  }, [editableSegments, selectedSegmentId]);

  useEffect(() => {
    setDraftPersonalization({
      ...(personalization.backgroundColor !== undefined
        ? { backgroundColor: personalization.backgroundColor }
        : {}),
      ...(personalization.accentColor !== undefined
        ? { accentColor: personalization.accentColor }
        : {}),
      ...(personalization.sliderVariant !== undefined
        ? { sliderVariant: personalization.sliderVariant }
        : {}),
    });
  }, [personalization.backgroundColor, personalization.accentColor, personalization.sliderVariant]);

  const previewStyle: React.CSSProperties = {
    backgroundColor: draftPersonalization.backgroundColor
      ? `color-mix(in srgb, ${draftPersonalization.backgroundColor} 24%, var(--card-bg))`
      : undefined,
    borderColor: draftPersonalization.accentColor ?? undefined,
  };

  if (!editableSegments.length) {
    return (
      <section
        className="space-y-fluid-sm text-start"
        dir="rtl"
        aria-labelledby="segment-personalization-title"
      >
        <div className="flex items-center gap-2">
          <Palette className="size-4 text-accent3" aria-hidden="true" />
          <h2 id="segment-personalization-title" className="heading-panel">
            شخصی‌سازی قطعات
          </h2>
        </div>
        <div className="rounded-xl border border-dashed border-border-color bg-bg-main/60 px-4 py-9 text-center">
          <p className="text-sm font-semibold text-text-primary">
            هنوز قطعه‌ای برای شخصی‌سازی وجود ندارد
          </p>
          <p className="mt-1 text-xs leading-5 text-text-secondary">
            ابتدا یک قطعه به داشبورد اضافه کن.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section
      className="space-y-fluid-md text-start"
      dir="rtl"
      aria-labelledby="segment-personalization-title"
    >
      <header className="space-y-fluid-unit">
        <div className="flex items-center gap-2">
          <Palette className="size-4 text-accent3" aria-hidden="true" />
          <h2 id="segment-personalization-title" className="heading-panel">
            شخصی‌سازی قطعات
          </h2>
        </div>
        <p className="text-xs leading-5 text-text-secondary">
          ظاهر هر قطعه را مستقل تنظیم کن؛ این تغییرات فقط در همین مرورگر ذخیره می‌شوند.
        </p>
      </header>

      <div className="space-y-1.5">
        <label
          htmlFor="segment-personalization-target"
          className="block text-xs font-medium text-text-secondary"
        >
          انتخاب قطعه
        </label>
        <Select
          id="segment-personalization-target"
          value={selectedSegmentId}
          onChange={(event) => setSelectedSegmentId(event.target.value)}
          dir="rtl"
          className="h-11 w-full rounded-xl"
        >
          {editableSegments.map((segment) => (
            <option key={segment.id} value={segment.id}>
              {segment.title} · {getSegmentTypeLabel(segment)}
            </option>
          ))}
        </Select>
      </div>

      {selectedSegment && (
        <>
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3">
              <h3 className="heading-group">پیش‌نمایش زنده</h3>
              <span className="text-xs text-text-muted">بدون تغییر وضعیت دستگاه</span>
            </div>
            <Card
              className="!gap-3 !rounded-xl !border !p-4 !shadow-none transition-[background-color,border-color] duration-150"
              style={previewStyle}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p
                    className="truncate text-sm font-semibold text-text-primary"
                    title={selectedSegment.title}
                  >
                    {selectedSegment.title}
                  </p>
                  <p className="mt-1 text-xs text-text-secondary">
                    {getSegmentTypeLabel(selectedSegment)}
                  </p>
                </div>
                <span
                  className="size-9 shrink-0 rounded-lg border border-border-color/70 bg-card-bg-solid"
                  style={
                    draftPersonalization.accentColor
                      ? { borderColor: draftPersonalization.accentColor }
                      : undefined
                  }
                  aria-hidden="true"
                />
              </div>
              {isAnalogOutput && (
                <div className="space-y-2 border-t border-border-color/70 pt-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-text-secondary">
                      پیش‌نمایش اسلایدر
                    </span>
                    <span
                      className="font-mono text-xs font-semibold tabular-nums text-text-primary"
                      dir="ltr"
                    >
                      {previewValue}%
                    </span>
                  </div>
                  <DashboardSlider
                    defaultVariant="fluid"
                    {...(selectedSliderVariant !== "auto"
                      ? { variantOverride: selectedSliderVariant }
                      : {})}
                    min={0}
                    max={100}
                    step={1}
                    value={previewValue}
                    onValueChange={setPreviewValue}
                    label="شدت"
                    format={(value) => `${value}%`}
                    unit="%"
                    aria-label="پیش‌نمایش اسلایدر شخصی‌سازی"
                    formatValueText={(value) => `${value} درصد`}
                  />
                </div>
              )}
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-3 @md/workspace:grid-cols-2">
            <div
              className={`relative space-y-2 rounded-xl border border-border-color bg-card-bg-solid p-3 ${openPicker === "background" ? "z-30" : "z-0"}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="heading-group">رنگ پس‌زمینه</h3>
                  <p className="mt-1 text-xs text-text-secondary">
                    رنگ به‌صورت ملایم با سطح کارت ترکیب می‌شود.
                  </p>
                </div>
                <ColorPicker
                  value={draftPersonalization.backgroundColor || "#26313F"}
                  onValueChange={(color) =>
                    setDraftPersonalization((current) => ({ ...current, backgroundColor: color }))
                  }
                  alpha={false}
                  open={openPicker === "background"}
                  onOpenChange={(open) => setOpenPicker(open ? "background" : null)}
                >
                  <ColorPickerTrigger />
                  <ColorPickerContent align="start">
                    <ColorPickerArea />
                    <div className="flex items-center gap-2">
                      <ColorPickerEyeDropper />
                      <div className="flex flex-1 flex-col gap-2">
                        <ColorPickerHue />
                      </div>
                    </div>
                    <ColorPickerHexInput />
                    <ColorPickerPresets>
                      {QUICK_SWATCHES.map((color) => (
                        <ColorPickerPreset key={color} value={color} />
                      ))}
                    </ColorPickerPresets>
                  </ColorPickerContent>
                </ColorPicker>
              </div>
              {draftPersonalization.backgroundColor && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setDraftPersonalization(({ backgroundColor: _removed, ...current }) => current);
                  }}
                  className="h-8 px-2 text-xs"
                >
                  حذف رنگ پس‌زمینه
                </Button>
              )}
            </div>

            <div
              className={`relative space-y-2 rounded-xl border border-border-color bg-card-bg-solid p-3 ${openPicker === "accent" ? "z-30" : "z-0"}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="heading-group">رنگ حاشیه و تأکید</h3>
                  <p className="mt-1 text-xs text-text-secondary">
                    برای پیدا کردن سریع‌تر قطعه در نگاه اول.
                  </p>
                </div>
                <ColorPicker
                  value={draftPersonalization.accentColor || "#3B82F6"}
                  onValueChange={(color) =>
                    setDraftPersonalization((current) => ({ ...current, accentColor: color }))
                  }
                  alpha={false}
                  open={openPicker === "accent"}
                  onOpenChange={(open) => setOpenPicker(open ? "accent" : null)}
                >
                  <ColorPickerTrigger />
                  <ColorPickerContent align="start">
                    <ColorPickerArea />
                    <div className="flex items-center gap-2">
                      <ColorPickerEyeDropper />
                      <div className="flex flex-1 flex-col gap-2">
                        <ColorPickerHue />
                      </div>
                    </div>
                    <ColorPickerHexInput />
                    <ColorPickerPresets>
                      {QUICK_SWATCHES.map((color) => (
                        <ColorPickerPreset key={color} value={color} />
                      ))}
                    </ColorPickerPresets>
                  </ColorPickerContent>
                </ColorPicker>
              </div>
              {draftPersonalization.accentColor && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setDraftPersonalization(({ accentColor: _removed, ...current }) => current);
                  }}
                  className="h-8 px-2 text-xs"
                >
                  حذف رنگ حاشیه
                </Button>
              )}
            </div>
          </div>

          {isAnalogOutput && (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="size-4 text-accent3" aria-hidden="true" />
                <h3 className="heading-group">نوع اسلایدر این قطعه</h3>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {SLIDER_STYLE_OPTIONS.map((option) => {
                  const isSelected = selectedSliderVariant === option.id;

                  return (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() =>
                        setDraftPersonalization((current) => ({
                          ...current,
                          sliderVariant: option.id,
                        }))
                      }
                      aria-pressed={isSelected}
                      className={`flex min-h-11 items-center justify-between gap-3 rounded-lg border px-3 py-2 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${isSelected ? "border-accent3 bg-card-hover-bg" : "border-border-color bg-card-bg-solid hover:bg-card-hover-bg/60"}`}
                    >
                      <span className="min-w-0">
                        <span className="block text-xs font-semibold text-text-primary">
                          {option.title}
                        </span>
                        <span className="mt-0.5 block text-xs text-text-muted" dir="ltr">
                          {option.englishName}
                        </span>
                      </span>
                      <span
                        className={`size-4 shrink-0 rounded-full border ${isSelected ? "border-accent3 bg-accent3 shadow-[inset_0_0_0_3px_var(--card-bg-solid)]" : "border-border-color"}`}
                        aria-hidden="true"
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-color pt-3">
            <Button
              type="button"
              variant="default"
              size="sm"
              onClick={() => {
                setSegmentPersonalization(selectedSegmentId, {
                  ...(draftPersonalization.backgroundColor !== undefined
                    ? { backgroundColor: draftPersonalization.backgroundColor }
                    : {}),
                  ...(draftPersonalization.accentColor !== undefined
                    ? { accentColor: draftPersonalization.accentColor }
                    : {}),
                  ...(draftPersonalization.sliderVariant !== undefined
                    ? { sliderVariant: draftPersonalization.sliderVariant }
                    : {}),
                });
              }}
              disabled={!hasUnsavedChanges}
              className="min-h-10 gap-2 text-xs"
            >
              ذخیره تغییرات
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDraftPersonalization({})}
              disabled={
                !draftPersonalization.backgroundColor &&
                !draftPersonalization.accentColor &&
                !draftPersonalization.sliderVariant
              }
              className="min-h-10 gap-2 text-xs"
            >
              <RefreshCw className="size-3.5" aria-hidden="true" />
              بازنشانی پیش‌نویس
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
