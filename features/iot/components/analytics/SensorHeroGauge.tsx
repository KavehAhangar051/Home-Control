"use client";

import { memo, useMemo } from "react";
import {
  Gauge,
  GaugeArc,
  GaugeDot,
  GaugeMarks,
  GaugeNeedle,
  GaugeText,
  GaugeTickFill,
  GaugeTickLabels,
  GaugeTicks,
  GaugeTrack,
  GaugeValue,
  GaugeZones,
  LinearGauge,
  type Zone,
} from "@/components/gauge";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { getSegmentIcon } from "@/features/iot/utils/icons";
import { cn } from "@/lib/utils";
import type { SensorFreshness } from "./sensorAnalytics";
import {
  type DigitalAnalyticsSummary,
  formatDurationCompact,
  formatSensorNumber,
  getSensorPalette,
  type SensorProfile,
} from "./sensorKind";
import type { SensorThresholdState } from "./sensorThresholds";

export interface SensorHeroGaugeProps {
  sensorId: string;
  iconKey?: string;
  label: string;
  group: string;
  pin: number | string;
  profile: SensorProfile;
  value: number | null;
  rawAdcValue: number | null;
  zones: Zone[];
  freshness: SensorFreshness;
  thresholdState: SensorThresholdState;
  digitalSummary?: DigitalAnalyticsSummary | null;
  isDark: boolean;
  animationsEnabled: boolean;
}

const FRESHNESS_LABEL: Record<SensorFreshness["state"], string> = {
  live: "زنده",
  stale: "کند",
  frozen: "متوقف",
  empty: "بدون داده",
};

const THRESHOLD_LABEL: Record<SensorThresholdState, string> = {
  normal: "در محدوده مجاز",
  below: "کمتر از آستانه",
  above: "بیشتر از آستانه",
  unset: "بدون آستانه",
};

const FRESHNESS_TONE: Record<SensorFreshness["state"], string> = {
  live: "border-success/35 bg-success/10 text-success",
  stale: "border-warning/35 bg-warning/10 text-warning",
  frozen: "border-destructive/35 bg-destructive/10 text-destructive",
  empty: "border-border-color bg-bg-main text-text-muted",
};

const TIME_FORMATTER = new Intl.DateTimeFormat("fa-IR", { hour: "2-digit", minute: "2-digit" });

/**
 * Hero reading surface built with official Gauge UI Studio compositions.
 * Angles follow Gauge UI's coordinate convention (0° = 6 o'clock, clockwise),
 * so `40° → 320°` produces a balanced bottom-open instrument dial.
 */
export const SensorHeroGauge = memo(function SensorHeroGauge({
  sensorId,
  iconKey,
  label,
  group,
  pin,
  profile,
  value,
  rawAdcValue,
  zones,
  freshness,
  thresholdState,
  digitalSummary,
  isDark,
  animationsEnabled,
}: SensorHeroGaugeProps) {
  const dashboardReduced = useDashboardReducedMotion();
  const animate = animationsEnabled && !dashboardReduced;
  const Icon = getSegmentIcon(iconKey);
  const transition = useMemo(
    () => (animate ? { type: "spring" as const, visualDuration: 0.55, bounce: 0.08 } : undefined),
    [animate],
  );

  const palette = getSensorPalette(profile.kind);
  const baseColor = isDark ? palette.dark : palette.light;
  const thresholdAlarm = thresholdState === "above" || thresholdState === "below";
  const activeColor =
    thresholdState === "above"
      ? "var(--destructive)"
      : thresholdState === "below"
        ? "var(--warning)"
        : baseColor;

  const voltageValue =
    rawAdcValue !== null && profile.maxAdc > 0
      ? ((Math.max(0, Math.min(profile.maxAdc, rawAdcValue)) / profile.maxAdc) * 3.3).toFixed(2)
      : null;

  const percentValue =
    rawAdcValue !== null && profile.maxAdc > 0
      ? Math.round((Math.max(0, Math.min(profile.maxAdc, rawAdcValue)) / profile.maxAdc) * 100)
      : null;

  const header = (
    <header className="flex min-w-0 flex-wrap items-center justify-between gap-2.5">
      <div className="flex min-w-0 items-center gap-2.5">
        <span
          aria-hidden="true"
          className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border-color bg-bg-main text-text-primary"
          style={{ color: baseColor }}
        >
          <Icon className="size-4.5" strokeWidth={1.8} />
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <h2 className="truncate text-sm font-semibold text-text-primary" title={label}>
              {label}
            </h2>
            <span className="shrink-0 rounded-md bg-bg-main px-1.5 py-0.5 text-[10px] font-medium text-text-secondary">
              {profile.kindLabel}
            </span>
          </div>
          <p className="truncate text-[11px] text-text-muted">
            {group} ·{" "}
            <bdi dir="ltr" className="font-mono tabular-nums">
              GPIO {pin}
            </bdi>
          </p>
        </div>
      </div>

      <span
        className={cn(
          "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
          FRESHNESS_TONE[freshness.state],
        )}
      >
        <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
        {FRESHNESS_LABEL[freshness.state]}
      </span>
    </header>
  );

  // Digital inputs: circular Gauge UI TickFill duty-cycle dial + crisp status column.
  if (profile.category === "digital") {
    const isActive = value !== null && value >= 0.5;
    const stateText =
      value === null ? "بدون داده" : isActive ? profile.activeLabel : profile.inactiveLabel;
    const duty = digitalSummary?.dutyCyclePercent ?? 0;
    const lastActivation = digitalSummary?.lastActivationAt
      ? TIME_FORMATTER.format(digitalSummary.lastActivationAt)
      : "—";

    return (
      <section
        aria-label={`وضعیت ${label}`}
        className="@container/sensor-gauge min-w-0 space-y-4 rounded-2xl border border-border-color bg-card-bg-solid p-4 @sm/sensor-gauge:p-5"
      >
        {header}

        <div className="grid items-center gap-5 @md/sensor-gauge:grid-cols-[auto_1fr]">
          <div
            role="img"
            aria-label={`درصد زمان فعال ${label}: ${duty} درصد`}
            className="mx-auto w-36 shrink-0"
            dir="ltr"
          >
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
              transition={transition}
              aria-hidden="true"
            >
              <GaugeTickFill
                count={32}
                length={7}
                litLength={11}
                width={2.6}
                offset={0}
                color={baseColor}
                dimColor="var(--muted)"
                cap="round"
              />
              <GaugeValue
                x={0}
                y={-4}
                fontSize={24}
                color="var(--foreground)"
                font="rounded"
                weight="semibold"
                decimals={0}
              />
              <GaugeText
                x={0}
                y={16}
                fontSize={10}
                color="var(--text-muted)"
                font="sans"
                weight="medium"
              >
                % فعال
              </GaugeText>
            </Gauge>
          </div>

          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className={cn(
                  "flex size-11 shrink-0 items-center justify-center rounded-xl border",
                  value === null
                    ? "border-border-color bg-bg-main text-text-muted"
                    : isActive
                      ? "border-success/50 bg-success/15 text-success"
                      : "border-border-color bg-bg-main text-text-secondary",
                )}
              >
                <Icon className="size-5" strokeWidth={1.8} />
              </span>
              <div className="min-w-0">
                <p className="text-[11px] text-text-muted">وضعیت لحظه‌ای</p>
                <p
                  className={cn(
                    "text-xl font-bold leading-tight",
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
            </div>

            <div className="grid grid-cols-3 gap-3 border-t border-border-color pt-3 text-start">
              <div>
                <p className="text-[11px] text-text-muted">فعال‌سازی</p>
                <p className="mt-0.5 text-sm font-semibold tabular-nums text-text-primary">
                  {formatSensorNumber(digitalSummary?.activationCount ?? 0, 0)} بار
                </p>
              </div>
              <div>
                <p className="text-[11px] text-text-muted">زمان فعال</p>
                <p className="mt-0.5 text-sm font-semibold tabular-nums text-text-primary">
                  {formatDurationCompact(digitalSummary?.activeDurationMs ?? 0)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-text-muted">آخرین رخداد</p>
                <p
                  className="mt-0.5 text-sm font-semibold tabular-nums text-text-primary"
                  dir="ltr"
                >
                  {lastActivation}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const formattedReading = value === null ? "—" : formatSensorNumber(value, profile.decimals);
  const ariaValue = value === null ? "بدون مقدار" : `${formattedReading} ${profile.unit}`;
  const gaugeSummary = `${label} (${profile.kindLabel}): ${ariaValue}. بازه ${formatSensorNumber(profile.min, profile.decimals)} تا ${formatSensorNumber(profile.max, profile.decimals)} ${profile.unit}. ${THRESHOLD_LABEL[thresholdState]}. وضعیت داده: ${FRESHNESS_LABEL[freshness.state]}.`;

  // Resistor / Potentiometer: Studio LinearGauge ruler bar with tick fill & marks.
  if (profile.kind === "resistor") {
    const pct = value ?? 0;

    return (
      <section
        aria-label={`خوانش ${label}`}
        className="@container/sensor-gauge min-w-0 space-y-4 rounded-2xl border border-border-color bg-card-bg-solid p-4 @sm/sensor-gauge:p-5"
      >
        {header}

        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex items-baseline gap-1.5" dir="ltr">
            <span className="font-mono text-4xl font-bold tracking-tight tabular-nums text-text-primary">
              {formattedReading}
            </span>
            <span className="text-base font-medium text-text-secondary">%</span>
          </div>

          <div
            className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums text-text-secondary"
            dir="ltr"
          >
            {rawAdcValue !== null && (
              <span>
                {Math.round(rawAdcValue)} / {profile.maxAdc} ADC
              </span>
            )}
            {voltageValue !== null && (
              <span className="rounded-md bg-bg-main px-2 py-0.5 text-text-primary">
                {voltageValue} V
              </span>
            )}
          </div>
        </div>

        <div role="img" aria-label={gaugeSummary} className="w-full" dir="ltr">
          <LinearGauge
            key={sensorId}
            value={pct}
            min={0}
            max={100}
            length={320}
            padding={{ top: 18, right: 16, bottom: 30, left: 16 }}
            transition={transition}
            aria-hidden="true"
          >
            <GaugeTrack width={14} color="var(--muted)" cap="round" />
            <GaugeArc width={14} color={activeColor} cap="round" />
            <GaugeMarks values={[25, 50, 75]} length={16} width={2} color="var(--card-bg-solid)" />
            <GaugeDot radius={8} color="var(--foreground)" offset={0} />
            <GaugeTickFill
              count={20}
              length={5}
              litLength={9}
              width={2}
              offset={-18}
              color={activeColor}
              dimColor="var(--border-color)"
            />
            <GaugeTickLabels
              count={4}
              offset={-30}
              fontSize={10}
              color="var(--text-muted)"
              format={(v) => `${Math.round(v)}%`}
            />
          </LinearGauge>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-color pt-3 text-[11px] text-text-muted">
          <span>مقیاس نسبی مقاومت روی مرجع ۳.۳ ولت ESP32</span>
          <span
            className={cn(
              "rounded-full px-2.5 py-0.5",
              thresholdAlarm
                ? "bg-warning/15 font-semibold text-warning"
                : "bg-bg-main font-medium text-text-secondary",
            )}
          >
            {THRESHOLD_LABEL[thresholdState]}
          </span>
        </div>
      </section>
    );
  }

  // Analog dials (LM35, LDR, Raw ADC): sweeping 280° Studio dial (40° → 320°, open at 6 o'clock).
  const clampedValue = value ?? profile.min;
  const valueFontSize = profile.max >= 1000 ? 30 : 38;
  const labelDecimals = profile.max <= 10 ? 1 : 0;
  const cutoffMarks = zones.slice(0, -1).map((z) => z.to);

  return (
    <section
      aria-label={`خوانش سنسور ${label}`}
      className="@container/sensor-gauge min-w-0 space-y-3 rounded-2xl border border-border-color bg-card-bg-solid p-4 @sm/sensor-gauge:p-5"
    >
      {header}

      <div className="grid items-center gap-4 @md/sensor-gauge:grid-cols-[minmax(0,18rem)_1fr]">
        <div
          role="img"
          aria-label={gaugeSummary}
          className="mx-auto w-full max-w-[16.5rem]"
          dir="ltr"
        >
          <Gauge
            key={`${sensorId}-${profile.kind}-${profile.decimals}`}
            fit="content"
            value={clampedValue}
            min={profile.min}
            max={profile.max}
            startAngle={profile.kind === "ldr" ? 45 : 40}
            endAngle={profile.kind === "ldr" ? 315 : 320}
            radius={100}
            padding={46}
            transition={transition}
            aria-hidden="true"
          >
            {profile.kind === "ldr" ? (
              <>
                <GaugeTickFill
                  count={36}
                  length={8}
                  litLength={14}
                  width={3.2}
                  offset={0}
                  color={activeColor}
                  dimColor="var(--muted)"
                  cap="round"
                />
                {cutoffMarks.length > 0 && (
                  <GaugeMarks
                    values={cutoffMarks}
                    length={20}
                    width={2.5}
                    color="var(--warning)"
                    offset={0}
                  />
                )}
                <GaugeTickLabels
                  count={4}
                  offset={-28}
                  fontSize={9.5}
                  color="var(--text-muted)"
                  decimals={labelDecimals}
                />
              </>
            ) : (
              <>
                <GaugeTrack width={13} color="var(--muted)" opacity={1} cap="round" />
                {zones.length > 0 && (
                  <GaugeZones
                    zones={zones}
                    width={6}
                    offset={-19}
                    gap={2}
                    cap="round"
                    opacity={0.95}
                  />
                )}
                <GaugeArc width={13} color={activeColor} opacity={1} cap="round" />
                <GaugeTicks
                  count={profile.kind === "lm35" ? 24 : 16}
                  length={5.5}
                  width={1.3}
                  offset={zones.length > 0 ? -30 : -19}
                  color="var(--text-muted)"
                  opacity={0.5}
                />
                <GaugeTickLabels
                  count={4}
                  offset={zones.length > 0 ? -43 : -33}
                  fontSize={9.5}
                  color="var(--text-muted)"
                  decimals={labelDecimals}
                />
                {profile.kind === "lm35" ? (
                  <GaugeNeedle
                    style="pointer"
                    length={0.78}
                    width={5}
                    tail={18}
                    gap={34}
                    color={activeColor}
                  />
                ) : (
                  <GaugeDot radius={5.5} color="var(--foreground)" opacity={1} offset={0} />
                )}
              </>
            )}

            <GaugeValue
              x={0}
              y={-4}
              fontSize={valueFontSize}
              color="var(--foreground)"
              font="rounded"
              weight="semibold"
              decimals={profile.decimals}
            />
            <GaugeText
              x={0}
              y={22}
              fontSize={13}
              color="var(--text-secondary)"
              font="sans"
              weight="medium"
            >
              {profile.unit}
            </GaugeText>
          </Gauge>
        </div>

        <div className="space-y-3 border-t border-border-color pt-3 @md/sensor-gauge:border-s @md/sensor-gauge:border-t-0 @md/sensor-gauge:ps-5 @md/sensor-gauge:pt-0">
          <div>
            <p className="text-[11px] text-text-muted">مقدار فعلی</p>
            <p className="mt-0.5 flex items-baseline gap-1.5" dir="ltr">
              <span className="font-mono text-2xl font-bold tabular-nums text-text-primary">
                {formattedReading}
              </span>
              <span className="text-sm font-medium text-text-secondary">{profile.unit}</span>
            </p>
          </div>

          <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
            <div>
              <dt className="text-[11px] text-text-muted">بازه نمایش</dt>
              <dd className="mt-0.5 font-mono font-medium tabular-nums text-text-primary" dir="ltr">
                {formatSensorNumber(profile.min, profile.decimals)} –{" "}
                {formatSensorNumber(profile.max, profile.decimals)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-text-muted">وضعیت آستانه</dt>
              <dd className="mt-0.5">
                <span
                  className={cn(
                    "inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium",
                    thresholdAlarm
                      ? "bg-warning/15 font-semibold text-warning"
                      : "bg-bg-main text-text-secondary",
                  )}
                >
                  {THRESHOLD_LABEL[thresholdState]}
                </span>
              </dd>
            </div>
            {voltageValue !== null && (
              <div>
                <dt className="text-[11px] text-text-muted">ولتاژ تقریبی</dt>
                <dd
                  className="mt-0.5 font-mono font-medium tabular-nums text-text-primary"
                  dir="ltr"
                >
                  {voltageValue} V
                </dd>
              </div>
            )}
            {percentValue !== null && (
              <div>
                <dt className="text-[11px] text-text-muted">نسبت از کل ADC</dt>
                <dd
                  className="mt-0.5 font-mono font-medium tabular-nums text-text-primary"
                  dir="ltr"
                >
                  {percentValue}%
                </dd>
              </div>
            )}
          </dl>

          {profile.kind === "ldr" && !profile.isCalibratedLdr && (
            <p className="rounded-lg bg-bg-main px-2.5 py-1.5 text-[11px] leading-5 text-text-secondary">
              برای نمایش برحسب لوکس (lx)، این سنسور را از تنظیمات ماژول کالیبره کن.
            </p>
          )}
        </div>
      </div>
    </section>
  );
});
