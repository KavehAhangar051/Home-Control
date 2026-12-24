"use client";

import { Play, Sparkles, Square } from "@/components/ui/dashboard-direct-icons";
import { memo } from "react";
import { DashboardSlider } from "@/components/motion/dashboard-slider";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { Segment } from "@/features/iot";
import {
  analogDutyToPercent,
  clampPwmResolution,
  formatSegmentPinLabel,
  isAnalogOutputSegment,
  useIoTStore,
} from "@/features/iot";
import { cn } from "@/lib/utils";
import {
  type LightingEngineSnapshot,
  startFlasher,
  stopFlasher,
  updateFlasherConfig,
} from "../lightingEngine";
import {
  DURATION_PRESETS,
  FLASHER_EFFECT_META,
  MAX_FLASHER_INTERVAL_MS,
  MIN_FLASHER_INTERVAL_MS,
  SPEED_PRESETS,
  STOP_BEHAVIOR_OPTIONS,
} from "../types";
import HardwareEffectPanel from "./HardwareEffectPanel";

interface FlasherStudioPanelProps {
  lightingSegments: Segment[];
  snapshot: LightingEngineSnapshot;
}

function formatCountdown(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;

  if (mins === 0) return `${secs} ثانیه`;

  return `${mins}:${String(secs).padStart(2, "0")}`;
}

const LiveLampPill = memo(function LiveLampPill({
  seg,
  preview,
  reduceMotion = false,
}: {
  seg: Segment;
  preview: LightingEngineSnapshot["livePreviewById"][string] | undefined;
  reduceMotion?: boolean;
}) {
  const isAnalog = isAnalogOutputSegment(seg);
  const pinOn = useIoTStore((s) => Boolean(s.pinsState[seg.pin]));
  const rawDuty = useIoTStore((s) => s.pinsAnalogValue[seg.pin] ?? 0);
  const storedRes = useIoTStore((s) => s.pinsPwmResolution[seg.pin]);

  const res = clampPwmResolution(storedRes ?? seg.pwmResolution);

  const livePercent = preview
    ? preview.percent
    : isAnalog
      ? analogDutyToPercent(rawDuty, res)
      : pinOn
        ? 100
        : 0;

  const isLit = preview ? preview.on : isAnalog ? livePercent > 0 : pinOn;
  const normalizedLevel = isLit ? Math.max(0.35, livePercent / 100) : 0.3;
  const dotScale = reduceMotion ? 1 : isLit ? 0.9 + (livePercent / 100) * 0.25 : 0.85;

  return (
    <div
      className={cn(
        "inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs [contain:layout_style_paint]",
        reduceMotion ? "transition-none" : "transition-colors duration-150",
        isLit
          ? "border-accent3/50 bg-accent3/12 text-text-primary"
          : "border-border-color bg-bg-main/70 text-text-secondary",
      )}
    >
      <span
        className={cn(
          "size-2.5 shrink-0 rounded-full",
          reduceMotion
            ? "transition-none"
            : "transition-[transform,opacity] duration-120 ease-[var(--ease-out)]",
        )}
        style={{
          backgroundColor: isLit ? "var(--accent3)" : "var(--text-muted)",
          opacity: normalizedLevel,
          transform: `scale(${dotScale})`,
        }}
        aria-hidden="true"
      />
      <span className="max-w-28 truncate font-medium @sm/flasher-studio:max-w-36" title={seg.title}>
        {seg.title}
      </span>
      {isAnalog && (
        <span
          dir="ltr"
          className="font-mono text-[11px] font-semibold tabular-nums text-text-secondary"
        >
          {livePercent}%
        </span>
      )}
    </div>
  );
});

const LiveLampMonitor = memo(function LiveLampMonitor({
  selectedSegments,
  livePreviewById,
  reduceMotion,
}: {
  selectedSegments: Segment[];
  livePreviewById: LightingEngineSnapshot["livePreviewById"];
  reduceMotion: boolean;
}) {
  if (selectedSegments.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-fluid-xs border-t border-border-color/70 pt-fluid-sm">
      {selectedSegments.map((seg) => (
        <LiveLampPill
          key={seg.id}
          seg={seg}
          preview={livePreviewById[seg.id]}
          reduceMotion={reduceMotion}
        />
      ))}
    </div>
  );
});

export default function FlasherStudioPanel({
  lightingSegments,
  snapshot,
}: FlasherStudioPanelProps) {
  const { config, isRunning, remainingSec, livePreviewById, activeSegmentIds } = snapshot;
  const dashboardReduced = useDashboardReducedMotion();
  const reducePreviewMotion = dashboardReduced;
  const selectedSet = new Set(config.selectedSegmentIds);
  const selectedSegments = lightingSegments.filter((seg) => selectedSet.has(seg.id));
  const hasAnalogSelected = selectedSegments.some(isAnalogOutputSegment);

  const hasDigitalAndAnalog =
    lightingSegments.some(isAnalogOutputSegment) &&
    lightingSegments.some((s) => !isAnalogOutputSegment(s));

  const toggleSegmentSelection = (segmentId: string) => {
    const next = selectedSet.has(segmentId)
      ? config.selectedSegmentIds.filter((id) => id !== segmentId)
      : [...config.selectedSegmentIds, segmentId];

    updateFlasherConfig({ selectedSegmentIds: next });
  };

  const selectAllSegments = () => {
    updateFlasherConfig({ selectedSegmentIds: lightingSegments.map((s) => s.id) });
  };

  const selectOnlyType = (analogOnly: boolean) => {
    updateFlasherConfig({
      selectedSegmentIds: lightingSegments
        .filter((s) => isAnalogOutputSegment(s) === analogOnly)
        .map((s) => s.id),
    });
  };

  const activeEffectMeta =
    FLASHER_EFFECT_META.find((item) => item.id === config.effectId) ?? FLASHER_EFFECT_META[0];

  return (
    <div className="@container/flasher-studio min-w-0 space-y-fluid-md @3xl/flasher-studio:space-y-fluid-lg">
      {/* Live Preview & Primary Transport Controls */}
      <Card className="border-border-color bg-card-bg !gap-fluid-sm !p-fluid-md @2xl/flasher-studio:!p-fluid-lg">
        <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {isRunning
            ? `افکت ${activeEffectMeta.title} روی ${activeSegmentIds.length} تجهیز در حال اجراست.`
            : "افکت رقص نور متوقف است."}
        </p>
        <div className="flex min-w-0 flex-col gap-fluid-sm @lg/flasher-studio:flex-row @lg/flasher-studio:items-center @lg/flasher-studio:justify-between @lg/flasher-studio:gap-fluid-md">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  "inline-flex size-2.5 rounded-full transition-colors",
                  isRunning ? "bg-success" : "bg-text-muted/40",
                  isRunning && !reducePreviewMotion && "animate-pulse",
                )}
                aria-hidden="true"
              />
              <h2 className="heading-panel">
                {isRunning ? `در حال اجرا: ${activeEffectMeta.title}` : "استودیو رقص نور و فلاشر"}
              </h2>
              {isRunning && remainingSec !== null && (
                <span className="rounded-md border border-accent3/30 bg-accent3/10 px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-accent3">
                  باقی‌مانده: {formatCountdown(remainingSec)}
                </span>
              )}
            </div>
            <p className="text-xs leading-5 text-text-secondary max-w-prose @2xl/flasher-studio:text-sm">
              {isRunning
                ? `${activeSegmentIds.length} تجهیز در حال اجرای الگو هستند؛ تغییرات سرعت و الگو زنده اعمال می‌شوند.`
                : "چراغ‌های مدنظر را انتخاب کن، الگو و سرعت را تنظیم و رقص نور را اجرا کن."}
            </p>
          </div>

          <div className="flex min-w-0 flex-col gap-1.5 @sm/flasher-studio:flex-row @sm/flasher-studio:items-end @lg/flasher-studio:shrink-0">
            <div className="flex min-w-0 flex-col gap-2 @sm/flasher-studio:flex-row">
              {isRunning ? (
                <Button
                  variant="destructive"
                  size="lg"
                  onClick={() => stopFlasher()}
                  className="w-full min-h-11 min-w-11 gap-2 px-5 font-semibold @sm/flasher-studio:w-auto"
                >
                  <Square className="size-4 fill-current" aria-hidden="true" />
                  <span>توقف رقص نور</span>
                </Button>
              ) : (
                <Button
                  variant="accent"
                  size="lg"
                  disabled={selectedSegments.length === 0}
                  onClick={() => startFlasher()}
                  className="w-full min-h-11 min-w-11 gap-2 px-5 font-semibold @sm/flasher-studio:w-auto"
                >
                  <Play className="size-4 fill-current" aria-hidden="true" />
                  <span>شروع رقص نور</span>
                </Button>
              )}
            </div>
            {!isRunning && selectedSegments.length === 0 && (
              <p className="text-[11px] text-text-muted @sm/flasher-studio:self-end">
                حداقل یک تجهیز را انتخاب کنید
              </p>
            )}
          </div>
        </div>

        {/* Live Lamp Visual Monitor */}
        {reducePreviewMotion && (
          <p className="border-t border-border-color/70 pt-fluid-sm text-xs text-text-secondary">
            پیش‌نمایش ثابت است؛ وضعیت و شدت تجهیزات نمایش داده می‌شود.
          </p>
        )}
        <LiveLampMonitor
          selectedSegments={selectedSegments}
          livePreviewById={livePreviewById}
          reduceMotion={reducePreviewMotion}
        />
      </Card>

      {/* Step 1: Select Target Lighting Devices */}
      <Card className="border-border-color bg-card-bg !gap-fluid-sm !p-fluid-md @2xl/flasher-studio:!p-fluid-lg">
        <div className="flex min-w-0 flex-col gap-fluid-sm @sm/flasher-studio:flex-row @sm/flasher-studio:items-start @sm/flasher-studio:justify-between">
          <div className="min-w-0">
            <h3 className="heading-item">
              انتخاب تجهیزات روشنایی ({selectedSegments.length} از {lightingSegments.length})
            </h3>
            <p className="mt-1 text-xs text-text-secondary">
              فقط قطعاتی با نوع «تجهیزات روشنایی» در این فهرست‌اند.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 @sm/flasher-studio:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={selectAllSegments}
              className="min-h-11 min-w-11 flex-1 text-xs @sm/flasher-studio:flex-none"
            >
              انتخاب همه
            </Button>
            {hasDigitalAndAnalog && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => selectOnlyType(false)}
                  className="min-h-11 min-w-11 flex-1 text-xs @sm/flasher-studio:flex-none"
                >
                  فقط دیجیتال
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => selectOnlyType(true)}
                  className="min-h-11 min-w-11 flex-1 text-xs @sm/flasher-studio:flex-none"
                >
                  فقط دیمر آنالوگ
                </Button>
              </>
            )}
          </div>
        </div>

        <div className="grid min-w-0 grid-cols-1 gap-2 @sm/flasher-studio:grid-cols-2 @md/flasher-studio:grid-cols-3 @lg/flasher-studio:grid-cols-3 @2xl/flasher-studio:grid-cols-4 @4xl/flasher-studio:grid-cols-5 @2xl/flasher-studio:gap-2.5">
          {lightingSegments.map((seg) => {
            const isChecked = selectedSet.has(seg.id);
            const isAnalog = isAnalogOutputSegment(seg);

            return (
              <Checkbox
                key={seg.id}
                checked={isChecked}
                onCheckedChange={() => toggleSegmentSelection(seg.id)}
                aria-label={`انتخاب ${seg.title} برای رقص نور`}
                className={cn(
                  "flex min-h-11 w-full cursor-pointer items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 text-start transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3",
                  isChecked
                    ? "border-accent3/60 bg-accent3/10 text-text-primary"
                    : "border-border-color bg-bg-main/70 text-text-secondary hover:border-text-muted/50",
                )}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span className="min-w-0">
                    <span
                      className="block truncate text-xs font-semibold text-text-primary"
                      title={seg.title}
                    >
                      {seg.title}
                    </span>
                    <span
                      dir="ltr"
                      className="block font-mono text-[11px] tabular-nums text-text-muted"
                    >
                      {formatSegmentPinLabel(seg)}
                    </span>
                  </span>
                </span>

                <span className="shrink-0 rounded-md border border-border-color bg-card-bg-solid px-2 py-0.5 text-[10px] font-medium text-text-secondary">
                  {isAnalog ? "دیمر آنالوگ" : "دیجیتال"}
                </span>
              </Checkbox>
            );
          })}
        </div>
      </Card>

      {/* Step 2: Choose Effect Pattern */}
      <Card className="border-border-color bg-card-bg !gap-fluid-sm !p-fluid-md @2xl/flasher-studio:!p-fluid-lg">
        <div className="flex items-center gap-2">
          <Sparkles className="size-4 shrink-0 text-accent3" aria-hidden="true" />
          <h3 className="heading-item">انتخاب الگوی رقص نور</h3>
        </div>

        <div className="grid min-w-0 grid-cols-1 gap-2.5 @sm/flasher-studio:grid-cols-2 @md/flasher-studio:grid-cols-2 @lg/flasher-studio:grid-cols-3 @2xl/flasher-studio:grid-cols-4 @4xl/flasher-studio:gap-3">
          {FLASHER_EFFECT_META.map((effect) => {
            const isSelected = config.effectId === effect.id;

            return (
              <button
                key={effect.id}
                type="button"
                aria-pressed={isSelected}
                aria-label={`${effect.title}: ${effect.description}`}
                onClick={() => updateFlasherConfig({ effectId: effect.id })}
                className={cn(
                  "flex min-h-11 min-w-0 cursor-pointer flex-col items-start gap-1.5 rounded-xl border p-3 text-start transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3",
                  isSelected
                    ? "border-accent3 bg-accent3/12 ring-1 ring-accent3/30"
                    : "border-border-color bg-bg-main/70 hover:border-text-muted/50 hover:bg-card-hover-bg",
                )}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="text-xs font-bold text-text-primary">{effect.title}</span>
                  <span
                    className={cn(
                      "rounded-md px-1.5 py-0.5 text-[10px] font-medium",
                      isSelected
                        ? "bg-accent3 text-accent3-foreground"
                        : "bg-secondary text-text-secondary",
                    )}
                  >
                    {effect.badge}
                  </span>
                </div>
                <p className="text-[11px] leading-relaxed text-text-secondary">
                  {effect.description}
                </p>
              </button>
            );
          })}
        </div>
      </Card>

      {/* Step 3: Timing, Brightness Range & Stop Settings */}
      <Card className="border-border-color bg-card-bg !gap-fluid-sm !p-fluid-md @2xl/flasher-studio:!p-fluid-lg">
        <div className="space-y-2.5">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-semibold text-text-primary">سرعت تغییر الگو</span>
            <span dir="ltr" className="font-mono text-xs font-semibold tabular-nums text-accent3">
              {config.intervalMs} ms
            </span>
          </div>

          <DashboardSlider
            defaultVariant="bubble"
            min={MIN_FLASHER_INTERVAL_MS}
            max={MAX_FLASHER_INTERVAL_MS}
            step={10}
            value={config.intervalMs}
            onValueChange={(val) => updateFlasherConfig({ intervalMs: val })}
            label="سرعت رقص نور"
            format={(val) => `${val}ms`}
            unit="ms"
            aria-label="فاصله زمانی رقص نور (میلی‌ثانیه)"
            formatValueText={(val) => `${val} میلی‌ثانیه`}
          />

          <div className="flex flex-wrap items-center gap-1.5">
            {SPEED_PRESETS.map((preset) => (
              <button
                key={preset.intervalMs}
                type="button"
                aria-pressed={config.intervalMs === preset.intervalMs}
                onClick={() => updateFlasherConfig({ intervalMs: preset.intervalMs })}
                className={cn(
                  "min-h-11 min-w-11 cursor-pointer rounded-lg border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3",
                  config.intervalMs === preset.intervalMs
                    ? "border-accent3 bg-accent3 font-semibold text-accent3-foreground"
                    : "border-border-color bg-bg-main text-text-secondary hover:text-text-primary",
                )}
              >
                {preset.label} ({preset.intervalMs}ms)
              </button>
            ))}
          </div>
        </div>

        {hasAnalogSelected && (
          <div className="grid grid-cols-1 gap-fluid-sm border-t border-border-color/70 pt-fluid-sm @md/flasher-studio:grid-cols-2">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-text-primary">حداقل شدت نور</span>
                <span
                  dir="ltr"
                  className="font-mono font-semibold tabular-nums text-text-secondary"
                >
                  {config.minPercent}%
                </span>
              </div>
              <DashboardSlider
                defaultVariant="fluid"
                size="compact"
                min={0}
                max={95}
                step={5}
                value={config.minPercent}
                onValueChange={(val) => updateFlasherConfig({ minPercent: val })}
                label="حداقل"
                format={(val) => `${val}%`}
                unit="%"
                aria-label="حداقل درصد روشنایی افکت"
                formatValueText={(val) => `${val}% حداقل روشنایی`}
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-text-primary">حداکثر شدت نور</span>
                <span
                  dir="ltr"
                  className="font-mono font-semibold tabular-nums text-text-secondary"
                >
                  {config.maxPercent}%
                </span>
              </div>
              <DashboardSlider
                defaultVariant="fluid"
                size="compact"
                min={10}
                max={100}
                step={5}
                value={config.maxPercent}
                onValueChange={(val) => updateFlasherConfig({ maxPercent: val })}
                label="حداکثر"
                format={(val) => `${val}%`}
                unit="%"
                aria-label="حداکثر درصد روشنایی افکت"
                formatValueText={(val) => `${val}% حداکثر روشنایی`}
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-fluid-sm border-t border-border-color/70 pt-fluid-sm @md/flasher-studio:grid-cols-2">
          <div className="space-y-1.5">
            <Label
              htmlFor="flasher-duration-select"
              className="text-xs font-semibold text-text-primary"
            >
              مدت‌زمان اجرای خودکار
            </Label>
            <Select
              id="flasher-duration-select"
              value={config.durationSec}
              onChange={(event) =>
                updateFlasherConfig({ durationSec: Number.parseInt(event.target.value, 10) || 0 })
              }
              className="h-11 rounded-xl font-sans text-sm"
            >
              {DURATION_PRESETS.map((preset) => (
                <option key={preset.seconds} value={preset.seconds} className="bg-card-bg-solid">
                  {preset.label}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label
              htmlFor="flasher-stop-behavior"
              className="text-xs font-semibold text-text-primary"
            >
              وضعیت چراغ‌ها پس از توقف
            </Label>
            <Select
              id="flasher-stop-behavior"
              value={config.stopBehavior}
              onChange={(event) => {
                const value = event.target.value;

                const stopBehavior = STOP_BEHAVIOR_OPTIONS.find(
                  (option) => option.value === value,
                )?.value;

                if (stopBehavior) {
                  updateFlasherConfig({ stopBehavior });
                }
              }}
              className="h-11 rounded-xl font-sans text-sm"
            >
              {STOP_BEHAVIOR_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value} className="bg-card-bg-solid">
                  {opt.label}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </Card>

      <HardwareEffectPanel lightingSegments={lightingSegments} />
    </div>
  );
}
