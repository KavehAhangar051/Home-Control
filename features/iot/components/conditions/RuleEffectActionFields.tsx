"use client";

import { useId } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  EFFECT_PEAK_CURRENT,
  type LightingEffectEndBehavior,
  type LightingEffectType,
  MAX_EFFECT_INTERVAL_MS,
  MAX_EFFECT_REPEAT_COUNT,
  MIN_EFFECT_INTERVAL_MS,
  normalizeRuleEffectConfig,
  type RuleEffectConfig,
} from "../../utils/outputDevice";

interface RuleEffectActionFieldsProps {
  index: number;
  isAnalog: boolean;
  value?: RuleEffectConfig;
  executionTarget?: "hardware" | "dashboard";
  onChange: (next: RuleEffectConfig) => void;
}

const BLINK_SPEED_PRESETS = [250, 500, 1000, 2000] as const;
const FADE_SPEED_PRESETS = [1000, 1500, 2500, 4000] as const;

/**
 * Shared lighting effect editor for hardware rules and dashboard-side macros
 * (`Blink` for digital/analog outputs, smooth `Fade` for PWM outputs).
 */
export function RuleEffectActionFields({
  index,
  isAnalog,
  value,
  executionTarget = "hardware",
  onChange,
}: RuleEffectActionFieldsProps) {
  const baseId = useId();
  const typeId = `${baseId}-fx-type`;
  const intervalId = `${baseId}-fx-interval`;
  const repeatId = `${baseId}-fx-repeat`;
  const peakModeId = `${baseId}-fx-peak-mode`;
  const maxPctId = `${baseId}-fx-max`;
  const minPctId = `${baseId}-fx-min`;
  const endId = `${baseId}-fx-end`;

  const fx = normalizeRuleEffectConfig(value, isAnalog);
  const usesCurrentPeak = fx.maxPercent === EFFECT_PEAK_CURRENT;
  const speedPresets = fx.effectType === "fade" ? FADE_SPEED_PRESETS : BLINK_SPEED_PRESETS;

  const commit = (patch: Partial<RuleEffectConfig>) => {
    onChange(normalizeRuleEffectConfig({ ...fx, ...patch }, isAnalog));
  };

  return (
    <div className="space-y-2 rounded-lg bg-accent3/5 p-2 text-[11px] sm:text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-accent3">
          {executionTarget === "dashboard"
            ? `افکت داشبوردی (عملیات ${index})`
            : `افکت مستقل میکروکنترلر (عملیات ${index})`}
        </span>
        <span className="text-[11px] text-text-muted">
          {executionTarget === "dashboard"
            ? "تا باز بودن داشبورد اجرا می‌شود؛ زمان‌بندی ممکن است در پس‌زمینه با تأخیر همراه باشد."
            : "حتی با بستن داشبورد روی ESP32 اجرا می‌شود"}
        </span>
      </div>

      {isAnalog && (
        <div>
          <Label htmlFor={typeId} className="block font-semibold mb-1.5">
            نوع افکت روشنایی
          </Label>
          <Select
            id={typeId}
            value={fx.effectType}
            onChange={(event) => {
              const nextType: LightingEffectType =
                event.target.value === "blink" ? "blink" : "fade";

              commit({ effectType: nextType });
            }}
            className="h-9 rounded-lg bg-card-bg-solid px-2.5 text-base sm:h-10 sm:text-sm"
          >
            <option value="fade">فید نرم (کاهش و افزایش تدریجی)</option>
            <option value="blink">چشمک‌زن سریع (قطع و وصل)</option>
          </Select>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <Label htmlFor={intervalId} className="block font-semibold mb-1.5">
            {fx.effectType === "fade" ? "مدت هر سیکل فید (ms)" : "فاصله تغییر وضعیت (ms)"}
          </Label>
          <Input
            id={intervalId}
            type="number"
            dir="ltr"
            min={MIN_EFFECT_INTERVAL_MS}
            max={MAX_EFFECT_INTERVAL_MS}
            step={50}
            value={fx.intervalMs}
            onChange={(event) => {
              const parsed = Number.parseInt(event.target.value, 10);

              if (!Number.isFinite(parsed)) return;

              commit({ intervalMs: parsed });
            }}
            className="h-9 rounded-lg bg-card-bg-solid px-2.5 text-left font-mono text-base tabular-nums sm:h-10 sm:text-sm"
          />
          <div className="mt-1.5 flex flex-wrap gap-1" dir="ltr">
            {speedPresets.map((presetMs) => (
              <button
                key={presetMs}
                type="button"
                onClick={() => commit({ intervalMs: presetMs })}
                className={`inline-flex min-h-8 min-w-9 items-center justify-center rounded-md border px-2 py-1 font-mono text-[11px] tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3 ${
                  fx.intervalMs === presetMs
                    ? "border-accent3 bg-accent3 text-accent3-foreground font-semibold"
                    : "border-border-color bg-card-bg-solid text-text-muted hover:text-text-primary"
                }`}
              >
                {presetMs >= 1000 ? `${presetMs / 1000}s` : `${presetMs}ms`}
              </button>
            ))}
          </div>
        </div>

        <div>
          <Label htmlFor={repeatId} className="block font-semibold mb-1.5">
            تعداد تکرار سیکل (۰ = مداوم / تابع زمان اجرا)
          </Label>
          <Input
            id={repeatId}
            type="number"
            dir="ltr"
            min={0}
            max={MAX_EFFECT_REPEAT_COUNT}
            value={fx.repeatCount}
            onChange={(event) => {
              const parsed = Number.parseInt(event.target.value, 10);

              if (!Number.isFinite(parsed)) return;

              commit({ repeatCount: parsed });
            }}
            className="h-9 rounded-lg bg-card-bg-solid px-2.5 text-left font-mono text-base tabular-nums sm:h-10 sm:text-sm"
          />
          <p className="mt-1 text-[11px] text-text-muted">
            اگر ۰ بماند، تا توقف دستی یا پایان «مدت اجرا» ادامه دارد.
          </p>
        </div>
      </div>

      {isAnalog && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <Label htmlFor={peakModeId} className="block font-semibold mb-1.5">
              حداکثر روشنایی (اوج)
            </Label>
            <Select
              id={peakModeId}
              value={usesCurrentPeak ? "current" : "custom"}
              onChange={(event) => {
                if (event.target.value === "current") {
                  commit({ maxPercent: EFFECT_PEAK_CURRENT });
                } else {
                  commit({ maxPercent: Math.max(fx.minPercent + 10, 80) });
                }
              }}
              className="h-9 rounded-lg bg-card-bg-solid px-2.5 text-base sm:h-10 sm:text-sm"
            >
              <option value="current">از روشنایی فعلی چراغ (اگر خاموش است ۵۰٪)</option>
              <option value="custom">درصد ثابت دلخواه</option>
            </Select>

            {!usesCurrentPeak && (
              <div className="mt-2">
                <Label htmlFor={maxPctId} className="sr-only">
                  درصد حداکثر روشنایی
                </Label>
                <Input
                  id={maxPctId}
                  type="number"
                  dir="ltr"
                  min={Math.min(100, fx.minPercent + 1)}
                  max={100}
                  value={fx.maxPercent}
                  onChange={(event) => {
                    const parsed = Number.parseInt(event.target.value, 10);

                    if (!Number.isFinite(parsed)) return;

                    commit({ maxPercent: parsed });
                  }}
                  className="h-9 rounded-lg bg-card-bg-solid px-2.5 text-left font-mono text-base tabular-nums sm:h-10 sm:text-sm"
                />
              </div>
            )}
          </div>

          <div>
            <Label htmlFor={minPctId} className="block font-semibold mb-1.5">
              حداقل روشنایی در کف سیکل (٪)
            </Label>
            <Input
              id={minPctId}
              type="number"
              dir="ltr"
              min={0}
              max={99}
              value={fx.minPercent}
              onChange={(event) => {
                const parsed = Number.parseInt(event.target.value, 10);

                if (!Number.isFinite(parsed)) return;

                commit({ minPercent: parsed });
              }}
              className="h-9 rounded-lg bg-card-bg-solid px-2.5 text-left font-mono text-base tabular-nums sm:h-10 sm:text-sm"
            />
          </div>
        </div>
      )}

      <div>
        <Label htmlFor={endId} className="block font-semibold mb-1.5">
          وضعیت خروجی پس از پایان افکت
        </Label>
        <Select
          id={endId}
          value={fx.endBehavior}
          onChange={(event) => {
            const raw = event.target.value;

            const endBehavior: LightingEffectEndBehavior =
              raw === "off" || raw === "on" ? raw : "restore";

            commit({ endBehavior });
          }}
          className="h-9 rounded-lg bg-card-bg-solid px-2.5 text-base sm:h-10 sm:text-sm"
        >
          <option value="restore">بازگشت به وضعیت قبل از شروع افکت</option>
          <option value="off">خاموش شدن کامل خروجی</option>
          <option value="on">روشن ماندن در شدت اوج</option>
        </Select>
      </div>
    </div>
  );
}
