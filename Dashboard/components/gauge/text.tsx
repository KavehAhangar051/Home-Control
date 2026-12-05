
"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type GaugeTextProps = {
  x?: number;
  y?: number;
  fontSize?: number;
  color?: string;
  weight?: "normal" | "medium" | "bold";
  anchor?: "start" | "middle" | "end";
  className?: string;
  children: ReactNode;
};

export const GaugeText = ({
  x = 0,
  y = 0,
  fontSize = 24,
  color = "currentColor",
  weight = "medium",
  anchor = "middle",
  className,
  children,
}: GaugeTextProps) => (
  <text
    x={x}
    y={y}
    fill={color}
    fontSize={fontSize}
    fontWeight={weight}
    textAnchor={anchor}
    dominantBaseline="central"
    className={cn("tabular-nums", className)}
  >
    {children}
  </text>
);
