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
  resolveGaugeToneColor,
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

const TIME_FORMATTER = new Intl.DateTimeFormat("fa-IR", { hour: "2-digit", minute: "2-digit" });

function resolveActiveZones(profile: SensorProfile, userZones: Zone[]): Zone[] {
  if (userZones.length > 0) return userZones;

  if (profile.analogRanges.length > 0) {
    const zones: Zone[] = [];
    for (let i = 0; i < profile.analogRanges.length; i += 1) {
      const range = profile.analogRanges[i];
      if (range.max <= profile.min || range.min >= profile.max) continue;
      zones.push({
        to: Math.min(profile.max, range.max),
        color: resolveGaugeToneColor(range.tone),
      });
    }
    if (zones.length > 0) return zones;
  }

  if (profile.kind === "lm35" && profile.gaugeCutoffs.length > 0) {
    const tones = ["var(--text-muted)", "var(--accent3)", "var(--warning)", "var(--destructive)"];
    const zones: Zone[] = profile.gaugeCutoffs
      .filter((c) => c > profile.min && c < profile.max)
      .map((cutoff, idx) => ({
        to: cutoff,
        color: tones[idx] ?? "var(--accent3)",
      }));
    zones.push({ to: profile.max, color: tones[zones.length] ?? "var(--success)" });
    return zones;
  }

  return [];
}

/**
 * Detail reading surface driven strictly by the segment's saved configuration and
 * live dashboard CSS tokens. Uses official `components/gauge` primitives.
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
  const transition = useMemo(
    () => (animate ? { type: "spring" as const, visualDuration: 0.5, bounce: 0.08 } : undefined),
    [animate],
  );

  const activeZones = useMemo(() => resolveActiveZones(profile, zones), [profile, zones]);
  const thresholdAlarm = thresholdState === "above" || thresholdState === "below";
  const activeColor =
    thresholdState === "above"
      ? "var(--destructive)"
      : thresholdState === "below"
        ? "var(--warning)"
        : "var(--accent3)";

  const voltageValue =
    rawAdcValue !== null && profile.maxAdc > 0
      ? ((Math.max(0, Math.min(profile.maxAdc, rawAdcValue)) / profile.maxAdc) * 3.3).toFixed(2)
      : null;

  const comparatorMarks = useMemo(() => {
    const marks: number[] = [];
    if (profile.lowThreshold !== null && profile.lowThreshold > profile.min) {
      marks.push(profile.lowThreshold);
    }
    if (profile.highThreshold !== null && profile.highThreshold < profile.max) {
      marks.push(profile.highThreshold);
    }
    return marks;
  }, [profile.highThreshold, profile.lowThreshold, profile.max, profile.min]);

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
            <h2 className="truncate text-sm font-semibold text-text-primary">{label}</h2>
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
              transition={transition}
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
                font="rounded"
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
              <p className="text-[11px] text-text-muted">وضعیت</p>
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
              <p className="text-[11px] text-text-muted">فعال‌سازی</p>
              <p className="mt-0.5 text-sm font-semibold tabular-nums text-text-primary">
                {formatSensorNumber(digitalSummary?.activationCount ?? 0, 0)}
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
              <p className="mt-0.5 text-sm font-semibold tabular-nums text-text-primary" dir="ltr">
                {lastActivation}
              </p>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const formattedReading = value === null ? "—" : formatSensorNumber(value, profile.decimals);
  const sampleSec = (profile.adcSampleIntervalMs / 1000).toFixed(
    profile.adcSampleIntervalMs % 1000 === 0 ? 0 : 1,
  );

  const metaGrid = (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs @sm/sensor-gauge:grid-cols-3">
      <div>
        <dt className="text-[11px] text-text-muted">بازه</dt>
        <dd className="mt-0.5 font-mono font-medium tabular-nums text-text-primary" dir="ltr">
          {formatSensorNumber(profile.min, profile.decimals)}–
          {formatSensorNumber(profile.max, profile.decimals)} {profile.unit}
        </dd>
      </div>
      <div>
        <dt className="text-[11px] text-text-muted">دقت ADC</dt>
        <dd className="mt-0.5 font-mono font-medium tabular-nums text-text-primary" dir="ltr">
          {profile.resolution}-bit
        </dd>
      </div>
      <div>
        <dt className="text-[11px] text-text-muted">نمونه‌برداری</dt>
        <dd className="mt-0.5 font-mono font-medium tabular-nums text-text-primary" dir="ltr">
          {sampleSec}s
        </dd>
      </div>
      {voltageValue !== null && (
        <div>
          <dt className="text-[11px] text-text-muted">ولتاژ</dt>
          <dd className="mt-0.5 font-mono font-medium tabular-nums text-text-primary" dir="ltr">
            {voltageValue} V
          </dd>
        </div>
      )}
      {profile.highThreshold !== null && (
        <div>
          <dt className="text-[11px] text-text-muted">آستانه سخت‌افزار</dt>
          <dd className="mt-0.5 font-mono font-medium tabular-nums text-text-primary" dir="ltr">
            {formatSensorNumber(profile.lowThreshold ?? 0, profile.decimals)}–
            {formatSensorNumber(profile.highThreshold, profile.decimals)}
          </dd>
        </div>
      )}
      {thresholdState !== "unset" && (
        <div>
          <dt className="text-[11px] text-text-muted">هشدار</dt>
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
      )}
    </dl>
  );

  // Mirror `displayMode === "text"` (and resistor linear scale).
  if (profile.displayMode === "text") {
    return (
      <section
        aria-label={label}
        className="@container/sensor-gauge min-w-0 space-y-4 rounded-2xl border border-border-color bg-card-bg-solid p-4 @sm/sensor-gauge:p-5"
      >
        {header}

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex items-baseline gap-1.5" dir="ltr">
            <span className="font-mono text-4xl font-bold tracking-tight tabular-nums text-text-primary">
              {formattedReading}
            </span>
            <span className="text-base font-medium text-text-secondary">{profile.unit}</span>
          </div>
          {rawAdcValue !== null && (
            <span className="font-mono text-xs tabular-nums text-text-muted" dir="ltr">
              {Math.round(rawAdcValue)} / {profile.maxAdc}
            </span>
          )}
        </div>

        <div className="w-full" dir="ltr">
          <LinearGauge
            key={sensorId}
            value={value ?? profile.min}
            min={profile.min}
            max={profile.max}
            length={360}
            padding={{ top: 14, right: 14, bottom: 26, left: 14 }}
            transition={transition}
            aria-hidden="true"
          >
            <GaugeTrack width={14} color="var(--muted)" cap="round" />
            {activeZones.length > 0 && (
              <GaugeZones zones={activeZones} width={6} offset={-14} gap={1.5} cap="round" />
            )}
            <GaugeArc width={14} color={activeColor} cap="round" />
            {comparatorMarks.length > 0 && (
              <GaugeMarks values={comparatorMarks} length={18} width={2.5} color="var(--warning)" />
            )}
            <GaugeDot radius={7} color="var(--foreground)" offset={0} />
            <GaugeTickLabels
              count={4}
              offset={-24}
              fontSize={10}
              color="var(--text-muted)"
              decimals={profile.decimals}
            />
          </LinearGauge>
        </div>

        <div className="border-t border-border-color pt-3">{metaGrid}</div>
      </section>
    );
  }

  // `displayMode === "gauge"`: exact segment angles, ticks, cutoffs, title & unit.
  const clampedValue = value ?? profile.min;
  const valueFontSize = profile.max >= 1000 ? 30 : 38;
  const labelDecimals = profile.max <= 10 ? 1 : 0;

  return (
    <section
      aria-label={label}
      className="@container/sensor-gauge min-w-0 space-y-4 rounded-2xl border border-border-color bg-card-bg-solid p-4 @sm/sensor-gauge:p-5"
    >
      {header}

      <div className="grid items-center gap-5 @md/sensor-gauge:grid-cols-[minmax(0,18rem)_1fr]">
        <div className="mx-auto w-full max-w-[16.5rem]" dir="ltr">
          <Gauge
            key={`${sensorId}-${profile.kind}-${profile.decimals}-${profile.gaugeStartAngle}-${profile.gaugeEndAngle}`}
            fit="content"
            value={clampedValue}
            min={profile.min}
            max={profile.max}
            startAngle={profile.gaugeStartAngle}
            endAngle={profile.gaugeEndAngle}
            radius={100}
            padding={46}
            transition={transition}
            aria-hidden="true"
          >
            {profile.kind === "ldr" ? (
              <>
                <GaugeTickFill
                  count={profile.gaugeTickCount}
                  length={8}
                  litLength={14}
                  width={3.2}
                  color={activeColor}
                  dimColor="var(--muted)"
                  cap="round"
                />
                {comparatorMarks.length > 0 && (
                  <GaugeMarks
                    values={comparatorMarks}
                    length={20}
                    width={2.5}
                    color="var(--warning)"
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
                <GaugeTrack width={13} color="var(--muted)" cap="round" />
                {activeZones.length > 0 && (
                  <GaugeZones
                    zones={activeZones}
                    width={6}
                    offset={-19}
                    gap={2}
                    cap="round"
                    opacity={0.95}
                  />
                )}
                <GaugeArc width={13} color={activeColor} cap="round" />
                {profile.gaugeTickCount > 0 && (
                  <GaugeTicks
                    count={Math.min(60, profile.gaugeTickCount)}
                    length={5.5}
                    width={1.3}
                    offset={activeZones.length > 0 ? -30 : -19}
                    color="var(--text-muted)"
                    opacity={0.5}
                  />
                )}
                <GaugeTickLabels
                  count={4}
                  offset={activeZones.length > 0 ? -43 : -33}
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
                  <GaugeDot radius={5.5} color="var(--foreground)" offset={0} />
                )}
              </>
            )}

            {profile.kind === "lm35" && profile.gaugeTitle && (
              <GaugeText x={0} y={-28} fontSize={11} color="var(--text-muted)" font="sans">
                {profile.gaugeTitle}
              </GaugeText>
            )}
            <GaugeValue
              x={0}
              y={-2}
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
          <p className="font-mono text-3xl font-bold tabular-nums text-text-primary" dir="ltr">
            {formattedReading}
            <span className="ms-1.5 text-sm font-medium text-text-secondary">{profile.unit}</span>
          </p>
          {metaGrid}
        </div>
      </div>
    </section>
  );
});
