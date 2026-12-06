"use client";

import { Cpu, Play, Square } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Segment } from "@/features/iot/hooks/store/types";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import {
  publishStartLightingEffect,
  publishStopLightingEffect,
} from "@/features/iot/services/mqtt/segmentPublishers";
import { isAnalogOutputSegment } from "@/features/iot/utils/analogOutput";
import { formatSegmentPinLabel, isValidManagedPin } from "@/features/iot/utils/auxNodeUtils";
import { normalizeRuleEffectConfig, type RuleEffectConfig } from "@/features/iot/utils/outputDevice";
import { RuleEffectActionFields } from "@/features/settings/components/conditions-section/RuleEffectActionFields";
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
      showToast("حداقل یک خروجی روشنایی معتبر را انتخاب کنید.", "error");

      return;
    }

    stopFlasher("keep");
    const normalized = normalizeRuleEffectConfig(effectConfig, hasAnalogSelected);
    const ok = publishStartLightingEffect({ pins, effect: normalized, durationSec });

    if (ok) {
      showToast(`افکت مستقل روی ${pins.length} خروجی در ESP32 فعال شد.`, "success");
    } else {
      showToast("اتصال برقرار نیست؛ ارسال فرمان افکت به میکرو انجام نشد.", "error");
    }
  };

  const handleStopSelected = () => {
    const pins = resolveManagedPins();
    const ok = publishStopLightingEffect(pins, effectConfig.endBehavior);

    if (ok) {
      showToast(
        pins.length > 0 ? "فرمان توقف افکت روی خروجی‌های انتخاب‌شده ارسال شد." : "تمام افکت‌های میکرو متوقف شدند.",
        "info",
      );
    }
  };

  const handleStopAll = () => {
    const ok = publishStopLightingEffect([], effectConfig.endBehavior);

    if (ok) {
      showToast("تمام افکت‌های فعال روی میکروکنترلر متوقف شدند.", "info");
    }
  };

  return (
    <Card className="space-y-4 border-accent3/35 bg-card-bg p-4 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Cpu className="size-4 text-accent3" aria-hidden="true" />
            <h3 className="text-sm font-bold text-text-primary">
              اجرای مستقل افکت روی میکروکنترلر (دائمی)
            </h3>
          </div>
          <p className="text-xs leading-5 text-text-muted">
            افکت‌های چشمک‌زن دیجیتال و فید نرم دیمر مستقیماً روی ESP32 اجرا می‌شوند و با بستن
            داشبورد یا قطع اینترنت متوقف نمی‌شوند.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="accent"
            size="sm"
            disabled={lightingSegments.length === 0}
            onClick={handleStart}
            className="gap-1.5 text-xs font-semibold"
          >
            <Play className="size-3.5 fill-current" aria-hidden="true" />
            <span>اجرا روی میکرو</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleStopSelected}
            className="gap-1.5 text-xs font-semibold"
          >
            <Square className="size-3 fill-current" aria-hidden="true" />
            <span>توقف انتخابی</span>
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            onClick={handleStopAll}
            className="gap-1.5 text-xs font-semibold"
          >
            <Square className="size-3 fill-current" aria-hidden="true" />
            <span>توقف همه افکت‌ها</span>
          </Button>
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-text-primary">
            خروجی‌های روشنایی هدف ({selectedSegments.length}/{lightingSegments.length})
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedPins(lightingSegments.map((s) => s.pin.trim()))}
              className="text-xs font-semibold text-accent3 hover:underline"
            >
              انتخاب همه
            </button>
            <button
              type="button"
              onClick={() => setSelectedPins([])}
              className="text-xs text-text-muted hover:text-text-primary"
            >
              پاک کردن
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {lightingSegments.map((seg) => {
            const pin = seg.pin.trim();
            const checked = selectedPins.includes(pin);

            return (
              <Label
                key={seg.id}
                className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs transition-colors ${
                  checked
                    ? "border-accent3/60 bg-accent3/10 text-text-primary"
                    : "border-border-color bg-bg-primary/50 text-text-secondary"
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Checkbox checked={checked} onCheckedChange={() => togglePin(pin)} />
                  <span className="truncate font-semibold">{seg.title}</span>
                </span>
                <span dir="ltr" className="shrink-0 font-mono text-[11px] text-text-muted">
                  {formatSegmentPinLabel(seg)} · {isAnalogOutputSegment(seg) ? "PWM" : "GPIO"}
                </span>
              </Label>
            );
          })}
        </div>
      </div>

      <div className="space-y-3">
        <RuleEffectActionFields
          index={1}
          isAnalog={hasAnalogSelected}
          value={effectConfig}
          onChange={setEffectConfig}
        />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
                setDurationSec(
                  Number.isFinite(parsed) ? Math.min(3600, Math.max(0, parsed)) : 0,
                );
              }}
              className="bg-card-bg-solid p-2 rounded-lg text-xs text-left font-mono tabular-nums"
            />
          </div>
          <p className="self-end text-[11px] leading-5 text-text-muted">
            برای اتصال افکت به کلیدهای فیزیکی (تک‌کلیک، دابل‌کلیک یا ورودی آنالوگ) می‌توانید از
            بخش تنظیمات کلید ← شرط‌ها نیز اقدام کنید.
          </p>
        </div>
      </div>
    </Card>
  );
}
