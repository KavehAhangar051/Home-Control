"use client";

import { memo } from "react";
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
  below: "کمتر از حد",
  above: "بیشتر از حد",
  unset: "بدون آستانه",
};

const FRESHNESS_TONE: Record<SensorFreshness["state"], string> = {
  live: "border-success/30 bg-success/10 text-success",
  stale: "border-warning/30 bg-warning/10 text-warning",
  frozen: "border-destructive/30 bg-destructive/10 text-destructive",
  empty: "border-border-color bg-bg-main text-text-muted",
};

const TIME_FORMATTER = new Intl.DateTimeFormat("fa-IR", { hour: "2-digit", minute: "2-digit" });

/**
 * Type-aware hero reading surface powered by Gauge UI.
 * Matches visual encoding to the configured hardware kind (LM35 zone dial, LDR tick-fill
 * illuminance meter, resistor linear bar, raw ADC arc, or digital state & duty cycle)
 * while pairing color with redundant text and icon cues (colorblind-friendly).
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
  animationsEnabled,
}: SensorHeroGaugeProps) {
  const dashboardReduced = useDashboardReducedMotion();
  const animate = animationsEnabled && !dashboardReduced;
  const Icon = getSegmentIcon(iconKey);
  const transition = animate
    ? { type: "spring" as const, visualDuration: 0.55, bounce: 0.08 }
    : undefined;
  const thresholdAlarm = thresholdState === "above" || thresholdState === "below";

  const voltageText =
    rawAdcValue !== null && profile.maxAdc > 0
      ? `${((Math.max(0, Math.min(profile.maxAdc, rawAdcValue)) / profile.maxAdc) * 3.3).toFixed(2)} V`
      : null;

  const percentText =
    rawAdcValue !== null && profile.maxAdc > 0
      ? `${Math.round((Math.max(0, Math.min(profile.maxAdc, rawAdcValue)) / profile.maxAdc) * 100)}%`
      : null;

  const header = (
    <header className="flex min-w-0 flex-wrap items-center gap-2 @sm/sensor-gauge:flex-nowrap">
      <span
        aria-hidden="true"
        className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-accent3/10 text-accent3"
      >
        <Icon className="size-4" strokeWidth={1.75} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <p className="truncate text-sm font-semibold text-text-primary" title={label}>
            {label}
          </p>
          <span className="shrink-0 rounded-md border border-border-color bg-bg-main px-1.5 py-0.5 text-[10px] font-medium text-text-secondary">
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
      <span
        className={cn(
          "inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold",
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
    const stateText =
      value === null ? "بدون داده" : isActive ? profile.activeLabel : profile.inactiveLabel;
    const duty = digitalSummary?.dutyCyclePercent ?? 0;
    const lastActivation = digitalSummary?.lastActivationAt
      ? TIME_FORMATTER.format(digitalSummary.lastActivationAt)
      : "—";

    return (
      <section
        aria-label={`وضعیت ${label}`}
        className="@container/sensor-gauge relative min-w-0 space-y-3 overflow-hidden rounded-2xl border border-border-color bg-card-bg-solid p-3 @sm/sensor-gauge:p-4"
      >
        {header}

        <div className="flex flex-col items-center justify-between gap-3 rounded-xl border border-border-color/70 bg-bg-main/60 px-4 py-4 @sm/sensor-gauge:flex-row">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className={cn(
                "flex size-12 shrink-0 items-center justify-center rounded-2xl border transition-colors",
                value === null
                  ? "border-border-color bg-card-bg text-text-muted"
                  : isActive
                    ? "border-success/50 bg-success/15 text-success"
                    : "border-border-color bg-card-bg text-text-secondary",
              )}
            >
              <Icon className="size-6" strokeWidth={1.75} />
            </span>
            <div>
              <p className="text-[11px] text-text-muted">وضعیت فعلی</p>
              <p
                className={cn(
                  "text-lg font-bold",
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

          <div className="grid grid-cols-2 gap-3 text-center @sm/sensor-gauge:text-start">
            <div>
              <p className="text-[11px] text-text-muted">دفعات فعال‌سازی</p>
              <p className="text-sm font-semibold tabular-nums text-text-primary">
                {formatSensorNumber(digitalSummary?.activationCount ?? 0, 0)} بار
              </p>
            </div>
            <div>
              <p className="text-[11px] text-text-muted">آخرین فعال‌سازی</p>
              <p className="text-sm font-semibold tabular-nums text-text-primary" dir="ltr">
                {lastActivation}
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-text-secondary">
            <span>درصد زمان فعال در بازه</span>
            <span className="font-mono font-semibold tabular-nums text-text-primary" dir="ltr">
              {formatSensorNumber(duty, 0)}%
              {digitalSummary ? ` (${formatDurationCompact(digitalSummary.activeDurationMs)})` : ""}
            </span>
          </div>
          <div role="img" aria-label={`درصد فعال بودن ${label}: ${duty} درصد`} className="w-full">
            <LinearGauge
              value={duty}
              min={0}
              max={100}
              length={280}
              padding={{ top: 10, right: 8, bottom: 18, left: 8 }}
              transition={transition}
              aria-hidden="true"
            >
              <GaugeTrack width={10} color="var(--muted)" cap="round" />
              <GaugeArc width={10} color="var(--success)" cap="round" />
              <GaugeMarks
                values={[25, 50, 75]}
                length={12}
                width={1.5}
                color="var(--card-bg-solid)"
              />
              <GaugeTickLabels
                count={4}
                offset={-14}
                fontSize={10}
                color="var(--text-muted)"
                format={(v) => `${Math.round(v)}%`}
              />
            </LinearGauge>
          </div>
        </div>
      </section>
    );
  }

  const ariaValue =
    value === null
      ? "بدون مقدار"
      : `${formatSensorNumber(value, profile.decimals)} ${profile.unit}`;
  const gaugeSummary = `${label} (${profile.kindLabel}): ${ariaValue}. بازه ${formatSensorNumber(profile.min, profile.decimals)} تا ${formatSensorNumber(profile.max, profile.decimals)} ${profile.unit}. ${THRESHOLD_LABEL[thresholdState]}. وضعیت داده: ${FRESHNESS_LABEL[freshness.state]}.`;

  if (profile.kind === "resistor") {
    const pct = value ?? 0;
    return (
      <section
        aria-label={`خوانش ${label}`}
        className="@container/sensor-gauge relative min-w-0 space-y-3 overflow-hidden rounded-2xl border border-border-color bg-card-bg-solid p-3 @sm/sensor-gauge:p-4"
      >
        {header}

        <div className="flex flex-wrap items-baseline justify-between gap-2 px-1">
          <div className="flex items-baseline gap-1.5" dir="ltr">
            <span className="font-mono text-3xl font-bold tabular-nums text-text-primary">
              {value === null ? "—" : formatSensorNumber(pct, 0)}
            </span>
            <span className="text-sm font-medium text-text-secondary">%</span>
          </div>
          <div
            className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-text-muted"
            dir="ltr"
          >
            {rawAdcValue !== null && (
              <span>
                {Math.round(rawAdcValue)} / {profile.maxAdc} ADC
              </span>
            )}
            {voltageText && <span className="rounded bg-bg-main px-1.5 py-0.5">{voltageText}</span>}
          </div>
        </div>

        <div role="img" aria-label={gaugeSummary} className="w-full px-1">
          <LinearGauge
            key={sensorId}
            value={pct}
            min={0}
            max={100}
            length={280}
            padding={{ top: 14, right: 10, bottom: 24, left: 10 }}
            transition={transition}
            aria-hidden="true"
          >
            <GaugeTrack width={14} color="var(--muted)" cap="round" />
            <GaugeArc width={14} color="var(--accent3)" cap="round" />
            <GaugeTickFill
              count={20}
              length={6}
              litLength={10}
              width={2}
              offset={-16}
              color="var(--accent3)"
              dimColor="var(--border-color)"
            />
            <GaugeMarks values={[25, 50, 75]} length={16} width={2} color="var(--card-bg-solid)" />
            <GaugeTickLabels
              count={4}
              offset={-28}
              fontSize={10}
              color="var(--text-muted)"
              format={(v) => `${Math.round(v)}%`}
            />
          </LinearGauge>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-text-muted">
          <span>توزیع نسبی مقاومت / ولتاژ مرجع ۳.۳ ولت</span>
          <span
            className={cn(
              "rounded-full px-2 py-0.5",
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

  const clampedValue = value ?? profile.min;
  const activeColor =
    thresholdState === "above"
      ? "var(--destructive)"
      : thresholdState === "below"
        ? "var(--warning)"
        : "var(--accent3)";

  return (
    <section
      aria-label={`خوانش سنسور ${label}`}
      className="@container/sensor-gauge relative min-w-0 overflow-hidden rounded-2xl border border-border-color bg-card-bg-solid p-3 @sm/sensor-gauge:p-4"
    >
      {header}

      <div
        role="img"
        aria-label={gaugeSummary}
        className="mx-auto mt-1 w-full min-w-0 max-w-[18rem]"
      >
        <Gauge
          key={`${sensorId}-${profile.kind}-${profile.decimals}`}
          fit="content"
          aria-hidden="true"
          value={clampedValue}
          min={profile.min}
          max={profile.max}
          startAngle={200}
          endAngle={340}
          radius={100}
          padding={36}
          transition={transition}
        >
          <GaugeTrack width={10} color="var(--muted)" opacity={1} cap="round" />
          {zones.length > 0 ? (
            <GaugeZones zones={zones} width={5} offset={-16} gap={1.5} cap="butt" opacity={0.95} />
          ) : null}

          {profile.kind === "ldr" ? (
            <GaugeTickFill
              count={28}
              length={6}
              litLength={11}
              width={2.5}
              offset={0}
              color={activeColor}
              dimColor="var(--muted)"
              cap="round"
            />
          ) : (
            <>
              <GaugeArc width={10} color={activeColor} opacity={1} cap="round" />
              <GaugeTicks
                count={10}
                length={5}
                width={1.25}
                offset={-24}
                color="var(--text-muted)"
                opacity={0.55}
              />
            </>
          )}

          {profile.kind === "lm35" ? (
            <GaugeNeedle length={72} width={2.5} color={activeColor} />
          ) : (
            <GaugeDot radius={4.5} color={activeColor} opacity={1} offset={-16} />
          )}

          <GaugeValue
            x={0}
            y={-2}
            fontSize={profile.max >= 1000 ? 40 : 48}
            color="var(--foreground)"
            font="rounded"
            weight="semibold"
            decimals={profile.decimals}
          />
          <GaugeText
            x={0}
            y={25}
            fontSize={16}
            color="var(--text-secondary)"
            font="sans"
            weight="medium"
            className="[direction:ltr]"
          >
            {profile.unit}
          </GaugeText>
        </Gauge>
      </div>

      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-[11px] text-text-muted">
        <span className="flex flex-wrap items-center gap-2 tabular-nums" dir="ltr">
          <span>
            {formatSensorNumber(profile.min, profile.decimals)} —{" "}
            {formatSensorNumber(profile.max, profile.decimals)} {profile.unit}
          </span>
          {profile.kind === "analog_raw" && voltageText && (
            <span className="rounded bg-bg-main px-1.5 py-0.5 font-mono text-text-secondary">
              {voltageText} · {percentText}
            </span>
          )}
          {profile.kind === "ldr" && !profile.isCalibratedLdr && (
            <span className="rounded bg-bg-main px-1.5 py-0.5 text-text-secondary" dir="rtl">
              بدون کالیبراسیون لوکس
            </span>
          )}
        </span>
        <span
          className={cn(
            "rounded-full px-2 py-0.5",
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
});
