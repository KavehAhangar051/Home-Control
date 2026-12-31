"use client";

import { useState } from "react";
import { ThemeToggle } from "@/components/layout/theme-toggle";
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
import {
  DASHBOARD_THEME_PRESETS,
  type DashboardThemeOverrides,
  type DashboardThemePresetId,
  DEFAULT_THEME_PRESET_ID,
} from "@/components/motion/theme-presets";
import { useThemeToggle } from "@/components/motion/theme-toggle";
import { THEME_VARIANTS, type ThemeVariant } from "@/components/motion/theme-toggle-config";
import { Check } from "@/components/ui/hugeicons-groups/controls";
import { RefreshCw } from "@/components/ui/hugeicons-groups/shell";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useIoTStore, usePreferencesStore } from "@/features/iot";
import { lookupDarkPalette, lookupLightPalette } from "@/lib/gpuLut";
import { triggerHaptic } from "@/lib/haptics";
import FontSection from "../font-section/FontSection";
import Accent4CycleToggle from "./Accent4CycleToggle";
import AnimationsToggle from "./AnimationsToggle";
import DashboardThemeSection from "./DashboardThemeSection";
import DashboardIconStyleSection from "./DashboardIconStyleSection";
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

type BackgroundColorKey = Extract<
  keyof DashboardThemeOverrides,
  "darkBackground" | "lightBackground"
>;

type OpenPicker = BackgroundColorKey | "accent3" | "accent4" | "accent4Secondary" | null;

interface BackgroundColorControlProps {
  id: BackgroundColorKey;
  label: string;
  description: string;
  value: string;
  openPicker: OpenPicker;
  onOpenChange: (id: OpenPicker) => void;
  onValueChange: (value: string) => void;
}

function BackgroundColorControl({
  id,
  label,
  description,
  value,
  openPicker,
  onOpenChange,
  onValueChange,
}: BackgroundColorControlProps) {
  const isOpen = openPicker === id;

  const rowClassName =
    "relative flex min-w-0 flex-wrap items-center justify-between gap-2.5 sm:gap-3 rounded-xl border border-border-color bg-card-bg-solid px-3 py-3 " +
    (isOpen ? "z-30" : "z-0");

  return (
    <div className={rowClassName}>
      <div className="min-w-0 flex-1">
        <span className="text-xs font-semibold text-text-primary">{label}</span>
        <p className="mt-1 text-xs leading-5 text-text-secondary">{description}</p>
      </div>
      <div className="relative shrink-0">
        <ColorPicker
          alpha={true}
          value={value}
          onValueChange={onValueChange}
          open={isOpen}
          onOpenChange={(nextOpen) => onOpenChange(nextOpen ? id : null)}
        >
          <ColorPickerTrigger aria-label={"انتخاب " + label} />
          <ColorPickerContent align="start" className="max-w-[calc(100vw-2rem)]">
            <ColorPickerArea />
            <div className="flex items-center gap-2">
              <ColorPickerEyeDropper />
              <div className="flex flex-1 flex-col gap-2">
                <ColorPickerHue />
                <ColorPickerAlpha />
              </div>
            </div>
            <ColorPickerHexInput aria-label={"کد رنگ " + label} />
            <ColorPickerPresets>
              {QUICK_SWATCHES.map((color) => (
                <ColorPickerPreset key={color} value={color} />
              ))}
            </ColorPickerPresets>
          </ColorPickerContent>
        </ColorPicker>
      </div>
    </div>
  );
}

interface ThemePresetCardProps {
  id: DashboardThemePresetId;
  title: string;
  description: string;
  swatches: readonly string[];
  selected: boolean;
  modified?: boolean;
  onClick: () => void;
}

function ThemePresetCard({
  id,
  title,
  description,
  swatches,
  selected,
  modified = false,
  onClick,
}: ThemePresetCardProps) {
  const roles = ["background", "surface", "primary", "secondary"] as const;

  const cardClassName = selected
    ? "min-w-0 overflow-hidden rounded-xl border border-accent3 bg-accent3-transparent"
    : "min-w-0 overflow-hidden rounded-xl border border-border-color bg-card-bg-solid";

  return (
    <div className={cardClassName} data-theme-preset={id}>
      <button
        type="button"
        aria-pressed={selected}
        aria-label={"تم " + title + (selected ? "؛ انتخاب‌شده" : "")}
        onClick={onClick}
        className="group flex min-h-[104px] w-full min-w-0 flex-col items-stretch gap-3 p-(--surface-padding) text-start transition-colors hover:bg-card-hover-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent3"
      >
        <span
          className="flex h-7 w-full overflow-hidden rounded-lg border border-border-color/70"
          aria-hidden="true"
        >
          {roles.map((role, index) => {
            const color = swatches[index];

            if (!color) return null;

            return (
              <span
                key={id + "-" + role}
                className="min-w-0 flex-1"
                style={{ backgroundColor: color }}
              />
            );
          })}
        </span>
        <span className="flex min-w-0 items-start justify-between gap-2">
          <span className="flex min-w-0 flex-col gap-1">
            <span className="text-xs font-semibold text-text-primary">{title}</span>
            <span className="text-xs leading-5 text-text-secondary">{description}</span>
            {selected && modified && (
              <span className="text-micro font-medium text-accent3">با تغییراتت</span>
            )}
          </span>
          {selected && (
            <span className="flex size-5 shrink-0 items-center justify-center rounded-md bg-accent3 text-accent3-foreground">
              <Check className="size-3.5" aria-hidden="true" />
            </span>
          )}
        </span>
      </button>
    </div>
  );
}

export default function ColorsSection() {
  const { isDark, mounted: isThemeMounted } = useThemeToggle();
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
  const resetDashboardIconStyle = usePreferencesStore((state) => state.resetDashboardIconStyle);
  const resetDashboardIconVariant = usePreferencesStore((state) => state.resetDashboardIconVariant);
  const resetDashboardTheme = usePreferencesStore((state) => state.resetDashboardTheme);
  const themeTransitionVariant = usePreferencesStore((state) => state.themeTransitionVariant);
  const setThemeTransitionVariant = usePreferencesStore((state) => state.setThemeTransitionVariant);

  const resetThemeTransitionVariant = usePreferencesStore(
    (state) => state.resetThemeTransitionVariant,
  );

  const themePreset = usePreferencesStore((state) => state.themePreset);
  const themeOverrides = usePreferencesStore((state) => state.themeOverrides);
  const setThemePreset = usePreferencesStore((state) => state.setThemePreset);
  const setThemeOverride = usePreferencesStore((state) => state.setThemeOverride);

  const [openPicker, setOpenPicker] = useState<OpenPicker>(null);

  const selectedPreset = DASHBOARD_THEME_PRESETS.find((preset) => preset.id === themePreset);
  const hasOverrides = Object.values(themeOverrides).some(Boolean);
  const darkPalette = lookupDarkPalette(darkBlackness);
  const lightPalette = lookupLightPalette(lightWhiteness);

  const primaryAccent = themeOverrides.primaryAccent ?? selectedPreset?.accent3 ?? accent3;
  const secondaryAccent = themeOverrides.secondaryAccent ?? selectedPreset?.accent4 ?? accent4;

  const darkBackground = themeOverrides.darkBackground ?? selectedPreset?.dark.bg ?? darkPalette.bg;

  const lightBackground =
    themeOverrides.lightBackground ?? selectedPreset?.light.bg ?? lightPalette.bg;

  const customSwatches = [darkBackground, darkPalette.cardSolid, primaryAccent, secondaryAccent];

  const selectPreset = (preset: DashboardThemePresetId) => {
    setThemePreset(preset);
    setOpenPicker(null);
    triggerHaptic("toggleOn");
  };

  const handleAccent3Change = (value: string) => {
    setAccent3(value);

    if (themePreset !== "custom") setThemeOverride("primaryAccent", value);
  };

  const handleAccent4Change = (value: string) => {
    setAccent4(value);

    if (themePreset !== "custom") setThemeOverride("secondaryAccent", value);
  };

  const handleDarkBlacknessChange = (value: number) => {
    setDarkBlackness(value);
  };

  const handleLightWhitenessChange = (value: number) => {
    setLightWhiteness(value);
  };

  const handleResetAppearance = () => {
    resetColors();
    usePreferencesStore.getState().resetAccent4Cycle();
    resetFont();
    resetSliderStyle();
    resetDashboardIconStyle();
    resetDashboardIconVariant();
    resetThemeTransitionVariant();
    setThemePreset(DEFAULT_THEME_PRESET_ID);
    resetDashboardTheme();
    setOpenPicker(null);
  };

  return (
    <div className="space-y-fluid-lg text-start" dir="rtl">
      <section className="space-y-fluid-xs">
        <div className="flex flex-wrap items-start justify-between gap-2.5 sm:gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <h2 className="heading-panel">ظاهر داشبورد</h2>
            <p className="text-xs leading-5 text-text-secondary">
              تم‌های آماده به تنظیمات شخصی‌سازی قبلی اضافه شده‌اند و جایگزین آن‌ها نیستند.
            </p>
          </div>
          <button
            type="button"
            onClick={handleResetAppearance}
            className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-text-muted transition-colors hover:bg-card-hover-bg hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            <span>بازنشانی کامل ظاهر</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2.5 min-[360px]:grid-cols-2 sm:grid-cols-3">
          {DASHBOARD_THEME_PRESETS.map((preset) => (
            <ThemePresetCard
              key={preset.id}
              id={preset.id}
              title={preset.title}
              description={preset.description}
              swatches={[preset.dark.bg, preset.dark.cardSolid, preset.accent3, preset.accent4]}
              selected={themePreset === preset.id}
              modified={themePreset === preset.id && hasOverrides}
              onClick={() => selectPreset(preset.id)}
            />
          ))}
          <ThemePresetCard
            id="custom"
            title="سفارشی"
            description="رنگ‌بندی قبلی‌ات"
            swatches={customSwatches}
            selected={themePreset === "custom"}
            modified={themePreset === "custom" && hasOverrides}
            onClick={() => selectPreset("custom")}
          />
        </div>
      </section>

      <DashboardThemeSection />
      <DashboardIconStyleSection />

      <section className="space-y-fluid-xs">
        <FontSection />
      </section>

      <section className="space-y-fluid-xs">
        <div className="space-y-1">
          <h3 className="heading-group">حالت شب و روز و رنگ پس‌زمینه</h3>
          <p className="text-xs leading-5 text-text-muted">
            بین حالت تاریک و روشن جابه‌جا شو یا رنگ پس‌زمینهٔ هر حالت را به‌صورت مستقل تنظیم کن.
          </p>
        </div>
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2.5 rounded-xl border border-border-color bg-card-bg-solid px-3 py-3 sm:gap-3">
          <div className="min-w-0 flex-1">
            <span className="text-xs font-semibold text-text-primary">حالت نمایش (شب / روز)</span>
            <p className="mt-1 text-xs leading-5 text-text-secondary">
              {isThemeMounted
                ? isDark
                  ? "حالت شب (تاریک) فعال است"
                  : "حالت روز (روشن) فعال است"
                : "تغییر سریع بین حالت تاریک و روشن"}
            </p>
          </div>
          <div className="shrink-0">
            <ThemeToggle touchTarget />
          </div>
        </div>
        <BackgroundColorControl
          id="darkBackground"
          label="پس‌زمینه حالت تاریک"
          description="رنگ زمینه در حالت شب"
          value={darkBackground}
          openPicker={openPicker}
          onOpenChange={setOpenPicker}
          onValueChange={(value) => setThemeOverride("darkBackground", value)}
        />
        <BackgroundColorControl
          id="lightBackground"
          label="پس‌زمینه حالت روشن"
          description="رنگ زمینه در حالت روز"
          value={lightBackground}
          openPicker={openPicker}
          onOpenChange={setOpenPicker}
          onValueChange={(value) => setThemeOverride("lightBackground", value)}
        />
      </section>

      <div className="space-y-fluid-xs">
        <h3 className="heading-group">افکت تغییر تم</h3>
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
              className="group relative flex h-auto min-h-[76px] w-full min-w-0 flex-col items-start gap-2.5 whitespace-normal rounded-xl border border-border-color bg-card-bg-solid p-3 text-start text-xs transition-[border-color,background-color] duration-150 aria-pressed:border-accent3 aria-pressed:bg-card-hover-bg aria-pressed:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 min-[360px]:flex-row min-[360px]:items-center min-[360px]:gap-3 sm:min-h-[148px] sm:flex-col sm:justify-center sm:gap-2 sm:text-center"
            >
              <ThemeTransitionPreview variant={option.value} />

              <span className="flex w-full min-w-0 flex-1 flex-col gap-1 pe-7 min-[360px]:w-auto min-[360px]:pe-0 sm:w-full sm:flex-none sm:items-center">
                <span className="flex flex-wrap items-center gap-1.5 sm:justify-center">
                  <span className="break-words font-semibold text-text-primary">
                    {option.title}
                  </span>
                  {option.isDefault && (
                    <span className="rounded-md bg-accent3-transparent px-1.5 py-0.5 text-xs font-medium text-accent3">
                      پیش‌فرض
                    </span>
                  )}
                </span>
                <span className="break-words text-xs leading-5 text-text-secondary">
                  {option.description}
                </span>
              </span>

              <span
                className="absolute end-3 top-3 flex size-5 shrink-0 items-center justify-center rounded-md border border-border-color text-transparent transition-colors duration-150 group-aria-pressed:border-accent3 group-aria-pressed:bg-accent3 group-aria-pressed:text-accent3-foreground min-[360px]:static sm:absolute sm:end-auto sm:start-2 sm:top-2"
                aria-hidden="true"
              >
                <Check className="size-3.5" />
              </span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>

      {/* انیمیشن‌های رابط کاربری */}
      <section className="space-y-fluid-xs">
        <h3 className="heading-group">انیمیشن‌های رابط کاربری</h3>
        <AnimationsToggle />
      </section>

      {/* 1. سبک اسلایدرهای داشبورد */}
      <div>
        <SliderStyleSection />
      </div>

      {/* 2. رنگ‌های جانبی */}
      <div className="space-y-fluid-xs">
        <h3 className="heading-group">رنگ‌های جانبی</h3>

        {/* رنگ جانبی اول */}
        <div
          className={`relative flex min-w-0 flex-wrap items-center justify-between gap-2.5 sm:gap-3 rounded-lg border border-border-color bg-card-bg-solid px-3 py-3 ${
            openPicker === "accent3" ? "z-30" : "z-0"
          }`}
        >
          <div className="min-w-0 flex-1">
            <span className="text-xs font-medium text-text-primary">رنگ جانبی اول</span>
            <p className="text-xs text-text-secondary mt-0.5">المان‌ها، کادرهای فعال و نشانگرها</p>
          </div>

          <div className="relative shrink-0">
            <ColorPicker
              alpha={true}
              value={primaryAccent}
              onValueChange={handleAccent3Change}
              open={openPicker === "accent3"}
              onOpenChange={(isOpen) => setOpenPicker(isOpen ? "accent3" : null)}
            >
              <ColorPickerTrigger />
              <ColorPickerContent align="start" className="max-w-[calc(100vw-2rem)]">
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
          className={`relative flex min-w-0 flex-wrap items-center justify-between gap-2.5 sm:gap-3 rounded-lg border border-border-color bg-card-bg-solid px-3 py-3 ${
            openPicker === "accent4" ? "z-30" : "z-0"
          }`}
        >
          <div className="min-w-0 flex-1">
            <span className="text-xs font-medium text-text-primary">رنگ جانبی دوم</span>
            <p className="text-xs text-text-secondary mt-0.5">اکشن‌های مکمل و هایلایت‌ها</p>
          </div>

          <div className="relative shrink-0">
            <ColorPicker
              alpha={true}
              value={secondaryAccent}
              onValueChange={handleAccent4Change}
              open={openPicker === "accent4"}
              onOpenChange={(isOpen) => setOpenPicker(isOpen ? "accent4" : null)}
            >
              <ColorPickerTrigger />
              <ColorPickerContent align="start" className="max-w-[calc(100vw-2rem)]">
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

        <Accent4CycleToggle />
        {accent4CycleEnabled && (
          <div
            className={`relative flex min-w-0 flex-wrap items-center justify-between gap-2.5 sm:gap-3 rounded-lg border border-border-color bg-card-bg-solid px-3 py-3 ${
              openPicker === "accent4Secondary" ? "z-30" : "z-0"
            }`}
          >
            <div className="min-w-0 flex-1">
              <span className="text-xs font-medium text-text-primary">رنگ جایگزین در چرخه</span>
            </div>
            <div className="relative shrink-0">
              <ColorPicker
                alpha={true}
                value={accent4Secondary}
                onValueChange={setAccent4Secondary}
                open={openPicker === "accent4Secondary"}
                onOpenChange={(isOpen) => setOpenPicker(isOpen ? "accent4Secondary" : null)}
              >
                <ColorPickerTrigger aria-label="انتخاب رنگ جایگزین در چرخه" />
                <ColorPickerContent align="start" className="max-w-[calc(100vw-2rem)]">
                  <ColorPickerArea />
                  <div className="flex items-center gap-2">
                    <ColorPickerEyeDropper />
                    <div className="flex flex-1 flex-col gap-2">
                      <ColorPickerHue />
                      <ColorPickerAlpha />
                    </div>
                  </div>
                  <ColorPickerHexInput aria-label="کد رنگ جایگزین در چرخه" />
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
      </div>

      {/* 3. رنگ‌های اصلی (تنظیم مقدار سیاهی و سفیدی) */}
      <div className="space-y-fluid-xs">
        <h3 className="heading-group">رنگ‌های اصلی زمینه</h3>

        {/* مقدار سیاهی حالت شب */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3 px-3 rounded-lg border border-border-color bg-card-bg-solid">
          <div>
            <span className="text-xs font-medium text-text-primary">سیاهی حالت شب</span>
            <p className="text-xs text-text-secondary mt-0.5">
              با افزایش مقدار، تیرگی همان رنگ بیشتر می‌شود و ته‌رنگش حفظ می‌شود.
            </p>
          </div>

          <div className="flex items-center gap-3 w-full sm:w-64">
            <div className="min-w-0 flex-1">
              <DashboardSlider
                defaultVariant="inline"
                min={0}
                max={100}
                step={1}
                value={darkBlackness}
                onValueChange={handleDarkBlacknessChange}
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
            <p className="text-xs text-text-secondary mt-0.5">
              با افزایش مقدار، روشنایی همان رنگ بیشتر می‌شود و ته‌رنگش حفظ می‌شود.
            </p>
          </div>

          <div className="flex items-center gap-3 w-full sm:w-64">
            <div className="min-w-0 flex-1">
              <DashboardSlider
                defaultVariant="inline"
                min={0}
                max={100}
                step={1}
                value={lightWhiteness}
                onValueChange={handleLightWhitenessChange}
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
