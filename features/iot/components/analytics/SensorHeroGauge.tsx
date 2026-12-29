"use client";

import { memo, useMemo } from "react";
import { Gauge, GaugeText, GaugeTickFill, GaugeValue } from "@/components/gauge";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { AnalogDial } from "@/features/iot/components/analog-display/AnalogDial";
import { AnalogMeter } from "@/features/iot/components/analog-display/AnalogMeter";
import type { AnalogDisplay } from "@/features/iot/components/analog-display/resolveAnalogDisplay";
import { getSegmentIcon } from "@/features/iot/utils/icons";
import { cn } from "@/lib/utils";
import type { SensorFreshness } from "./sensorAnalytics";
import { createPersianDateTimeFormat } from "@/lib/localeFormat";
import {
  type DigitalAnalyticsSummary,
  formatDurationCompact,
  formatSensorNumber,
  type SensorProfile,
} from "./sensorKind";
import type { SensorThresholdState } from "./sensorThresholds";

export interface SensorHeroGaugeProps {
  sensorId: string;
  iconKey?: string;
  label: string;
  group: string;
  pin: number | string;
  display: AnalogDisplay;
  value: number | null;
  rawAdcValue: number | null;
  /** The user's browser-saved warning band, drawn as threshold marks. */
  thresholdMarks: readonly number[];
  freshness: SensorFreshness;
  thresholdState: SensorThresholdState;
  digitalSummary?: DigitalAnalyticsSummary | null;
  animationsEnabled: boolean;
}

const FRESHNESS_LABEL: Record<SensorFreshness["state"], string> = {
  live: "زنده",
  stale: "کند",
  frozen: "متوقف",
  empty: "بدون داده",
};

const THRESHOLD_LABEL: Record<SensorThresholdState, string> = {
  normal: "در محدوده",
  below: "زیر آستانه",
  above: "بالای آستانه",
  unset: "—",
};

const FRESHNESS_TONE: Record<SensorFreshness["state"], string> = {
  live: "border-success/35 bg-success/10 text-success",
  stale: "border-warning/35 bg-warning/10 text-warning",
  frozen: "border-destructive/35 bg-destructive/10 text-destructive",
  empty: "border-border-color bg-bg-main text-text-muted",
};

const TIME_FORMATTER = createPersianDateTimeFormat({ hour: "2-digit", minute: "2-digit" });

/**
 * Detail reading surface driven strictly by the segment's saved configuration and
 * live dashboard CSS tokens. Analog readings render through the same shared display
 * model as the dashboard card, so a sensor never changes unit or scale between views.
 */
export const SensorHeroGauge = memo(function SensorHeroGauge({
  sensorId,
  iconKey,
  label,
  group,
  pin,
  display,
  value,
  rawAdcValue,
  thresholdMarks,
  freshness,
  thresholdState,
  digitalSummary,
  animationsEnabled,
}: SensorHeroGaugeProps) {
  const dashboardReduced = useDashboardReducedMotion();
  const animate = animationsEnabled && !dashboardReduced;
  const Icon = getSegmentIcon(iconKey);
  const profile: SensorProfile = display.profile;
  const transition = useMemo(
    () => (animate ? { type: "spring" as const, visualDuration: 0.5, bounce: 0.08 } : undefined),
    [animate],
  );

  const dialDisplay = display;
  const thresholdAlarm = thresholdState === "above" || thresholdState === "below";
  const voltageValue = display.voltageText;

  const header = (
    <header className="flex min-w-0 flex-wrap items-center justify-between gap-2.5">
      <div className="flex min-w-0 items-center gap-2.5">
        <span
          aria-hidden="true"
          className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border-color bg-bg-main text-accent3"
        >
          <Icon className="size-4.5" strokeWidth={1.8} />
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <h2 className="heading-panel truncate">{label}</h2>
            <span className="shrink-0 rounded-md bg-bg-main px-1.5 py-0.5 text-nano font-medium text-text-secondary">
              {profile.kindLabel}
            </span>
          </div>
          <p className="truncate text-micro text-text-muted">
            {group} ·{" "}
            <bdi dir="ltr" className="font-sans tabular-nums">
              GPIO {pin}
            </bdi>
          </p>
        </div>
      </div>

      <span
        className={cn(
          "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-micro font-semibold",
          FRESHNESS_TONE[freshness.state],
        )}
      >
        <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
        {FRESHNESS_LABEL[freshness.state]}
      </span>
    </header>
  );

  if (profile.category === "digital") {
    const isActive = value !== null && value >= 0.5;
    const stateText = value === null ? "—" : isActive ? profile.activeLabel : profile.inactiveLabel;
    const duty = digitalSummary?.dutyCyclePercent ?? 0;
    const lastActivation = digitalSummary?.lastActivationAt
      ? TIME_FORMATTER.format(digitalSummary.lastActivationAt)
      : "—";

    return (
      <section
        aria-label={label}
        className="@container/sensor-gauge min-w-0 space-y-4 rounded-2xl border border-border-color bg-card-bg-solid p-4 @sm/sensor-gauge:p-5"
      >
        {header}

        <div className="grid items-center gap-5 @md/sensor-gauge:grid-cols-[auto_1fr]">
          <div className="mx-auto w-36 shrink-0" dir="ltr">
            <Gauge
              key={`${sensorId}-digital`}
              fit="content"
              value={duty}
              min={0}
              max={100}
              startAngle={0}
              endAngle={360}
              radius={62}
              padding={16}
              {...(transition !== undefined ? { transition } : {})}
              aria-hidden="true"
            >
              <GaugeTickFill
                count={32}
                length={7}
                litLength={11}
                width={2.6}
                color="var(--success)"
                dimColor="var(--muted)"
                cap="round"
              />
              <GaugeValue
                x={0}
                y={-4}
                fontSize={24}
                color="var(--foreground)"
                font="sans"
                weight="semibold"
                decimals={0}
              />
              <GaugeText x={0} y={16} fontSize={10} color="var(--text-muted)" font="sans">
                %
              </GaugeText>
            </Gauge>
          </div>

          <div className="grid grid-cols-2 gap-4 @sm/sensor-gauge:grid-cols-4">
            <div>
              <p className="text-micro text-text-muted">وضعیت</p>
              <p
                className={cn(
                  "mt-0.5 text-lg font-bold",
                  value === null
                    ? "text-text-muted"
                    : isActive
                      ? "text-success"
                      : "text-text-primary",
                )}
              >
                {stateText}
              </p>
            </div>
            <div>
              <p className="text-micro text-text-muted">فعال‌سازی</p>
              <p className="mt-0.5 text-sm font-semibold tabular-nums text-text-primary">
                {formatSensorNumber(digitalSummary?.activationCount ?? 0, 0)}
              </p>
            </div>
            <div>
              <p className="text-micro text-text-muted">زمان فعال</p>
              <p className="mt-0.5 text-sm font-semibold tabular-nums text-text-primary">
                {formatDurationCompact(digitalSummary?.activeDurationMs ?? 0)}
              </p>
            </div>
            <div>
              <p className="text-micro text-text-muted">آخرین رخداد</p>
              <p className="mt-0.5 text-sm font-semibold tabular-nums text-text-primary" dir="ltr">
                {lastActivation}
              </p>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const formattedReading = display.format(value);
  const hasReading = value !== null && Number.isFinite(value);
  const sampleSec = (profile.adcSampleIntervalMs / 1000).toFixed(
    profile.adcSampleIntervalMs % 1000 === 0 ? 0 : 1,
  );

  const metaGrid = (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs @sm/sensor-gauge:grid-cols-3">
      <div>
        <dt className="text-micro text-text-muted">بازه</dt>
        <dd className="mt-0.5 font-sans font-medium tabular-nums text-text-primary" dir="ltr">
          {display.spanText}
        </dd>
      </div>
      <div>
        <dt className="text-micro text-text-muted">دقت ADC</dt>
        <dd className="mt-0.5 font-sans font-medium tabular-nums text-text-primary" dir="ltr">
          {profile.resolution}-bit
        </dd>
      </div>
      <div>
        <dt className="text-micro text-text-muted">نمونه‌برداری</dt>
        <dd className="mt-0.5 font-sans font-medium tabular-nums text-text-primary" dir="ltr">
          {sampleSec}s
        </dd>
      </div>
      {voltageValue !== null && (
        <div>
          <dt className="text-micro text-text-muted">ولتاژ</dt>
          <dd className="mt-0.5 font-sans font-medium tabular-nums text-text-primary" dir="ltr">
            {voltageValue} V
          </dd>
        </div>
      )}
      {rawAdcValue !== null && (
        <div>
          <dt className="text-micro text-text-muted">ADC خام</dt>
          <dd className="mt-0.5 font-sans font-medium tabular-nums text-text-primary" dir="ltr">
            {Math.round(rawAdcValue)} / {profile.maxAdc}
          </dd>
        </div>
      )}
      {profile.highThreshold !== null && (
        <div>
          <dt className="text-micro text-text-muted">آستانه سخت‌افزار</dt>
          <dd className="mt-0.5 font-sans font-medium tabular-nums text-text-primary" dir="ltr">
            {formatSensorNumber(profile.lowThreshold ?? 0, profile.decimals)}–
            {formatSensorNumber(profile.highThreshold, profile.decimals)}
          </dd>
        </div>
      )}
      {thresholdState !== "unset" && (
        <div>
          <dt className="text-micro text-text-muted">هشدار</dt>
          <dd className="mt-0.5">
            <span
              className={cn(
                "inline-flex rounded-full px-2 py-0.5 text-micro font-medium",
                thresholdAlarm
                  ? "bg-warning/15 font-semibold text-warning"
                  : "bg-bg-main text-text-secondary",
              )}
            >
              {THRESHOLD_LABEL[thresholdState]}
            </span>
          </dd>
        </div>
      )}
    </dl>
  );

  if (display.displayMode === "text") {
    return (
      <section
        aria-label={label}
        className="@container/sensor-gauge min-w-0 space-y-4 rounded-2xl border border-border-color bg-card-bg-solid p-4 @sm/sensor-gauge:p-5"
      >
        {header}

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex items-baseline gap-1.5" dir="ltr">
            <span
              className={cn(
                "font-sans text-4xl font-bold tracking-tight tabular-nums",
                hasReading ? "text-text-primary" : "text-text-muted",
              )}
            >
              {formattedReading}
            </span>
            <span className="text-base font-medium text-text-secondary">{display.unit}</span>
          </div>
          {!hasReading && (
            <span className="text-micro font-medium text-text-muted">خوانش تازه‌ای نرسیده</span>
          )}
        </div>

        <div className="w-full space-y-1.5" dir="ltr">
          <AnalogMeter
            display={dialDisplay}
            value={value}
            thickness={14}
            animationsEnabled={animate}
          />
          <div className="flex justify-between font-sans text-nano tabular-nums text-text-muted">
            <span>{formatSensorNumber(display.min, display.decimals)}</span>
            <span>{formatSensorNumber(display.max, display.decimals)}</span>
          </div>
        </div>

        <div className="border-t border-border-color pt-3">{metaGrid}</div>
      </section>
    );
  }

  return (
    <section
      aria-label={label}
      className="@container/sensor-gauge min-w-0 space-y-4 rounded-2xl border border-border-color bg-card-bg-solid p-4 @sm/sensor-gauge:p-5"
    >
      {header}

      <div className="grid items-center gap-5 @md/sensor-gauge:grid-cols-[minmax(0,18rem)_1fr]">
        <div className="mx-auto w-full max-w-[16.5rem]">
          <AnalogDial
            key={`${sensorId}-${profile.kind}-${display.min}-${display.max}-${display.startAngle}-${display.endAngle}`}
            display={dialDisplay}
            value={value}
            size="lg"
            marks={thresholdMarks}
            animationsEnabled={animate}
            className="w-full"
          />
        </div>

        <div className="space-y-3 border-t border-border-color pt-3 @md/sensor-gauge:border-s @md/sensor-gauge:border-t-0 @md/sensor-gauge:ps-5 @md/sensor-gauge:pt-0">
          <p className="font-sans text-3xl font-bold tabular-nums text-text-primary" dir="ltr">
            {formattedReading}
            <span className="ms-1.5 text-sm font-medium text-text-secondary">{display.unit}</span>
          </p>
          {!hasReading && (
            <p className="text-micro font-medium text-text-muted">
              هنوز خوانشی برای این سنسور ثبت نشده است.
            </p>
          )}
          {metaGrid}
        </div>
      </div>
    </section>
  );
});
