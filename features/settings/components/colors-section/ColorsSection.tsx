"use client";

import { useState } from "react";
import {
  ColorPicker,
  ColorPickerAlpha,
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
import { THEME_VARIANTS, type ThemeVariant } from "@/components/motion/theme-toggle-config";
import { useThemeToggle } from "@/components/motion/theme-toggle";
import { Check } from "@/components/ui/hugeicons-groups/controls";
import { Moon, RefreshCw, Sun } from "@/components/ui/hugeicons-groups/shell";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { usePreferencesStore } from "@/features/iot/hooks/usePreferencesStore";
import { triggerHaptic } from "@/lib/haptics";
import SliderStyleSection from "./SliderStyleSection";

const QUICK_SWATCHES = [
  "#E5E7EB",
  "#3B82F6",
  "#06B6D4",
  "#10B981",
  "#F59E0B",
  "#8B5CF6",
  "#EC4899",
  "#F97316",
];

const THEME_TRANSITION_OPTIONS: {
  value: ThemeVariant;
  title: string;
  description: string;
  isDefault?: boolean;
}[] = [
  {
    value: "circle-blur",
    title: "دایره بلور",
    description: "گسترش دایره‌ای با لبه‌ی نرم و محو",
    isDefault: true,
  },
  {
    value: "circle",
    title: "دایره",
    description: "گسترش دایره‌ای با لبه‌ی واضح",
  },
  {
    value: "rectangle",
    title: "مستطیل",
    description: "روشن‌شدن صفحه به‌شکل مستطیل از پایین",
  },
];

function ThemeTransitionPreview({ variant }: { variant: ThemeVariant }) {
  const revealClassName =
    variant === "rectangle"
      ? "absolute inset-x-0 bottom-0 h-1/2 bg-[#fafafa]"
      : `absolute bottom-[-2rem] left-1/2 size-16 -translate-x-1/2 rounded-full bg-[#fafafa] ${variant === "circle-blur" ? "blur-[3px]" : ""}`;

  return (
    <span
      className="relative isolate flex size-14 shrink-0 items-end justify-center overflow-hidden rounded-lg border border-border-color bg-[#141415]"
      aria-hidden="true"
    >
      <span className={revealClassName} />
    </span>
  );
}

export default function ColorsSection() {
  const accent3 = useIoTStore((state) => state.accent3);
  const setAccent3 = useIoTStore((state) => state.setAccent3);
  const accent4 = useIoTStore((state) => state.accent4);
  const setAccent4 = useIoTStore((state) => state.setAccent4);
  const accent4Secondary = usePreferencesStore((state) => state.accent4Secondary);
  const setAccent4Secondary = usePreferencesStore((state) => state.setAccent4Secondary);
  const accent4CycleEnabled = usePreferencesStore((state) => state.accent4CycleEnabled);
  const darkBlackness = useIoTStore((state) => state.darkBlackness);
  const setDarkBlackness = useIoTStore((state) => state.setDarkBlackness);
  const lightWhiteness = useIoTStore((state) => state.lightWhiteness);
  const setLightWhiteness = useIoTStore((state) => state.setLightWhiteness);
  const resetColors = useIoTStore((state) => state.resetColors);
  const resetFont = useIoTStore((state) => state.resetFont);
  const resetSliderStyle = usePreferencesStore((state) => state.resetSliderStyle);
  const themeTransitionVariant = usePreferencesStore((state) => state.themeTransitionVariant);
  const setThemeTransitionVariant = usePreferencesStore((state) => state.setThemeTransitionVariant);

  const resetThemeTransitionVariant = usePreferencesStore(
    (state) => state.resetThemeTransitionVariant,
  );

  const [openPicker, setOpenPicker] = useState<
    "accent3" | "accent4" | "accent4Secondary" | null
  >(null);

  const { isDark, mounted, toggle: toggleTheme } = useThemeToggle();

  const handleSelectTheme = (targetDark: boolean) => {
    if (isDark === targetDark) return;

    triggerHaptic("toggleOn");
    toggleTheme();
  };

  const handleResetAppearance = () => {
    resetColors();
    usePreferencesStore.getState().resetAccent4Cycle();
    resetFont();
    resetSliderStyle();
    resetThemeTransitionVariant();
  };

  return (
    <div className="space-y-6 text-right" dir="rtl">
      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={handleResetAppearance}
          className="inline-flex min-h-10 sm:min-h-8 cursor-pointer items-center gap-1.5 text-xs text-text-muted hover:text-text-primary transition-colors py-1.5 px-2.5 rounded-lg hover:bg-card-hover-bg shrink-0"
        >
          <RefreshCw className="size-3.5" aria-hidden="true" />
          <span>بازنشانی پیش‌فرض</span>
        </button>
      </div>

      {/* کنترل تم موبایل؛ نسخه دسکتاپ در تنظیمات اصلی قرار دارد. */}
      <div className="space-y-2.5 pb-4 border-b border-border-color md:hidden">
        <h4 className="text-xs font-semibold text-text-secondary">حالت نمایش</h4>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            aria-pressed={mounted ? !isDark : false}
            onClick={() => handleSelectTheme(false)}
            className={`flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${
              mounted && !isDark
                ? "border-accent3 bg-card-hover-bg text-text-primary"
                : "border-border-color bg-card-bg-solid text-text-secondary hover:text-text-primary"
            }`}
          >
            <Sun
              aria-hidden="true"
              className={`size-4 shrink-0 ${mounted && !isDark ? "text-accent3" : "text-text-muted"}`}
              strokeWidth={1.7}
            />
            <span>حالت روز</span>
          </button>

          <button
            type="button"
            aria-pressed={mounted ? isDark : true}
            onClick={() => handleSelectTheme(true)}
            className={`flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${
              !mounted || isDark
                ? "border-accent3 bg-card-hover-bg text-text-primary"
                : "border-border-color bg-card-bg-solid text-text-secondary hover:text-text-primary"
            }`}
          >
            <Moon
              aria-hidden="true"
              className={`size-4 shrink-0 ${!mounted || isDark ? "text-accent3" : "text-text-muted"}`}
              strokeWidth={1.7}
            />
            <span>حالت شب</span>
          </button>
        </div>
      </div>

      <div className="space-y-3 border-b border-border-color pb-4">
        <h4 className="text-xs font-semibold text-text-secondary">افکت تغییر تم</h4>
        <ToggleGroup
          variant="outline"
          size="sm"
          value={[themeTransitionVariant]}
          onValueChange={(values) => {
            const nextVariant = THEME_VARIANTS.find((variant) => variant === values[0]);

            if (nextVariant) {
              setThemeTransitionVariant(nextVariant);
              triggerHaptic("toggleOn");
            }
          }}
          spacing={2}
          aria-label="انتخاب افکت تغییر تم"
          className="grid w-full grid-cols-1 sm:grid-cols-3"
          dir="rtl"
        >
          {THEME_TRANSITION_OPTIONS.map((option) => (
            <ToggleGroupItem
              key={option.value}
              value={option.value}
              aria-label={`${option.title}؛ ${option.description}${option.isDefault ? "؛ پیش‌فرض" : ""}`}
              className="group relative flex min-h-[76px] w-full items-center gap-3 rounded-xl border border-border-color bg-card-bg-solid p-3 text-right text-xs transition-[border-color,background-color] duration-150 aria-pressed:border-accent3 aria-pressed:bg-card-hover-bg aria-pressed:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 sm:min-h-[148px] sm:flex-col sm:justify-center sm:gap-2 sm:text-center"
            >
              <ThemeTransitionPreview variant={option.value} />

              <span className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-none sm:items-center">
                <span className="flex flex-wrap items-center gap-1.5 sm:justify-center">
                  <span className="font-semibold text-text-primary">{option.title}</span>
                  {option.isDefault && (
                    <span className="rounded-md bg-accent3-transparent px-1.5 py-0.5 text-xs font-medium text-accent3">
                      پیش‌فرض
                    </span>
                  )}
                </span>
                <span className="text-xs leading-5 text-text-secondary">{option.description}</span>
              </span>

              <span
                className="flex size-5 shrink-0 items-center justify-center rounded-md border border-border-color text-transparent transition-colors duration-150 group-aria-pressed:border-accent3 group-aria-pressed:bg-accent3 group-aria-pressed:text-accent3-foreground sm:absolute sm:start-2 sm:top-2"
                aria-hidden="true"
              >
                <Check className="size-3.5" />
              </span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>

      {/* ۱. سبک اسلایدرهای داشبورد */}
      <div className="pb-4 border-b border-border-color">
        <SliderStyleSection />
      </div>

      {/* ۲. رنگ‌های جانبی */}
      <div className="space-y-1">
        <h4 className="text-xs font-semibold text-text-secondary mb-2">رنگ‌های جانبی</h4>

        {/* رنگ جانبی اول */}
        <div
          className={`relative flex items-center justify-between gap-3 py-3 px-3 rounded-lg border border-border-color bg-card-bg-solid ${
            openPicker === "accent3" ? "z-30" : "z-0"
          }`}
        >
          <div>
            <span className="text-xs font-medium text-text-primary">رنگ جانبی اول</span>
            <p className="text-xs text-text-secondary mt-0.5">المان‌ها، کادرهای فعال و نشانگرها</p>
          </div>

          <div className="relative shrink-0">
            <ColorPicker
              value={accent3}
              onValueChange={setAccent3}
              open={openPicker === "accent3"}
              onOpenChange={(isOpen) => setOpenPicker(isOpen ? "accent3" : null)}
            >
              <ColorPickerTrigger />
              <ColorPickerContent align="start">
                <ColorPickerArea />
                <div className="flex items-center gap-2">
                  <ColorPickerEyeDropper />
                  <div className="flex flex-1 flex-col gap-2">
                    <ColorPickerHue />
                    <ColorPickerAlpha />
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
        </div>

        {/* رنگ جانبی دوم */}
        <div
          className={`relative flex items-center justify-between gap-3 py-3 px-3 rounded-lg border border-border-color bg-card-bg-solid ${
            openPicker === "accent4" ? "z-30" : "z-0"
          }`}
        >
          <div>
            <span className="text-xs font-medium text-text-primary">رنگ جانبی دوم</span>
            <p className="text-xs text-text-secondary mt-0.5">اکشن‌های مکمل و هایلایت‌ها</p>
          </div>

          <div className="relative shrink-0">
            <ColorPicker
              value={accent4}
              onValueChange={setAccent4}
              open={openPicker === "accent4"}
              onOpenChange={(isOpen) => setOpenPicker(isOpen ? "accent4" : null)}
            >
              <ColorPickerTrigger />
              <ColorPickerContent align="start">
                <ColorPickerArea />
                <div className="flex items-center gap-2">
                  <ColorPickerEyeDropper />
                  <div className="flex flex-1 flex-col gap-2">
                    <ColorPickerHue />
                    <ColorPickerAlpha />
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
        </div>
      </div>

      {accent4CycleEnabled && (
        <div
          className={`relative flex items-center justify-between gap-3 py-3 px-3 rounded-lg border border-border-color bg-card-bg-solid ${
            openPicker === "accent4Secondary" ? "z-30" : "z-0"
          }`}
        >
          <div>
            <span className="text-xs font-medium text-text-primary">رنگ دوم رنگ چهارم</span>
            <p className="text-xs text-text-secondary mt-0.5">رنگ جایگزین در چرخه تغییر رنگ</p>
          </div>
          <div className="relative shrink-0">
            <ColorPicker
              value={accent4Secondary}
              onValueChange={setAccent4Secondary}
              open={openPicker === "accent4Secondary"}
              onOpenChange={(isOpen) => setOpenPicker(isOpen ? "accent4Secondary" : null)}
            >
              <ColorPickerTrigger />
              <ColorPickerContent align="start">
                <ColorPickerArea />
                <div className="flex items-center gap-2">
                  <ColorPickerEyeDropper />
                  <div className="flex flex-1 flex-col gap-2">
                    <ColorPickerHue />
                    <ColorPickerAlpha />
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
        </div>
      )}

      {/* ۳. رنگ‌های اصلی (تنظیم مقدار سیاهی و سفیدی) */}
      <div className="space-y-1 pt-2">
        <h4 className="text-xs font-semibold text-text-secondary mb-2">رنگ‌های اصلی زمینه</h4>

        {/* مقدار سیاهی حالت شب */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3 px-3 rounded-lg border border-border-color bg-card-bg-solid">
          <div>
            <span className="text-xs font-medium text-text-primary">سیاهی حالت شب</span>
            <p className="text-xs text-text-secondary mt-0.5">از OLED مشکی تا خاکستری ذغالی</p>
          </div>

          <div className="flex items-center gap-3 w-full sm:w-64">
            <div className="min-w-0 flex-1">
              <DashboardSlider
                defaultVariant="inline"
                min={0}
                max={100}
                step={1}
                value={darkBlackness}
                onValueChange={setDarkBlackness}
                label="سیاهی"
                format={(v) => `${v}%`}
                unit="%"
                aria-label="مقدار سیاهی حالت شب"
                formatValueText={(v) => `${v} درصد`}
              />
            </div>
            <span className="font-mono text-xs text-text-primary w-9 text-left tabular-nums shrink-0">
              {darkBlackness}٪
            </span>
          </div>
        </div>

        {/* مقدار سفیدی حالت روز */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3 px-3 rounded-lg border border-border-color bg-card-bg-solid">
          <div>
            <span className="text-xs font-medium text-text-primary">سفیدی حالت روز</span>
            <p className="text-xs text-text-secondary mt-0.5">از سفید خالص تا خاکستری روشن</p>
          </div>

          <div className="flex items-center gap-3 w-full sm:w-64">
            <div className="min-w-0 flex-1">
              <DashboardSlider
                defaultVariant="inline"
                min={0}
                max={100}
                step={1}
                value={lightWhiteness}
                onValueChange={setLightWhiteness}
                label="سفیدی"
                format={(v) => `${v}%`}
                unit="%"
                aria-label="مقدار سفیدی حالت روز"
                formatValueText={(v) => `${v} درصد`}
              />
            </div>
            <span className="font-mono text-xs text-text-primary w-9 text-left tabular-nums shrink-0">
              {lightWhiteness}٪
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
