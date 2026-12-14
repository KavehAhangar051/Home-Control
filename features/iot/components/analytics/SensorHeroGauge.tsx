"use client";

import { memo } from "react";
import { useReducedMotion } from "motion/react";
import {
  Gauge,
  GaugeArc,
  GaugeDot,
  GaugeText,
  GaugeTrack,
  GaugeValue,
  GaugeZones,
  type Zone,
} from "@/components/gauge";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { getSegmentIcon } from "@/features/iot/utils/icons";
import type { SensorFreshness } from "./sensorAnalytics";
import type { SensorThresholdState } from "./sensorThresholds";

export interface SensorHeroGaugeProps {
  sensorId: string;
  iconKey?: string;
  label: string;
  group: string;
  pin: number | string;
  value: number | null;
  unit: string;
  min: number;
  max: number;
  decimals: number;
  zones: Zone[];
  freshness: SensorFreshness;
  thresholdState: SensorThresholdState;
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
  live: "border-emerald-500/30 bg-emerald-500/10 text-emerald-600",
  stale: "border-amber-500/30 bg-amber-500/10 text-amber-600",
  frozen: "border-destructive/30 bg-destructive/10 text-destructive",
  empty: "border-border-color bg-bg-main text-text-muted",
};

const GAUGE_ARIA_FORMATTERS: readonly Intl.NumberFormat[] = [
  new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 0 }),
  new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 1 }),
  new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 2 }),
  new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 3 }),
];

/**
 * The mobile-first reading surface: one gauge that carries the live value, the
 * unit, the sensor identity and its state, so the first screen answers
 * "how much is it right now" without a scroll.
 */
export const SensorHeroGauge = memo(function SensorHeroGauge({
  sensorId,
  iconKey,
  label,
  group,
  pin,
  value,
  unit,
  min,
  max,
  decimals,
  zones,
  freshness,
  thresholdState,
  animationsEnabled,
}: SensorHeroGaugeProps) {
  const dashboardReduced = useDashboardReducedMotion();
  const systemReduced = useReducedMotion();
  const animate = animationsEnabled && !dashboardReduced && systemReduced !== true;
  const thresholdAlarm = thresholdState === "above" || thresholdState === "below";
  const Icon = getSegmentIcon(iconKey);
  const formatter = GAUGE_ARIA_FORMATTERS[Math.min(3, Math.max(0, Math.round(decimals)))];
  const ariaValue = value === null ? "بدون مقدار" : `${formatter.format(value)} ${unit}`;
  const gaugeSummary = `${label}: ${ariaValue}. بازه نمایش ${formatter.format(min)} تا ${formatter.format(max)} ${unit}. ${THRESHOLD_LABEL[thresholdState]}. وضعیت داده: ${FRESHNESS_LABEL[freshness.state]}.`;

  return (
    <section
      aria-label={`خوانش سنسور ${label}`}
      className="@container/sensor-gauge relative min-w-0 overflow-hidden rounded-2xl border border-border-color bg-card-bg-solid p-3 @sm/sensor-gauge:p-4"
    >
      <header className="flex min-w-0 flex-wrap items-center gap-2 @sm/sensor-gauge:flex-nowrap">
        <span
          aria-hidden="true"
          className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-accent3/10 text-accent3"
        >
          <Icon className="size-4" strokeWidth={1.75} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-text-primary" title={label}>
            {label}
          </p>
          <p className="truncate text-[11px] text-text-muted">
            {group} ·{" "}
            <bdi dir="ltr" className="font-mono tabular-nums">
              GPIO {pin}
            </bdi>
          </p>
        </div>
        <span
          className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${FRESHNESS_TONE[freshness.state]}`}
        >
          {FRESHNESS_LABEL[freshness.state]}
        </span>
      </header>

      <div
        role="img"
        aria-label={gaugeSummary}
        className="mx-auto mt-1 w-full min-w-0 max-w-[17rem]"
      >
        <Gauge
          key={`${sensorId}-${decimals}`}
          fit="content"
          aria-hidden="true"
          value={value ?? min}
          min={min}
          max={max}
          startAngle={200}
          endAngle={340}
          radius={100}
          padding={34}
          transition={animate ? { type: "spring", visualDuration: 0.55, bounce: 0.08 } : undefined}
        >
          <GaugeTrack width={10} color="var(--muted)" opacity={1} cap="round" />
          {zones.length > 0 ? (
            <GaugeZones zones={zones} width={5} offset={-15} gap={1.5} cap="butt" opacity={0.9} />
          ) : null}
          <GaugeArc width={10} color="var(--accent3)" opacity={1} cap="round" />
          <GaugeDot radius={4} color="var(--accent3)" opacity={1} offset={-15} />
          <GaugeValue
            x={0}
            y={-2}
            fontSize={52}
            color="var(--foreground)"
            font="rounded"
            weight="semibold"
            decimals={decimals}
          />
          <GaugeText
            x={0}
            y={24}
            fontSize={18}
            color="var(--text-secondary)"
            font="sans"
            weight="medium"
            className="[direction:ltr]"
          >
            {unit}
          </GaugeText>
        </Gauge>
      </div>

      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-[11px] text-text-muted">
        <span className="tabular-nums" dir="ltr">
          {formatter.format(min)} — {formatter.format(max)} {unit} {unit}
        </span>
        <span
          className={
            thresholdAlarm
              ? "rounded-full bg-warning/15 px-2 py-0.5 font-semibold text-warning"
              : "rounded-full bg-bg-main px-2 py-0.5 font-medium text-text-secondary"
          }
        >
          {THRESHOLD_LABEL[thresholdState]}
        </span>
      </div>
    </section>
  );
});
