"use client";

import React, { type ReactNode } from "react";
import {
  Gauge,
  GaugeArc,
  GaugeHub,
  GaugeNeedle,
  GaugeText,
  GaugeTickLabels,
  GaugeTicks,
  GaugeTrack,
  GaugeZones,
  type Zone,
} from "@/components/gauge";
import { RefreshCw } from "@/components/ui/hugeicons-groups/shell";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import type { AnalogGaugeRangeConfig } from "@/features/iot/utils/analogInput";

interface TemperatureGaugeProps {
  title: string;
  value: number;
  range: AnalogGaugeRangeConfig;
  icon: ReactNode;
  isAlertHigh: boolean;
  isRefreshing: boolean;
  isUltraCompact: boolean;
  animationsEnabled: boolean;
  onRefresh: () => void;
}

const ZONE_COLORS = [
  "var(--text-muted)",
  "var(--text-secondary)",
  "var(--text-primary)",
  "var(--text-secondary)",
  "var(--text-muted)",
];

function TemperatureGauge({
  title,
  value,
  range,
  icon,
  isAlertHigh,
  isRefreshing,
  isUltraCompact,
  animationsEnabled,
  onRefresh,
}: TemperatureGaugeProps) {
  const dashboardReduced = useDashboardReducedMotion();
  const shouldAnimate = animationsEnabled && !dashboardReduced;
  const gaugeValue = Math.min(range.max, Math.max(range.min, value));

  const zones: Zone[] = [
    ...range.cutoffs.map(({ value: to }, index) => ({
      to,
      color: ZONE_COLORS[index % ZONE_COLORS.length],
    })),
    {
      to: range.max,
      color: ZONE_COLORS[range.cutoffs.length % ZONE_COLORS.length],
    },
  ];

  return (
    <section
      aria-label={`${title}: ${value.toFixed(1)} درجه سانتی‌گراد`}
      className={`flex size-full min-h-[164px] flex-col gap-0.5 px-1.5 py-1 text-text-primary ${isUltraCompact ? "min-h-[148px]" : ""}`}
    >
      <div className="flex min-h-11 min-w-0 items-center justify-between gap-2 pe-14">
        <div className="flex min-w-0 items-center gap-2">
          <span
            aria-hidden="true"
            className="flex size-7 shrink-0 items-center justify-center text-text-secondary"
          >
            {icon}
          </span>
          <span className="truncate text-sm font-semibold">{title}</span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {isAlertHigh ? (
            <span className="rounded-md border border-border-color px-2 py-1 text-[10px] font-medium text-text-secondary">
              هشدار
            </span>
          ) : null}
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  onClick={onRefresh}
                  aria-label={`خواندن آنی ${title}`}
                  className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border-color bg-secondary text-text-secondary transition-colors hover:text-text-primary active:scale-[0.96]"
                >
                  <RefreshCw
                    className={`size-4 ${isRefreshing ? "animate-spin" : ""}`}
                    strokeWidth={2}
                  />
                </button>
              }
            />
            <TooltipContent dir="rtl" className="z-[150]">
              خواندن آنی دما
            </TooltipContent>
          </Tooltip>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 items-center justify-center" dir="ltr">
        <div className="inline-block h-full max-h-[126px] max-w-full aspect-[1.12/1]">
          <Gauge
            role="img"
            aria-label={`${title}: ${value.toFixed(1)} °C`}
            value={gaugeValue}
            min={range.min}
            max={range.max}
            startAngle={45}
            endAngle={315}
            radius={88}
            padding={30}
            fit="content"
            transition={shouldAnimate ? { duration: 0.28 } : undefined}
            className="block size-full text-text-primary"
          >
            <GaugeTrack width={10} color="var(--border-color)" opacity={1} />
            <GaugeZones zones={zones} width={10} gap={1.5} cap="butt" endCap="round" />
            <GaugeArc width={10} color="var(--text-primary)" cap="round" />
            <GaugeTicks
              count={12}
              offset={13}
              length={6}
              width={1}
              color="var(--text-muted)"
              opacity={0.8}
            />
            <GaugeTickLabels
              count={4}
              offset={26}
              fontSize={10}
              color="var(--text-secondary)"
              weight="medium"
              format={(tick) => String(Number.isInteger(tick) ? tick : tick.toFixed(1))}
            />
            <GaugeNeedle length={0.72} width={5} gap={20} color="var(--text-primary)" />
            <GaugeHub radius={5} color="var(--text-primary)" />
            <GaugeText
              y={34}
              fontSize={30}
              weight="bold"
              color="var(--text-primary)"
              className="font-sans tabular-nums"
            >
              {value.toFixed(1)}
            </GaugeText>
            <GaugeText
              y={53}
              fontSize={10}
              weight="medium"
              color="var(--text-secondary)"
            >
              °C
            </GaugeText>
          </Gauge>
        </div>
      </div>
      <span className="sr-only">
        {title}: {value.toFixed(1)} درجه سانتی‌گراد
      </span>
    </section>
  );
}

export default React.memo(TemperatureGauge);
