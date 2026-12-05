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
  zoneColor,
  type Zone,
} from "@/components/gauge";
import { RefreshCw } from "@/components/ui/hugeicons-groups/shell";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";

interface TemperatureGaugeProps {
  title: string;
  value: number;
  icon: ReactNode;
  isAlertHigh: boolean;
  isRefreshing: boolean;
  isUltraCompact: boolean;
  animationsEnabled: boolean;
  onRefresh: () => void;
}

function TemperatureGauge({
  title,
  value,
  icon,
  isAlertHigh,
  isRefreshing,
  isUltraCompact,
  animationsEnabled,
  onRefresh,
}: TemperatureGaugeProps) {
  const dashboardReduced = useDashboardReducedMotion();
  const shouldAnimate = animationsEnabled && !dashboardReduced;
  const scaleMax = Math.min(150, Math.max(50, Math.ceil(value / 10) * 10));
  const gaugeValue = Math.min(scaleMax, Math.max(0, value));
  const zones: Zone[] = [
    { to: 18, color: "var(--accent4)" },
    { to: 28, color: "var(--success)" },
    { to: 35, color: "var(--warning)" },
    { to: scaleMax, color: "var(--destructive)" },
  ];

  return (
    <div
      role="group"
      aria-label={title + ": " + value.toFixed(1) + " درجه سانتی‌گراد"}
      className={
        "flex size-full min-h-[136px] flex-col justify-between gap-1 rounded-xl px-3 pb-2 pt-2.5 text-text-primary " +
        (isUltraCompact ? "min-h-[126px]" : "")
      }
    >
      <div className="flex min-w-0 items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            aria-hidden="true"
            className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-border-color bg-secondary text-text-secondary"
          >
            {icon}
          </span>
          <span className="truncate text-sm font-semibold">{title}</span>
        </div>
        {isAlertHigh ? (
          <span className="shrink-0 rounded-md bg-warning/15 px-2 py-1 text-[11px] font-medium text-warning">
            هشدار
          </span>
        ) : null}
      </div>

      <div className="relative flex min-h-0 flex-1 items-center justify-center" dir="ltr">
        <Gauge
          role="img"
          aria-label={title + ": " + value.toFixed(1) + " °C"}
          value={gaugeValue}
          min={0}
          max={scaleMax}
          startAngle={45}
          endAngle={315}
          radius={108}
          padding={43}
          fit="content"
          transition={
            shouldAnimate
              ? { type: "tween", duration: 0.28, ease: "easeOut" }
              : false
          }
          className="h-full w-full text-text-primary"
        >
          <GaugeTrack width={13} color="currentColor" opacity={0.12} />
          <GaugeZones
            zones={zones}
            width={13}
            gap={2}
            cap="butt"
            endCap="round"
          />
          <GaugeArc
            width={13}
            color={zoneColor(zones, gaugeValue, "var(--accent3)")}
            cap="round"
          />
          <GaugeTicks
            count={20}
            offset={18}
            length={7}
            width={1.5}
            color="currentColor"
            opacity={0.3}
          />
          <GaugeTickLabels
            count={5}
            offset={34}
            fontSize={11}
            color="var(--text-secondary)"
            weight="medium"
            format={(tick) => String(Math.round(tick))}
          />
          <GaugeNeedle
            style="pointer"
            length={0.76}
            width={7}
            tail={0}
            gap={25}
            color="var(--text-primary)"
          />
          <GaugeHub radius={7} color="var(--text-primary)" />
          <GaugeText
            y={43}
            fontSize={36}
            weight="bold"
            color="var(--text-primary)"
            className="font-sans tabular-nums"
          >
            {value.toFixed(1)}
          </GaugeText>
          <GaugeText
            y={66}
            fontSize={12}
            weight="medium"
            color="var(--text-secondary)"
          >
            °C
          </GaugeText>
        </Gauge>
      </div>

      <div className="flex items-center justify-end">
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                onClick={onRefresh}
                aria-label={"خواندن آنی " + title}
                className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border-color bg-secondary text-text-secondary transition-[background-color,border-color,color,transform] duration-150 hover:border-accent3/60 hover:text-text-primary active:scale-[0.94]"
              >
                <RefreshCw
                  className={"size-4 " + (isRefreshing ? "animate-spin text-accent3" : "")}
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
      <span className="sr-only">
        {title}: {value.toFixed(1)} درجه سانتی‌گراد
      </span>
    </div>
  );
}

export default React.memo(TemperatureGauge);
