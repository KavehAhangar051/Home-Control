"use client";

import { ChevronDown, Power } from "@/components/ui/dashboard-direct-icons";
import React, { useCallback, useMemo, useRef, useState } from "react";
import { AutoHeight } from "@/components/animate-ui/primitives/effects";
import { DashboardSlider } from "@/components/motion/dashboard-slider";
import { useOptionalDashboardActions } from "@/features/dashboard";
import type { RgbControllerCompositeDevice, Segment } from "@/features/iot/hooks/store/types";
import { useLivePinSnapshot, useTrackedPins } from "@/features/iot/hooks/useLivePinSnapshot";
import {
  analogDutyToPercent,
  clampPwmResolution,
  getAnalogMaxDuty,
} from "@/features/iot/utils/analogOutput";
import {
  DEFAULT_RGB_HEX,
  hexToRgbDuties,
  normalizeHexColor,
  RGB_PRESET_COLORS,
  rgbDutiesToColor,
} from "@/features/iot/utils/compositeDevices";

const RGB_SLIDER_THROTTLE_MS = 90;

const STOP_POINTER_DOWN = (event: React.PointerEvent<HTMLDivElement>) => {
  event.stopPropagation();
};

interface RgbControllerCardBodyProps {
  device: RgbControllerCompositeDevice;
  segmentsById: ReadonlyMap<string, Segment>;
}

function RgbControllerCardBody({ device, segmentsById }: RgbControllerCardBodyProps) {
  const dashboard = useOptionalDashboardActions();
  const redSeg = segmentsById.get(device.rgbController.redSegmentId);
  const greenSeg = segmentsById.get(device.rgbController.greenSegmentId);
  const blueSeg = segmentsById.get(device.rgbController.blueSegmentId);
  const whiteSeg = device.rgbController.whiteSegmentId
    ? segmentsById.get(device.rgbController.whiteSegmentId)
    : undefined;
  const trackedPins = useTrackedPins([redSeg?.pin, greenSeg?.pin, blueSeg?.pin, whiteSeg?.pin]);
  const { pinsAnalogValue, pinsPwmResolution } = useLivePinSnapshot(trackedPins, {
    state: false,
  });

  const [showChannels, setShowChannels] = useState(false);
  const [draftBrightness, setDraftBrightness] = useState<number | null>(null);
  const lastThrottleAtRef = useRef(0);

  const redRes = clampPwmResolution(
    (redSeg?.pin ? pinsPwmResolution[redSeg.pin] : undefined) ?? redSeg?.pwmResolution,
  );

  const greenRes = clampPwmResolution(
    (greenSeg?.pin ? pinsPwmResolution[greenSeg.pin] : undefined) ?? greenSeg?.pwmResolution,
  );

  const blueRes = clampPwmResolution(
    (blueSeg?.pin ? pinsPwmResolution[blueSeg.pin] : undefined) ?? blueSeg?.pwmResolution,
  );

  const whiteRes = clampPwmResolution(
    (whiteSeg?.pin ? pinsPwmResolution[whiteSeg.pin] : undefined) ?? whiteSeg?.pwmResolution,
  );

  const redDuty = redSeg?.pin ? (pinsAnalogValue[redSeg.pin] ?? redSeg.analogValue ?? 0) : 0;

  const greenDuty = greenSeg?.pin
    ? (pinsAnalogValue[greenSeg.pin] ?? greenSeg.analogValue ?? 0)
    : 0;

  const blueDuty = blueSeg?.pin ? (pinsAnalogValue[blueSeg.pin] ?? blueSeg.analogValue ?? 0) : 0;

  const whiteDuty = whiteSeg?.pin
    ? (pinsAnalogValue[whiteSeg.pin] ?? whiteSeg.analogValue ?? 0)
    : 0;

  const liveColor = useMemo(
    () =>
      rgbDutiesToColor({
        redDuty,
        greenDuty,
        blueDuty,
        redResolution: redRes,
        greenResolution: greenRes,
        blueResolution: blueRes,
      }),
    [blueDuty, blueRes, greenDuty, greenRes, redDuty, redRes],
  );

  const whiteOn = whiteDuty > 0;
  const isAnyOn = liveColor.isOn || whiteOn;
  const effectiveBrightness = draftBrightness ?? liveColor.brightnessPercent;

  const activeReferenceHex = useMemo(() => {
    if (liveColor.isOn) return liveColor.hex;

    return normalizeHexColor(device.rgbController.lastNonZeroHex, DEFAULT_RGB_HEX);
  }, [device.rgbController.lastNonZeroHex, liveColor.hex, liveColor.isOn]);

  const dispatchRgbDuties = useCallback(
    (
      duties: { redDuty: number; greenDuty: number; blueDuty: number; whiteDuty?: number },
      persistToCloud: boolean,
    ) => {
      if (!dashboard) return;

      if (redSeg?.pin) {
        void dashboard.handleSetPinAnalogValue(redSeg.pin, duties.redDuty, "ui", {
          persistToCloud,
        });
      }

      if (greenSeg?.pin) {
        void dashboard.handleSetPinAnalogValue(greenSeg.pin, duties.greenDuty, "ui", {
          persistToCloud,
        });
      }

      if (blueSeg?.pin) {
        void dashboard.handleSetPinAnalogValue(blueSeg.pin, duties.blueDuty, "ui", {
          persistToCloud,
        });
      }

      if (whiteSeg?.pin && duties.whiteDuty !== undefined) {
        void dashboard.handleSetPinAnalogValue(whiteSeg.pin, duties.whiteDuty, "ui", {
          persistToCloud,
        });
      }
    },
    [blueSeg?.pin, dashboard, greenSeg?.pin, redSeg?.pin, whiteSeg?.pin],
  );

  const rememberLastHex = useCallback(
    (hex: string) => {
      if (!dashboard) return;

      const normalized = normalizeHexColor(hex, DEFAULT_RGB_HEX);

      if (normalized === "#000000" || normalized === device.rgbController.lastNonZeroHex) return;

      dashboard.handleUpsertCompositeDevice(
        {
          ...device,
          rgbController: {
            ...device.rgbController,
            lastNonZeroHex: normalized,
          },
        },
        { silent: true },
      );
    },
    [dashboard, device],
  );

  const handleApplyHex = useCallback(
    (hex: string, brightnessPct?: number) => {
      const targetBrightness =
        brightnessPct ?? (effectiveBrightness > 0 ? effectiveBrightness : 100);

      const duties = hexToRgbDuties({
        hex,
        brightnessPercent: targetBrightness,
        redResolution: redRes,
        greenResolution: greenRes,
        blueResolution: blueRes,
      });

      dispatchRgbDuties(duties, true);
      rememberLastHex(hex);
    },
    [blueRes, dispatchRgbDuties, effectiveBrightness, greenRes, redRes, rememberLastHex],
  );

  const handleToggleMasterPower = useCallback(() => {
    if (isAnyOn) {
      if (liveColor.isOn) {
        rememberLastHex(liveColor.hex);
      }

      dispatchRgbDuties({ redDuty: 0, greenDuty: 0, blueDuty: 0, whiteDuty: 0 }, true);

      return;
    }

    const restoreHex = normalizeHexColor(device.rgbController.lastNonZeroHex, DEFAULT_RGB_HEX);

    const duties = hexToRgbDuties({
      hex: restoreHex,
      brightnessPercent: 100,
      redResolution: redRes,
      greenResolution: greenRes,
      blueResolution: blueRes,
    });

    dispatchRgbDuties(duties, true);
  }, [
    blueRes,
    device.rgbController.lastNonZeroHex,
    dispatchRgbDuties,
    greenRes,
    isAnyOn,
    liveColor.hex,
    liveColor.isOn,
    redRes,
    rememberLastHex,
  ]);

  const handleBrightnessChange = useCallback(
    (nextPct: number) => {
      setDraftBrightness(nextPct);

      const now = Date.now();

      if (now - lastThrottleAtRef.current < RGB_SLIDER_THROTTLE_MS) return;

      lastThrottleAtRef.current = now;

      const duties = hexToRgbDuties({
        hex: activeReferenceHex,
        brightnessPercent: nextPct,
        redResolution: redRes,
        greenResolution: greenRes,
        blueResolution: blueRes,
      });

      dispatchRgbDuties(duties, false);
    },
    [activeReferenceHex, blueRes, dispatchRgbDuties, greenRes, redRes],
  );

  const handleBrightnessCommit = useCallback(
    (nextPct: number) => {
      setDraftBrightness(null);

      const duties = hexToRgbDuties({
        hex: activeReferenceHex,
        brightnessPercent: nextPct,
        redResolution: redRes,
        greenResolution: greenRes,
        blueResolution: blueRes,
      });

      dispatchRgbDuties(duties, true);
    },
    [activeReferenceHex, blueRes, dispatchRgbDuties, greenRes, redRes],
  );

  const formatPercent = useCallback((val: number) => `${Math.round(val)}%`, []);
  const formatBrightnessAria = useCallback((val: number) => `روشنایی ${Math.round(val)} درصد`, []);

  const previewColor = liveColor.isOn ? liveColor.hex : activeReferenceHex;

  const rgbChannels = useMemo(() => {
    const items = [
      { key: "r", label: "قرمز", seg: redSeg, duty: redDuty, res: redRes },
      { key: "g", label: "سبز", seg: greenSeg, duty: greenDuty, res: greenRes },
      { key: "b", label: "آبی", seg: blueSeg, duty: blueDuty, res: blueRes },
    ];

    if (whiteSeg) {
      items.push({ key: "w", label: "سفید", seg: whiteSeg, duty: whiteDuty, res: whiteRes });
    }

    return items;
  }, [
    blueDuty,
    blueRes,
    blueSeg,
    greenDuty,
    greenRes,
    greenSeg,
    redDuty,
    redRes,
    redSeg,
    whiteDuty,
    whiteRes,
    whiteSeg,
  ]);

  return (
    <div className="flex flex-1 flex-col justify-between gap-3 px-3 pb-3 pt-1 text-start">
      {/* Live Color Preview Row + Master Power Button */}
      <div className="flex items-center justify-between gap-2.5 rounded-xl border border-border-color bg-bg-main/70 p-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className="size-10 shrink-0 rounded-xl border border-border-color transition-opacity duration-150"
            style={{
              backgroundColor: previewColor,
              opacity: isAnyOn ? 1 : 0.28,
            }}
          />

          <div className="min-w-0">
            <span className="block text-xs font-semibold text-text-primary">
              {isAnyOn ? "روشن" : "خاموش"}
            </span>
            <span
              dir="ltr"
              className="block truncate font-mono text-micro font-medium tabular-nums text-text-muted"
            >
              {isAnyOn ? `${liveColor.hex} · ${effectiveBrightness}%` : "0%"}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleToggleMasterPower}
          aria-pressed={isAnyOn}
          aria-label={isAnyOn ? `خاموش کردن ${device.title}` : `روشن کردن ${device.title}`}
          className={`inline-flex size-10 shrink-0 cursor-pointer touch-manipulation items-center justify-center rounded-xl border transition-[background-color,border-color,color,transform] duration-150 [-webkit-tap-highlight-color:transparent] active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${
            isAnyOn
              ? "border-accent3 bg-accent3 text-accent3-foreground shadow-2xs"
              : "border-border-color bg-secondary text-text-secondary hover:border-accent3/60 hover:text-text-primary"
          }`}
        >
          <Power className="size-4" strokeWidth={2.1} aria-hidden="true" />
        </button>
      </div>

      {/* Curated Color Swatch Presets */}
      <fieldset
        aria-label="رنگ‌های آماده"
        className="m-0 grid grid-cols-4 gap-1.5 border-0 p-0 @xs/segment:grid-cols-8"
      >
        {RGB_PRESET_COLORS.map((preset) => {
          const isSelected = liveColor.isOn && liveColor.hex === preset.hex;

          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleApplyHex(preset.hex)}
              aria-label={`انتخاب رنگ ${preset.label}`}
              aria-pressed={isSelected}
              className={`h-7 w-full cursor-pointer touch-manipulation rounded-lg border transition-transform duration-150 ease-[var(--ease-out)] motion-reduce:transition-none can-hover:hover:scale-[1.06] [-webkit-tap-highlight-color:transparent] active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${
                isSelected ? "border-text-primary ring-2 ring-accent3/70" : "border-border-color/80"
              }`}
              style={{ backgroundColor: preset.hex }}
            />
          );
        })}
      </fieldset>

      {/* Master Brightness Slider */}
      <div data-canvas-slider="true" onPointerDown={STOP_POINTER_DOWN}>
        <DashboardSlider
          defaultVariant="fluid"
          size="compact"
          min={0}
          max={100}
          step={1}
          value={effectiveBrightness}
          onValueChange={handleBrightnessChange}
          onValueCommit={handleBrightnessCommit}
          label="شدت نور"
          format={formatPercent}
          unit="%"
          aria-label={`شدت نور ${device.title}`}
          formatValueText={formatBrightnessAria}
        />
      </div>

      {/* Expandable Individual R / G / B (/ W) Channels */}
      <div className="border-t border-border-color/70 pt-2">
        <button
          type="button"
          onClick={() => setShowChannels((prev) => !prev)}
          aria-expanded={showChannels}
          className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-1 py-1 text-xs font-medium text-text-secondary transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
        >
          <span>تنظیم دقیق کانال‌ها</span>
          <ChevronDown
            className={`size-3.5 shrink-0 transition-transform duration-150 ${
              showChannels ? "rotate-180" : ""
            }`}
            aria-hidden="true"
          />
        </button>

        <AutoHeight deps={[showChannels]}>
          {showChannels && (
            <div
              className="space-y-2.5 pt-2"
              data-canvas-slider="true"
              onPointerDown={STOP_POINTER_DOWN}
            >
              {rgbChannels.map((channel) => {
                if (!channel.seg?.pin) return null;

                const maxDuty = getAnalogMaxDuty(channel.res);
                const pin = channel.seg.pin;

                return (
                  <DashboardSlider
                    key={channel.key}
                    defaultVariant="fluid"
                    size="ultra"
                    min={0}
                    max={maxDuty}
                    step={1}
                    value={channel.duty}
                    onValueChange={(val) => {
                      void dashboard?.handleSetPinAnalogValue(pin, val, "ui", {
                        persistToCloud: false,
                      });
                    }}
                    onValueCommit={(val) => {
                      void dashboard?.handleSetPinAnalogValue(pin, val, "ui", {
                        persistToCloud: true,
                      });
                    }}
                    label={channel.label}
                    format={(val) => `${analogDutyToPercent(val, channel.res)}%`}
                    unit="%"
                    aria-label={`کانال ${channel.label} ${device.title}`}
                  />
                );
              })}
            </div>
          )}
        </AutoHeight>
      </div>
    </div>
  );
}

export default React.memo(RgbControllerCardBody);
