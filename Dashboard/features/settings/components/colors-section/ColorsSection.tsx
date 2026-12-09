"use client";

import { useState } from "react";
import { AutoHeight } from "@/components/animate-ui/primitives/effects";
import {
  ColorPicker,
  ColorPickerArea,
  ColorPickerContent,
  ColorPickerHexInput,
  ColorPickerHue,
  ColorPickerPreset,
  ColorPickerPresets,
  ColorPickerTrigger,
} from "@/components/motion/color-picker";
import {
  DASHBOARD_THEME_PRESETS,
  DEFAULT_THEME_PRESET_ID,
  type DashboardThemeOverrides,
  type DashboardThemePresetId,
} from "@/components/motion/theme-presets";
import { Card } from "@/components/ui/card";
import { Check } from "@/components/ui/hugeicons-groups/controls";
import { RefreshCw } from "@/components/ui/hugeicons-groups/shell";
import { useIoTStore, usePreferencesStore } from "@/features/iot";
import { lookupDarkPalette, lookupLightPalette } from "@/lib/gpuLut";
import { triggerHaptic } from "@/lib/haptics";

const COLOR_SWATCHES = [
  "#171717",
  "#3B82F6",
  "#256D8F",
  "#24968A",
  "#4D8D55",
  "#8B5CF6",
  "#D96D85",
  "#F0A35E",
] as const;

const SWATCH_ROLES = ["bg", "surface", "primary", "secondary"] as const;

type ThemeColorKey = keyof DashboardThemeOverrides;

type OpenPicker = ThemeColorKey | null;

interface ThemeColorControlProps {
  id: ThemeColorKey;
  label: string;
  description: string;
  value: string;
  openPicker: OpenPicker;
  onOpenChange: (id: OpenPicker) => void;
  onValueChange: (value: string) => void;
}

function ThemeColorControl({
  id,
  label,
  description,
  value,
  openPicker,
  onOpenChange,
  onValueChange,
}: ThemeColorControlProps) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-border-color bg-card-bg-solid px-3 py-3">
      <div className="min-w-0">
        <span className="text-xs font-semibold text-text-primary">{label}</span>
        <p className="mt-1 text-xs leading-5 text-text-secondary">{description}</p>
      </div>
      <div className="relative shrink-0">
        <ColorPicker
          alpha={false}
          value={value}
          onValueChange={onValueChange}
          open={openPicker === id}
          onOpenChange={(isOpen) => onOpenChange(isOpen ? id : null)}
        >
          <ColorPickerTrigger aria-label={"انتخاب " + label} className="min-h-11" />
          <ColorPickerContent align="end" className="[&_input]:min-h-11">
            <ColorPickerArea />
            <ColorPickerHue className="min-h-11" />
            <ColorPickerHexInput aria-label={"کد رنگ " + label} />
            <ColorPickerPresets>
              {COLOR_SWATCHES.map((color) => (
                <ColorPickerPreset key={color} value={color} label={color} />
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
  return (
    <Card
      size="sm"
      className={
        "min-w-0 !p-0 !bg-card-bg-solid !ring-0 " +
        (selected
          ? "border border-accent3 !bg-accent3-transparent"
          : "border border-border-color hover:border-text-muted")
      }
      data-theme-preset={id}
    >
      <button
        type="button"
        aria-pressed={selected}
        aria-label={"تم " + title + (selected ? "؛ انتخاب‌شده" : "")}
        onClick={onClick}
        className="group relative flex min-h-[104px] w-full min-w-0 flex-col items-stretch gap-3 rounded-xl p-3 text-right focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-accent3"
      >
        <span
          className="flex h-7 w-full overflow-hidden rounded-lg border border-border-color/70"
          aria-hidden="true"
        >
          {SWATCH_ROLES.map((role, index) => {
            const color = swatches[index];

            if (!color) return null;

            return (
              <span
                key={`${id}-${role}`}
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
              <span className="text-[11px] font-medium text-accent3">با تغییرات شما</span>
            )}
          </span>
          {selected && (
            <span className="flex size-5 shrink-0 items-center justify-center rounded-md bg-accent3 text-accent3-foreground">
              <Check className="size-3.5" aria-hidden="true" />
            </span>
          )}
        </span>
      </button>
    </Card>
  );
}

export default function ColorsSection() {
  const accent3 = useIoTStore((state) => state.accent3);
  const accent4 = useIoTStore((state) => state.accent4);
  const darkBlackness = useIoTStore((state) => state.darkBlackness);
  const lightWhiteness = useIoTStore((state) => state.lightWhiteness);

  const themePreset = usePreferencesStore((state) => state.themePreset);
  const themeOverrides = usePreferencesStore((state) => state.themeOverrides);
  const setThemePreset = usePreferencesStore((state) => state.setThemePreset);
  const setThemeOverride = usePreferencesStore((state) => state.setThemeOverride);

  const [advancedOpen, setAdvancedOpen] = useState(false);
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

  const customSwatches = [darkPalette.bg, darkPalette.cardSolid, accent3, accent4];

  const selectPreset = (preset: DashboardThemePresetId) => {
    setThemePreset(preset);
    setOpenPicker(null);
    triggerHaptic("toggleOn");
  };

  return (
    <div className="space-y-5 text-right" dir="rtl">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h3 className="text-sm font-semibold text-text-primary">ظاهر داشبورد</h3>
          <p className="text-xs leading-5 text-text-secondary">
            یک تم انتخاب کن تا رنگ‌های داشبورد هماهنگ شوند.
          </p>
        </div>
        {themePreset !== DEFAULT_THEME_PRESET_ID || hasOverrides ? (
          <button
            type="button"
            onClick={() => selectPreset(DEFAULT_THEME_PRESET_ID)}
            className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-text-muted transition-colors hover:bg-card-hover-bg hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            <span>بازگشت به پیش‌فرض</span>
          </button>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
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
          description="رنگ‌بندی قبلی شما"
          swatches={customSwatches}
          selected={themePreset === "custom"}
          modified={themePreset === "custom" && hasOverrides}
          onClick={() => selectPreset("custom")}
        />
      </div>

      <div className="border-t border-border-color pt-4">
        <button
          type="button"
          aria-expanded={advancedOpen}
          aria-controls="dashboard-theme-advanced"
          onClick={() => setAdvancedOpen((open) => !open)}
          className="flex min-h-11 w-full cursor-pointer items-center justify-between rounded-xl border border-border-color bg-card-bg-solid px-3 py-2.5 text-right text-xs font-semibold text-text-primary transition-colors hover:bg-card-hover-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
        >
          <span>تنظیمات پیشرفته رنگ</span>
        </button>
        <div id="dashboard-theme-advanced">
          <AutoHeight deps={[advancedOpen]} className="overflow-hidden">
            {advancedOpen && (
              <div className="space-y-3 pt-3">
                <div className="space-y-1">
                  <h4 className="text-xs font-semibold text-text-secondary">رنگ‌های تأکیدی</h4>
                  <p className="text-xs leading-5 text-text-muted">
                    رنگ کارت‌ها و سطوح خودکار هماهنگ می‌شود.
                  </p>
                </div>
                <ThemeColorControl
                  id="primaryAccent"
                  label="رنگ تأکیدی اصلی"
                  description="رنگ بخش‌های اصلی"
                  value={primaryAccent}
                  openPicker={openPicker}
                  onOpenChange={setOpenPicker}
                  onValueChange={(value) => setThemeOverride("primaryAccent", value)}
                />
                <ThemeColorControl
                  id="secondaryAccent"
                  label="رنگ تأکیدی دوم"
                  description="رنگ تأکیدی مکمل"
                  value={secondaryAccent}
                  openPicker={openPicker}
                  onOpenChange={setOpenPicker}
                  onValueChange={(value) => setThemeOverride("secondaryAccent", value)}
                />

                <div className="space-y-1 pt-2">
                  <h4 className="text-xs font-semibold text-text-secondary">پس‌زمینه‌ها</h4>
                  <p className="text-xs leading-5 text-text-muted">
                    برای حالت تاریک و روشن، پس‌زمینه جداگانه تنظیم می‌شود.
                  </p>
                </div>
                <ThemeColorControl
                  id="darkBackground"
                  label="پس‌زمینه حالت تاریک"
                  description="برای نمایش شب"
                  value={darkBackground}
                  openPicker={openPicker}
                  onOpenChange={setOpenPicker}
                  onValueChange={(value) => setThemeOverride("darkBackground", value)}
                />
                <ThemeColorControl
                  id="lightBackground"
                  label="پس‌زمینه حالت روشن"
                  description="برای نمایش روز"
                  value={lightBackground}
                  openPicker={openPicker}
                  onOpenChange={setOpenPicker}
                  onValueChange={(value) => setThemeOverride("lightBackground", value)}
                />
              </div>
            )}
          </AutoHeight>
        </div>
      </div>
    </div>
  );
}
