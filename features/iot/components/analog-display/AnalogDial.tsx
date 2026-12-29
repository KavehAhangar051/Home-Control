"use client";

import { memo, useMemo } from "react";
import {
  Gauge,
  GaugeArc,
  GaugeMarks,
  GaugeText,
  GaugeTicks,
  GaugeTrack,
  GaugeValue,
  GaugeZones,
} from "@/components/gauge";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { cn } from "@/lib/utils";
import { type AnalogDisplay, resolveZoneColor } from "./resolveAnalogDisplay";

export type AnalogDialSize = "sm" | "md" | "lg";

const SIZE_TOKENS: Record<
  AnalogDialSize,
  { track: number; value: number; unit: number; ticks: number; zone: number; zoneOffset: number }
> = {
  sm: { track: 20, value: 96, unit: 34, ticks: 6, zone: 6, zoneOffset: 20 },
  md: { track: 22, value: 84, unit: 30, ticks: 7, zone: 5, zoneOffset: 22 },
  lg: { track: 22, value: 80, unit: 28, ticks: 8, zone: 5, zoneOffset: 22 },
};

interface AnalogDialProps {
  display: AnalogDisplay;
  /** Reading in the display's own unit; `null` renders an honest empty dial. */
  value: number | null;
  size?: AnalogDialSize;
  /** Extra rules (e.g. the user's warning band) drawn as thin threshold marks. */
  marks?: readonly number[];
  /** Hide the caption inside the dial when the surrounding layout prints the unit. */
  showUnit?: boolean;
  animationsEnabled?: boolean;
  className?: string;
  ariaLabel?: string;
}

/**
 * Analog dial shared by the dashboard segment card and the sensor detail view.
 * Geometry (angles, ticks, range, decimals, unit) and zone colours all come from
 * the segment's saved interpretation, so both surfaces agree pixel for pixel.
 */
export const AnalogDial = memo(function AnalogDial({
  display,
  value,
  size = "md",
  marks = [],
  showUnit = true,
  animationsEnabled = true,
  className,
  ariaLabel,
}: AnalogDialProps) {
  const dashboardReduced = useDashboardReducedMotion();
  const animate = animationsEnabled && !dashboardReduced;
  const tokens = SIZE_TOKENS[size];
  const hasReading = value !== null && Number.isFinite(value);
  const activeColor = resolveZoneColor(display.zones, value);
  const tickCount = Math.min(60, Math.max(0, Math.round(display.tickCount)));
  const transition = useMemo(
    () => (animate ? { type: "spring" as const, visualDuration: 0.5, bounce: 0.08 } : undefined),
    [animate],
  );

  return (
    <Gauge
      fit="content"
      role="img"
      aria-label={
        ariaLabel ??
        `${display.title || "سنسور"}: ${hasReading ? display.format(value) : "بدون خوانش"} ${display.unit}`.trim()
      }
      value={hasReading ? value : display.min}
      min={display.min}
      max={display.max}
      startAngle={display.startAngle}
      endAngle={display.endAngle}
      radius={200}
      padding={56}
      {...(transition !== undefined ? { transition } : {})}
      className={cn("min-w-0", className)}
    >
      <GaugeTrack width={tokens.track} color="var(--muted)" opacity={1} cap="round" offset={0} />

      {display.zones.length > 0 && (
        <GaugeZones
          zones={display.zones}
          width={tokens.zone}
          offset={tokens.zoneOffset}
          gap={1}
          cap="butt"
          opacity={0.95}
        />
      )}

      {tickCount > 0 && (
        <GaugeTicks
          count={tickCount}
          length={tokens.ticks}
          width={1.5}
          color="var(--muted-foreground)"
          offset={-(tokens.track / 2 + 7)}
          cap="round"
          opacity={0.4}
        />
      )}

      {hasReading && (
        <GaugeArc width={tokens.track} color={activeColor} opacity={1} cap="round" offset={0} />
      )}

      {marks.length > 0 && (
        <GaugeMarks
          values={[...marks]}
          length={tokens.track + 10}
          width={2}
          color="var(--warning)"
          offset={0}
        />
      )}

      {hasReading ? (
        <GaugeValue
          x={0}
          y={0}
          fontSize={tokens.value}
          color="var(--foreground)"
          font="rounded"
          weight="semibold"
          decimals={display.decimals}
        />
      ) : (
        <GaugeText
          x={0}
          y={0}
          fontSize={tokens.value}
          color="var(--text-muted)"
          font="rounded"
          weight="semibold"
        >
          —
        </GaugeText>
      )}

      {showUnit && (
        <GaugeText
          x={0}
          y={tokens.unit + 40}
          fontSize={tokens.unit}
          color="var(--muted-foreground)"
          font="sans"
          weight="medium"
        >
          {display.unit}
        </GaugeText>
      )}
    </Gauge>
  );
});
