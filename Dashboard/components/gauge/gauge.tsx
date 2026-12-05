
"use client";

import type { SVGProps } from "react";
import { cn } from "@/lib/utils";
import { arcBox } from "./math";
import {
  GaugeContext,
  useGaugeContextValue,
  type GaugeDomainProps,
} from "./context";

type GaugeProps = Omit<SVGProps<SVGSVGElement>, "viewBox"> &
  GaugeDomainProps & {
    padding?: number;
    fit?: "square" | "content";
  };

export const Gauge = ({
  value,
  min,
  max,
  startAngle,
  endAngle,
  radius,
  rotate,
  transition,
  padding = 48,
  fit = "square",
  className,
  style,
  children,
  role,
  "aria-label": ariaLabel,
  ...props
}: GaugeProps) => {
  const gauge = useGaugeContextValue({
    value,
    min,
    max,
    startAngle,
    endAngle,
    radius,
    rotate,
    transition,
  });

  const half = gauge.radius + padding;

  const box =
    fit === "content"
      ? arcBox(gauge.radius, gauge.startAngle, gauge.endAngle, padding)
      : { x: -half, y: -half, width: half * 2, height: half * 2 };

  const label = ariaLabel ?? "Gauge";

  return (
    <GaugeContext.Provider value={gauge}>
      <svg
        viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`}
        preserveAspectRatio="xMidYMid meet"
        style={
          fit === "content"
            ? { aspectRatio: `${box.width} / ${box.height}`, ...style }
            : style
        }
        className={cn(
          "overflow-visible",
          fit === "content" ? "max-h-full w-full" : "h-full w-full",
          className,
        )}
        {...props}
        role={role ?? "img"}
        aria-label={label}
      >
        <title>{label}</title>
        {children}
      </svg>
    </GaugeContext.Provider>
  );
};
