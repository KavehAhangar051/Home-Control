"use client";

import { Lightbulb, Sparkles, Square } from "@/components/ui/dashboard-direct-icons";
import { memo, useMemo, useState } from "react";
import { DashboardSlider } from "@/components/motion/dashboard-slider";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Toggle } from "@/components/ui/toggle";
import { useDashboardActions } from "@/features/dashboard";
import type { Segment } from "@/features/iot";
import type { SetPinAnalogOptions } from "@/features/iot/public/pinOperations";
import {
  analogDutyToPercent,
  clampPwmResolution,
  formatSegmentPinLabel,
  getSegmentIcon,
  isAnalogOutputSegment,
  percentToAnalogDuty,
  useIoTStore,
} from "@/features/iot";
import { cn } from "@/lib/utils";
import { stopFlasher, toggleSingleSegmentFlasher, useIsSegmentFlashing } from "../lightingEngine";

interface LightingDevicesPanelProps {
  lightingSegments: Segment[];
  isFlasherRunning: boolean;
}

const BRIGHTNESS_PRESETS = [0, 15, 50, 75, 100] as const;

const LIGHTING_MOOD_SCENES = [
  { id: "full", label: "مطالعه و پرنور (۱۰۰٪)", digitalOn: true, analogPercent: 100 },
  { id: "balanced", label: "روشنایی متعادل (۶۰٪)", digitalOn: true, analogPercent: 60 },
  { id: "night", label: "حالت شبانه (۱۵٪)", digitalOn: false, analogPercent: 15 },
  { id: "off", label: "خاموشی کامل روشنایی", digitalOn: false, analogPercent: 0 },
] as const;

const LightingDeviceCard = memo(function LightingDeviceCard({
  seg,
  onSetPinState,
  onSetPinAnalogValue,
}: {
  seg: Segment;
  onSetPinState: (pin: string, state: boolean) => Promise<boolean>;
  onSetPinAnalogValue: (
    pin: string,
    duty: number,
    options?: SetPinAnalogOptions,
  ) => Promise<boolean>;
}) {
  const isAnalog = isAnalogOutputSegment(seg);
  const isOn = useIoTStore((s) => Boolean(s.pinsState[seg.pin]));
  const duty = useIoTStore((s) => s.pinsAnalogValue[seg.pin] ?? 0);
  const storedRes = useIoTStore((s) => s.pinsPwmResolution[seg.pin]);
  const isFlashing = useIsSegmentFlashing(seg.id);

  const res = clampPwmResolution(storedRes ?? seg.pwmResolution);
  const percent = isAnalog ? analogDutyToPercent(duty, res) : isOn ? 100 : 0;
  const SegmentIcon = getSegmentIcon(seg.icon);

  return (
    <Card
      className={cn(
        "border !gap-fluid-xs !p-fluid-sm [content-visibility:auto] [contain-intrinsic-size:auto_156px] [contain:layout_style_paint] transition-colors duration-150",
        isOn ? "border-accent3/60 bg-accent3/8" : "border-border-color bg-card-bg",
      )}
    >
      <div className="flex min-w-0 flex-col gap-fluid-xs @sm/card:flex-row @sm/card:items-start @sm/card:justify-between">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className={cn(
              "flex size-10 shrink-0 items-center justify-center rounded-xl border",
              isOn
                ? "border-accent3/40 bg-accent3 text-accent3-foreground"
                : "border-border-color bg-bg-main text-text-secondary",
            )}
          >
            <SegmentIcon className="size-4.5" strokeWidth={1.75} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="heading-item wrap-anywhere">{seg.title}</h3>
              {isFlashing && (
                <span className="inline-flex items-center gap-1 rounded-md bg-accent3/15 px-1.5 py-0.5 text-[10px] font-semibold text-accent3">
                  <Sparkles className="size-3" aria-hidden="true" />
                  رقص نور
                </span>
              )}
            </div>
            <p className="text-xs text-text-secondary">
              {seg.group || "بدون گروه"} ·{" "}
              <span dir="ltr" className="font-mono tabular-nums">
                {formatSegmentPinLabel(seg)}
              </span>
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
          <Button
            variant={isFlashing ? "destructive" : "outline"}
            size="sm"
            onClick={() => toggleSingleSegmentFlasher(seg.id)}
            className="min-h-11 min-w-11 gap-1.5 text-xs"
          >
            {isFlashing ? (
              <>
                <Square className="size-3 fill-current" aria-hidden="true" />
                <span>توقف فلاشر</span>
              </>
            ) : (
              <>
                <Sparkles className="size-3.5" aria-hidden="true" />
                <span>فلاشر</span>
              </>
            )}
          </Button>

          <Toggle
            variant="outline"
            pressed={isOn}
            onPressedChange={(nextOn) => {
              if (isFlashing) stopFlasher("keep");
              void onSetPinState(seg.pin, nextOn);
            }}
            aria-label={`${seg.title} - ${isOn ? "خاموش کردن" : "روشن کردن"}`}
            className={cn(
              "min-h-11 min-w-16 cursor-pointer px-3 text-xs font-semibold",
              isOn
                ? "border-accent3 bg-accent3 text-accent3-foreground"
                : "border-border-color bg-bg-main text-text-secondary",
            )}
          >
            {isOn ? "روشن" : "خاموش"}
          </Toggle>
        </div>
      </div>

      {isAnalog && (
        <div className="space-y-fluid-xs border-t border-border-color/60 pt-fluid-xs">
          <div className="flex items-center justify-between text-xs">
            <span className="text-text-secondary">شدت روشنایی PWM</span>
            <span dir="ltr" className="font-mono font-semibold tabular-nums text-text-primary">
              {percent}%
            </span>
          </div>

          <DashboardSlider
            defaultVariant="fluid"
            size="compact"
            min={0}
            max={100}
            step={1}
            value={percent}
            onValueChange={(val) => {
              if (isFlashing) stopFlasher("keep");
              void onSetPinAnalogValue(seg.pin, percentToAnalogDuty(val, res), {
                persistToCloud: false,
              });
            }}
            onValueCommit={(val) => {
              void onSetPinAnalogValue(seg.pin, percentToAnalogDuty(val, res), {
                persistToCloud: true,
              });
            }}
            label={seg.title}
            format={(val) => `${val}%`}
            unit="%"
            aria-label={`تنظیم شدت ${seg.title}`}
            formatValueText={(val) => `${val}% روشنایی`}
          />

          <div className="flex flex-wrap items-center gap-1.5" dir="ltr">
            {BRIGHTNESS_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  if (isFlashing) stopFlasher("keep");
                  void onSetPinAnalogValue(seg.pin, percentToAnalogDuty(preset, res), {
                    persistToCloud: true,
                  });
                }}
                className={cn(
                  "min-h-11 cursor-pointer rounded-md border px-2 font-mono text-[11px] font-medium tabular-nums transition-colors sm:min-h-8",
                  percent === preset
                    ? "border-accent3 bg-accent3 font-semibold text-accent3-foreground"
                    : "border-border-color bg-bg-main text-text-secondary hover:text-text-primary",
                )}
              >
                {preset}%
              </button>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
});

export default function LightingDevicesPanel({
  lightingSegments,
  isFlasherRunning,
}: LightingDevicesPanelProps) {
  const { handleSetPinState, handleSetPinAnalogValue, handleBatchPinState } = useDashboardActions();

  const analogLights = useMemo(
    () => lightingSegments.filter(isAnalogOutputSegment),
    [lightingSegments],
  );

  const [masterPercent, setMasterPercent] = useState(75);

  const applyAllPower = (turnOn: boolean) => {
    if (isFlasherRunning) stopFlasher("keep");

    void handleBatchPinState(
      lightingSegments.map((seg) => ({
        targetPin: seg.pin,
        actionOn: turnOn,
      })),
    );
  };

  const applyMasterAnalogPercent = (percent: number, persist: boolean) => {
    if (isFlasherRunning) stopFlasher("keep");
    setMasterPercent(percent);
    const pinsPwmResolution = useIoTStore.getState().pinsPwmResolution;

    for (const seg of analogLights) {
      const res = clampPwmResolution(pinsPwmResolution[seg.pin] ?? seg.pwmResolution);
      const duty = percentToAnalogDuty(percent, res);
      void handleSetPinAnalogValue(seg.pin, duty, { persistToCloud: persist });
    }
  };

  const applyMoodScene = (scene: (typeof LIGHTING_MOOD_SCENES)[number]) => {
    if (isFlasherRunning) stopFlasher("keep");

    const digitalTargets = lightingSegments.filter((seg) => !isAnalogOutputSegment(seg));

    if (digitalTargets.length > 0) {
      void handleBatchPinState(
        digitalTargets.map((seg) => ({
          targetPin: seg.pin,
          actionOn: scene.digitalOn,
        })),
      );
    }

    const pinsPwmResolution = useIoTStore.getState().pinsPwmResolution;

    for (const seg of analogLights) {
      const res = clampPwmResolution(pinsPwmResolution[seg.pin] ?? seg.pwmResolution);
      const duty = percentToAnalogDuty(scene.analogPercent, res);
      void handleSetPinAnalogValue(seg.pin, duty, { persistToCloud: true });
    }
  };

  return (
    <div className="@container/lighting-devices min-w-0 space-y-fluid-md">
      {/* Master & Mood Scene Controls */}
      <Card className="border-border-color bg-card-bg !gap-fluid-sm !p-fluid-md">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-fluid-unit">
            <h2 className="heading-panel">کنترل یکپارچه روشنایی</h2>
            <p className="text-xs text-text-secondary">
              همه تجهیزات روشنایی خانه را یکجا روشن، خاموش یا تنظیم نور کن.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="accent"
              size="default"
              onClick={() => applyAllPower(true)}
              className="min-h-11 min-w-11 gap-1.5 text-xs font-semibold"
            >
              <Lightbulb className="size-3.5" aria-hidden="true" />
              <span>روشن کردن همه</span>
            </Button>
            <Button
              variant="outline"
              size="default"
              onClick={() => applyAllPower(false)}
              className="min-h-11 min-w-11 text-xs font-semibold"
            >
              خاموش کردن همه
            </Button>
          </div>
        </div>

        {analogLights.length > 0 && (
          <div className="space-y-2 border-t border-border-color/70 pt-fluid-sm">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-text-primary">
                شدت یکپارچه همه دیمرها ({analogLights.length} تجهیز)
              </span>
              <span dir="ltr" className="font-mono font-semibold tabular-nums text-accent3">
                {masterPercent}%
              </span>
            </div>
            <DashboardSlider
              defaultVariant="bubble"
              min={0}
              max={100}
              step={1}
              value={masterPercent}
              onValueChange={(val) => applyMasterAnalogPercent(val, false)}
              onValueCommit={(val) => applyMasterAnalogPercent(val, true)}
              label="شدت یکپارچه"
              format={(val) => `${val}%`}
              unit="%"
              aria-label="شدت روشنایی همه تجهیزات دیمر"
              formatValueText={(val) => `${val}% روشنایی`}
            />
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 border-t border-border-color/70 pt-fluid-sm">
          <span className="text-xs font-medium text-text-secondary">صحنه‌های سریع:</span>
          {LIGHTING_MOOD_SCENES.map((scene) => (
            <button
              key={scene.id}
              type="button"
              onClick={() => applyMoodScene(scene)}
              className="min-h-11 min-w-11 cursor-pointer rounded-lg border border-border-color bg-bg-main px-3 text-xs font-medium text-text-primary transition-colors hover:border-accent3/60 hover:bg-card-hover-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
            >
              {scene.label}
            </button>
          ))}
        </div>
      </Card>

      {/* Individual Lighting Segment Cards */}
      <div className="grid min-w-0 grid-cols-1 gap-fluid-sm @2xl/lighting-devices:grid-cols-2">
        {lightingSegments.map((seg) => (
          <LightingDeviceCard
            key={seg.id}
            seg={seg}
            onSetPinState={handleSetPinState}
            onSetPinAnalogValue={handleSetPinAnalogValue}
          />
        ))}
      </div>
    </div>
  );
}
