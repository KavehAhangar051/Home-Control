"use client";

import { Cpu, Play, Square } from "@/components/ui/dashboard-direct-icons";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Segment } from "@/features/iot";
import { useIoTStore } from "@/features/iot";
import { publishStartLightingEffect, publishStopLightingEffect } from "@/features/iot";
import { isAnalogOutputSegment } from "@/features/iot";
import { formatSegmentPinLabel, isValidManagedPin } from "@/features/iot";
import { normalizeRuleEffectConfig, type RuleEffectConfig } from "@/features/iot";
import { RuleEffectActionFields } from "@/features/iot";
import { stopFlasher } from "../lightingEngine";

interface HardwareEffectPanelProps {
  lightingSegments: Segment[];
}

/**
 * Direct ESP32-autonomous lighting effect panel (`0x15 LIGHTING_EFFECT`):
 * executes Blink or smooth Analog Fade persistently on the microcontroller even when closed.
 */
export default function HardwareEffectPanel({ lightingSegments }: HardwareEffectPanelProps) {
  const showToast = useIoTStore((s) => s.showToast);
  const [announcement, setAnnouncement] = useState("");

  const [selectedPins, setSelectedPins] = useState<string[]>(() =>
    lightingSegments.slice(0, 4).map((s) => s.pin.trim()),
  );

  const [durationSec, setDurationSec] = useState<number>(0);

  const selectedSegments = useMemo(
    () => lightingSegments.filter((seg) => selectedPins.includes(seg.pin.trim())),
    [lightingSegments, selectedPins],
  );

  const hasAnalogSelected = selectedSegments.some(isAnalogOutputSegment);

  const [effectConfig, setEffectConfig] = useState<RuleEffectConfig>(() =>
    normalizeRuleEffectConfig(undefined, lightingSegments.some(isAnalogOutputSegment)),
  );

  const togglePin = (pin: string) => {
    setSelectedPins((prev) =>
      prev.includes(pin) ? prev.filter((item) => item !== pin) : [...prev, pin],
    );
  };

  const resolveManagedPins = (): number[] => {
    const parsed: number[] = [];

    for (const seg of selectedSegments) {
      const pinNum = Number.parseInt(seg.pin.trim(), 10);

      if (Number.isInteger(pinNum) && isValidManagedPin(pinNum)) {
        parsed.push(pinNum);
      }
    }

    return parsed.slice(0, 16);
  };

  const handleStart = () => {
    const pins = resolveManagedPins();

    if (pins.length === 0) {
      setAnnouncement("حداقل یک خروجی روشنایی معتبر را انتخاب کن.");
      showToast("حداقل یک خروجی روشنایی معتبر را انتخاب کن.", "error");

      return;
    }

    stopFlasher("keep");
    const normalized = normalizeRuleEffectConfig(effectConfig, hasAnalogSelected);
    const ok = publishStartLightingEffect({ pins, effect: normalized, durationSec });

    if (ok) {
      const message = `فرمان اجرای افکت برای ${pins.length} خروجی به ESP32 ارسال شد.`;
      setAnnouncement(message);
      showToast(message, "success");
    } else {
      const message = "اتصال برقرار نیست؛ ارسال فرمان افکت به میکرو انجام نشد.";
      setAnnouncement(message);
      showToast(message, "error");
    }
  };

  const handleStopSelected = () => {
    const pins = resolveManagedPins();
    const ok = publishStopLightingEffect(pins, effectConfig.endBehavior);

    if (ok) {
      const message =
        pins.length > 0
          ? "فرمان توقف افکت روی خروجی‌های انتخاب‌شده ارسال شد."
          : "تمام افکت‌های میکرو متوقف شدند.";

      setAnnouncement(message);
      showToast(message, "info");
    } else {
      const message = "اتصال برقرار نیست؛ فرمان توقف افکت ارسال نشد.";
      setAnnouncement(message);
      showToast(message, "error");
    }
  };

  const handleStopAll = () => {
    const ok = publishStopLightingEffect([], effectConfig.endBehavior);

    if (ok) {
      const message = "فرمان توقف همه افکت‌های فعال به میکروکنترلر ارسال شد.";
      setAnnouncement(message);
      showToast(message, "info");
    } else {
      const message = "اتصال برقرار نیست؛ فرمان توقف افکت‌ها ارسال نشد.";
      setAnnouncement(message);
      showToast(message, "error");
    }
  };

  return (
    <Card className="@container/hardware-effect min-w-0 space-y-fluid-md border-accent3/35 bg-card-bg !p-fluid-md @sm/hardware-effect:!p-fluid-lg">
      <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </p>
      <div className="flex min-w-0 flex-col gap-fluid-sm @lg/hardware-effect:flex-row @lg/hardware-effect:items-center @lg/hardware-effect:justify-between @lg/hardware-effect:gap-fluid-md">
        <div className="min-w-0 space-y-1.5">
          <div className="flex min-w-0 items-center gap-2">
            <Cpu className="size-4 shrink-0 text-accent3" aria-hidden="true" />
            <h3 className="heading-item">اجرای مستقل افکت روی میکروکنترلر (دائمی)</h3>
          </div>
          <p className="text-xs leading-5 text-text-muted">
            افکت‌های چشمک‌زن دیجیتال و فید نرم دیمر مستقیماً روی ESP32 اجرا می‌شوند و با بستن داشبورد یا
            قطع اینترنت متوقف نمی‌شوند.
          </p>
        </div>

        <div className="grid min-w-0 grid-cols-1 gap-2 @sm/hardware-effect:flex @sm/hardware-effect:flex-wrap @sm/hardware-effect:items-center">
          <Button
            type="button"
            variant="accent"
            size="sm"
            disabled={lightingSegments.length === 0}
            onClick={handleStart}
            className="min-h-11 min-w-11 gap-1.5 text-xs font-semibold"
          >
            <Play className="size-3.5 fill-current" aria-hidden="true" />
            <span>اجرا روی میکرو</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleStopSelected}
            className="min-h-11 min-w-11 gap-1.5 text-xs font-semibold"
          >
            <Square className="size-3 fill-current" aria-hidden="true" />
            <span>توقف انتخابی</span>
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            onClick={handleStopAll}
            className="min-h-11 min-w-11 gap-1.5 text-xs font-semibold"
          >
            <Square className="size-3 fill-current" aria-hidden="true" />
            <span>توقف همه افکت‌ها</span>
          </Button>
        </div>
      </div>

      <div className="space-y-fluid-sm">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-fluid-xs">
          <span className="text-xs font-semibold text-text-primary">
            خروجی‌های روشنایی هدف ({selectedSegments.length}/{lightingSegments.length})
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedPins(lightingSegments.map((s) => s.pin.trim()))}
              className="min-h-11 min-w-11 rounded-md px-2 text-xs font-semibold text-accent3 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
            >
              انتخاب همه
            </button>
            <button
              type="button"
              onClick={() => setSelectedPins([])}
              className="min-h-11 min-w-11 rounded-md px-2 text-xs text-text-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
            >
              پاک کردن
            </button>
          </div>
        </div>

        <div className="grid min-w-0 grid-cols-1 gap-2 @sm/hardware-effect:grid-cols-2 @md/hardware-effect:grid-cols-3 @lg/hardware-effect:grid-cols-3 @xl/hardware-effect:grid-cols-4 @2xl/hardware-effect:gap-2.5">
          {lightingSegments.map((seg) => {
            const pin = seg.pin.trim();
            const checked = selectedPins.includes(pin);

            return (
              <Label
                key={seg.id}
                className={`flex min-h-11 min-w-0 cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs transition-colors focus-within:ring-2 focus-within:ring-accent3 ${
                  checked
                    ? "border-accent3/60 bg-accent3/10 text-text-primary"
                    : "border-border-color bg-bg-primary/50 text-text-secondary"
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <Checkbox checked={checked} onCheckedChange={() => togglePin(pin)} />
                  <span className="min-w-0 truncate font-semibold" title={seg.title}>
                    {seg.title}
                  </span>
                </span>
                <span
                  dir="ltr"
                  className="shrink-0 font-mono text-[11px] tabular-nums text-text-muted"
                >
                  {formatSegmentPinLabel(seg)} · {isAnalogOutputSegment(seg) ? "PWM" : "GPIO"}
                </span>
              </Label>
            );
          })}
        </div>
      </div>

      <div className="space-y-fluid-sm">
        <RuleEffectActionFields
          index={1}
          isAnalog={hasAnalogSelected}
          value={effectConfig}
          onChange={setEffectConfig}
        />

        <div className="grid min-w-0 grid-cols-1 gap-fluid-sm @md/hardware-effect:grid-cols-2">
          <div>
            <Label htmlFor="hw-effect-duration" className="block text-xs font-semibold mb-1.5">
              حداکثر مدت اجرای زمان‌دار (ثانیه — ۰ یعنی بدون تایمر)
            </Label>
            <Input
              id="hw-effect-duration"
              type="number"
              dir="ltr"
              min={0}
              max={3600}
              value={durationSec}
              onChange={(event) => {
                const parsed = Number.parseInt(event.target.value, 10);
                setDurationSec(Number.isFinite(parsed) ? Math.min(3600, Math.max(0, parsed)) : 0);
              }}
              className="min-h-11 w-full min-w-0 rounded-lg bg-card-bg-solid p-2 text-left text-base font-mono tabular-nums @sm/hardware-effect:text-xs"
            />
          </div>
          <p className="self-end text-[11px] leading-5 text-text-muted">
            برای اتصال افکت به کلیدهای فیزیکی (تک‌کلیک، دابل‌کلیک یا ورودی آنالوگ)، از بخش تنظیمات
            کلید ← شرط‌ها اقدام کن.
          </p>
        </div>
      </div>
    </Card>
  );
}
