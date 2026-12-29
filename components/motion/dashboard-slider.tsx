"use client";

import { memo, type ReactNode, useCallback, useMemo, useState } from "react";
import { ElasticSlider } from "@/components/dissolve/elastic-slider";
import { RulerPicker } from "@/components/dissolve/ruler-picker";
import { useIoTStore, usePreferencesStore } from "@/features/iot";
import type { SliderOptions } from "@/lib/hooks/use-slider";
import { resolveEffectiveSliderVariant, type SliderVariant } from "@/lib/sliderStyles";
import { cn } from "@/lib/utils";
import { RangeSlider } from "./range-slider";
import { BubbleSlider } from "./range-slider-bubble";
import { FluidSlider } from "./range-slider-fluid";
import { InlineSlider } from "./range-slider-inline";
import { WaveSlider } from "./range-slider-wave";

export interface RulerScaleAdapter {
  min: number;
  max: number;
  step: number;
  majorEvery?: number;
  gap?: number;
  unit?: string;
  toDisplay: (rawValue: number) => number;
  fromDisplay: (displayValue: number) => number;
}

export interface DashboardSliderProps extends SliderOptions {
  /** Context-optimized variant used when user preference is `"auto"`. */
  defaultVariant: SliderVariant;
  /** Optional explicit override (used for live previews inside Settings). */
  variantOverride?: SliderVariant;
  /** Compact inline label shown inside InlineSlider, FluidSlider, and ElasticSlider. */
  label?: string;
  /** Formats numeric values shown inside slider variants. */
  format?: (value: number) => string;
  /** Optional unit label shown by RulerPicker and ElasticSlider. */
  unit?: string;
  /** Controls tick dots in RangeSlider and InlineSlider (defaults to true). */
  showTicks?: boolean;
  /** Displays the formatted/rolling value in ElasticSlider and RulerPicker (defaults to true). */
  showValue?: boolean;
  /** Optional leading icon rendered with the correct inverted color by ElasticSlider. */
  icon?: ReactNode | ((props: { color: string; size: number }) => ReactNode);
  /** Sizing density for tiles, popovers, and forms. */
  size?: "default" | "compact" | "ultra";
  /** Optional scale adapter for RulerPicker when raw values span wide hardware ranges (e.g. 12-bit PWM). */
  rulerScale?: RulerScaleAdapter;
  /** Matches an adjacent 44px (size-11 / h-11) touch control while keeping compact inner padding. */
  matchControlHeight?: boolean;
  className?: string;
}

interface DashboardRulerSliderProps {
  min: number;
  max: number;
  step: number;
  value?: number;
  defaultValue?: number;
  onValueChange?: (value: number) => void;
  onValueCommit?: (value: number) => void;
  disabled?: boolean;
  ariaLabel?: string;
  format?: (value: number) => string;
  formatValueText?: (value: number) => string;
  unit?: string;
  showValue: boolean;
  size: "default" | "compact" | "ultra";
  rulerScale?: RulerScaleAdapter;
  haptics: boolean;
  reducedMotion: boolean;
  matchControlHeight?: boolean;
  className?: string;
}

/**
 * Bridges DashboardSlider's shared props (including optional uncontrolled state and
 * hardware-to-display `rulerScale` adapters) to the official Canvas-powered Dissolve RulerPicker.
 */
const DashboardRulerSlider = memo(function DashboardRulerSlider({
  min,
  max,
  step,
  value,
  defaultValue,
  onValueChange,
  onValueCommit,
  disabled,
  ariaLabel,
  format,
  formatValueText,
  unit,
  showValue,
  size,
  rulerScale,
  haptics,
  reducedMotion,
  matchControlHeight,
  className,
}: DashboardRulerSliderProps) {
  const [internalRaw, setInternalRaw] = useState(() => defaultValue ?? min);
  const rawValue = value !== undefined ? value : internalRaw;

  const isCompact = size === "compact";
  const isUltra = size === "ultra";

  const handleChanging = useCallback(
    (displayVal: number) => {
      const nextRaw = rulerScale ? rulerScale.fromDisplay(displayVal) : displayVal;

      if (value === undefined) setInternalRaw(nextRaw);
      onValueChange?.(nextRaw);
    },
    [rulerScale, value, onValueChange],
  );

  const handleCommit = useCallback(
    (displayVal: number) => {
      const nextRaw = rulerScale ? rulerScale.fromDisplay(displayVal) : displayVal;

      if (value === undefined) setInternalRaw(nextRaw);
      onValueChange?.(nextRaw);
      onValueCommit?.(nextRaw);
    },
    [rulerScale, value, onValueChange, onValueCommit],
  );

  const mappedFormatValueText = useMemo(() => {
    if (!formatValueText) return undefined;

    if (!rulerScale) return formatValueText;

    return (displayVal: number) => formatValueText(rulerScale.fromDisplay(displayVal));
  }, [formatValueText, rulerScale]);

  const effectiveUnit = rulerScale?.unit ?? unit;
  const effectiveMin = rulerScale ? rulerScale.min : min;
  const effectiveMax = rulerScale ? rulerScale.max : max;

  let effectiveStep = rulerScale ? rulerScale.step : step;

  if (!rulerScale && step > 0 && max > min && (max - min) / step > 300) {
    effectiveStep = Math.max(step, Math.ceil((max - min) / 100));
  }

  const tickCount =
    effectiveStep > 0 && effectiveMax > effectiveMin
      ? Math.round((effectiveMax - effectiveMin) / effectiveStep)
      : 10;

  const majorEvery = rulerScale?.majorEvery ?? (tickCount >= 60 ? 10 : tickCount >= 20 ? 5 : 2);
  const displayValue = rulerScale ? rulerScale.toDisplay(rawValue) : rawValue;

  return (
    <RulerPicker
      value={displayValue}
      onChanging={handleChanging}
      onChange={handleCommit}
      min={effectiveMin}
      max={effectiveMax}
      step={effectiveStep}
      majorEvery={majorEvery}
      {...(effectiveUnit !== undefined ? { unit: effectiveUnit } : {})}
      {...(!effectiveUnit && !rulerScale && format !== undefined ? { format } : {})}
      {...(mappedFormatValueText !== undefined ? { formatValueText: mappedFormatValueText } : {})}
      {...(ariaLabel !== undefined ? { ariaLabel } : {})}
      tickSpacing={rulerScale?.gap ?? (isUltra || isCompact ? 9 : 10)}
      height={matchControlHeight ? 44 : isUltra ? 42 : isCompact ? 56 : 66}
      showValue={showValue && !isCompact && !isUltra && !matchControlHeight}
      fontSize={30}
      haptics={haptics}
      {...(disabled !== undefined ? { disabled } : {})}
      reducedMotion={reducedMotion}
      className={cn("w-full min-w-0", className)}
    />
  );
});

const formatPercent = (v: number) => `${v}%`;

/**
 * Unified adaptive slider facade over five beUI motion sliders plus Dissolve ElasticSlider and RulerPicker.
 * Honors the user's global `sliderStyle` preference (`"auto"` falls back to each
 * control's context-optimized `defaultVariant`) while keeping DOM counts bounded
 * and heights well-proportioned across full forms, popovers, and compact IoT tiles.
 */
export const DashboardSlider = memo(function DashboardSlider({
  defaultVariant,
  variantOverride,
  label,
  format,
  unit,
  showTicks = true,
  showValue = true,
  icon,
  size = "default",
  rulerScale,
  matchControlHeight = false,
  className,
  min = 0,
  max = 100,
  step = 1,
  value,
  defaultValue,
  onValueChange,
  onValueCommit,
  disabled,
  "aria-label": ariaLabel,
  formatValueText,
}: DashboardSliderProps) {
  const preference = usePreferencesStore((s) => s.sliderStyle);
  const hapticsEnabled = usePreferencesStore((s) => s.hapticsEnabled);
  const animationsEnabled = useIoTStore((s) => s.animationsEnabled);
  const variant = variantOverride ?? resolveEffectiveSliderVariant(preference, defaultVariant);

  const defaultUnitFormat = useMemo(() => {
    if (format) return format;

    if (!unit) return String;

    return (v: number) => `${v} ${unit}`;
  }, [format, unit]);

  const fluidFormat = useMemo(() => {
    if (format) return format;

    if (!unit) return formatPercent;

    return (v: number) => `${v} ${unit}`;
  }, [format, unit]);

  const sharedOptions: SliderOptions = useMemo(
    () => ({
      min,
      max,
      step,
      ...(value !== undefined ? { value } : {}),
      ...(defaultValue !== undefined ? { defaultValue } : {}),
      ...(onValueChange !== undefined ? { onValueChange } : {}),
      ...(onValueCommit !== undefined ? { onValueCommit } : {}),
      ...(disabled !== undefined ? { disabled } : {}),
      ...(ariaLabel ?? label ? { "aria-label": ariaLabel ?? label } : {}),
      ...(formatValueText !== undefined ? { formatValueText } : {}),
    }),
    [
      min,
      max,
      step,
      value,
      defaultValue,
      onValueChange,
      onValueCommit,
      disabled,
      ariaLabel,
      label,
      formatValueText,
    ],
  );

  const isCompact = size === "compact";
  const isUltra = size === "ultra";

  switch (variant) {
    case "inline": {
      const heightClass = matchControlHeight
        ? "h-11"
        : isUltra
          ? "h-7"
          : isCompact
            ? "h-8"
            : "h-10";

      return (
        <InlineSlider
          {...sharedOptions}
          label={label ?? ""}
          format={defaultUnitFormat}
          showTicks={showTicks && !isUltra}
          stopCount={11}
          snapToStops={false}
          className={cn(heightClass, className)}
        />
      );
    }

    case "fluid": {
      const heightClass = matchControlHeight
        ? "h-11"
        : isUltra
          ? "h-7"
          : isCompact
            ? "h-8.5"
            : "h-11";

      return (
        <FluidSlider
          {...sharedOptions}
          {...(!isUltra && label !== undefined ? { label } : {})}
          format={fluidFormat}
          compact={isCompact || isUltra}
          className={cn(heightClass, className)}
        />
      );
    }

    case "wave": {
      const heightClass = matchControlHeight
        ? "h-11"
        : isUltra
          ? "h-7"
          : isCompact
            ? "h-9"
            : "h-16";
      const barClass = matchControlHeight ? "h-8" : isUltra ? "h-5" : isCompact ? "h-6.5" : "h-12";
      const bars = isUltra ? 16 : isCompact ? 22 : 30;

      return (
        <WaveSlider
          {...sharedOptions}
          bars={bars}
          barClassName={barClass}
          className={cn(heightClass, className)}
        />
      );
    }

    case "bubble": {
      const heightClass = matchControlHeight
        ? "h-11 items-center px-3 pb-0"
        : isUltra
          ? "h-7 items-center px-2.5 pb-0"
          : isCompact
            ? "h-9 items-center px-3 pb-0"
            : "h-20 px-5 pb-5";

      return (
        <BubbleSlider
          {...sharedOptions}
          format={defaultUnitFormat}
          className={cn(heightClass, className)}
        />
      );
    }

    case "elastic": {
      return (
        <ElasticSlider
          {...(label !== undefined ? { label } : {})}
          ariaLabel={ariaLabel ?? label ?? "مقدار"}
          {...(value !== undefined ? { value } : {})}
          {...(defaultValue !== undefined ? { defaultValue } : {})}
          {...(onValueChange !== undefined ? { onValueChange } : {})}
          {...(onValueCommit !== undefined ? { onValueCommit } : {})}
          min={min}
          max={max}
          step={step}
          size={matchControlHeight ? "md" : isCompact || isUltra ? "sm" : "md"}
          formatValue={defaultUnitFormat}
          {...(formatValueText !== undefined ? { formatValueText } : {})}
          {...(icon !== undefined ? { icon } : {})}
          showValue={showValue}
          haptics={hapticsEnabled}
          reducedMotion={!animationsEnabled}
          {...(disabled !== undefined ? { disabled } : {})}
          className={cn("w-full min-w-0", className)}
        />
      );
    }

    case "ruler": {
      return (
        <DashboardRulerSlider
          min={min}
          max={max}
          step={step}
          {...(value !== undefined ? { value } : {})}
          {...(defaultValue !== undefined ? { defaultValue } : {})}
          {...(onValueChange !== undefined ? { onValueChange } : {})}
          {...(onValueCommit !== undefined ? { onValueCommit } : {})}
          {...(disabled !== undefined ? { disabled } : {})}
          {...(ariaLabel ?? label ? { ariaLabel: ariaLabel ?? label } : {})}
          {...(format !== undefined ? { format } : {})}
          {...(formatValueText !== undefined ? { formatValueText } : {})}
          {...(unit !== undefined ? { unit } : {})}
          showValue={showValue}
          size={size}
          {...(rulerScale !== undefined ? { rulerScale } : {})}
          haptics={hapticsEnabled}
          reducedMotion={!animationsEnabled}
          matchControlHeight={matchControlHeight}
          {...(className !== undefined ? { className } : {})}
        />
      );
    }

    default: {
      const heightClass = matchControlHeight
        ? "h-11"
        : isUltra
          ? "h-7"
          : isCompact
            ? "h-8"
            : "h-10";

      return (
        <RangeSlider
          {...sharedOptions}
          showTicks={showTicks}
          className={cn(heightClass, className)}
        />
      );
    }
  }
});
