"use client";

import { memo, useMemo } from "react";
import { GaugeArc, GaugeMarks, GaugeTrack, GaugeZones, LinearGauge } from "@/components/gauge";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { cn } from "@/lib/utils";
import { type AnalogDisplay, resolveZoneColor } from "./resolveAnalogDisplay";

interface AnalogMeterProps {
  display: AnalogDisplay;
  /** Reading in the display's own unit; `null` leaves the track unfilled. */
  value: number | null;
  animationsEnabled?: boolean;
  thickness?: number;
  className?: string;
  ariaHidden?: boolean;
}

/**
 * Text-mode horizontal scale for analog readings. It plots the display unit on a
 * linear axis, so the fill, the rule zones, and the comparator marks all share one
 * scale — unlike the old raw-ADC-percentage meter, which filled on a different axis
 * than it banded and mirrored falling sensors (LDR, thermistor) the wrong way.
 */
export const AnalogMeter = memo(function AnalogMeter({
  display,
  value,
  animationsEnabled = true,
  thickness = 12,
  className,
  ariaHidden = true,
}: AnalogMeterProps) {
  const dashboardReduced = useDashboardReducedMotion();
  const animate = animationsEnabled && !dashboardReduced;
  const hasReading = value !== null && Number.isFinite(value);
  const transition = useMemo(
    () => (animate ? { type: "spring" as const, visualDuration: 0.45, bounce: 0.1 } : undefined),
    [animate],
  );

  return (
    <LinearGauge
      value={hasReading ? value : display.min}
      min={display.min}
      max={display.max}
      length={400}
      padding={{ top: thickness / 2 + 4, right: 10, bottom: thickness / 2 + 4, left: 10 }}
      {...(transition !== undefined ? { transition } : {})}
      aria-hidden={ariaHidden}
      className={cn("min-w-0", className)}
    >
      {display.zones.length > 0 ? (
        <>
          <GaugeZones
            zones={display.zones}
            width={thickness}
            offset={0}
            gap={1.5}
            cap="round"
            opacity={0.28}
          />
          <GaugeTrack width={thickness} color="var(--muted)" opacity={0.5} cap="round" offset={0} />
        </>
      ) : (
        <GaugeTrack width={thickness} color="var(--muted)" opacity={0.8} cap="round" offset={0} />
      )}
      {hasReading && (
        <GaugeArc
          width={thickness}
          color={resolveZoneColor(display.zones, value)}
          opacity={1}
          cap="round"
          offset={0}
        />
      )}
      {display.marks.length > 0 && (
        <GaugeMarks
          values={display.marks}
          length={thickness + 8}
          width={2}
          color="var(--warning)"
          offset={0}
        />
      )}
    </LinearGauge>
  );
});
