
"use client";

import { polar } from "./math";
import { useRoundGauge } from "./context";

type GaugeNeedleProps = {
  length?: number;
  width?: number;
  color?: string;
  gap?: number;
};

export const GaugeNeedle = ({
  length = 0.85,
  width = 6,
  color = "currentColor",
  gap = 0,
}: GaugeNeedleProps) => {
  const { radius, min, max, value, startAngle, endAngle } =
    useRoundGauge("GaugeNeedle");

  const span = max - min;
  const progress = span === 0 ? 0 : (value - min) / span;
  const angle = startAngle + progress * (endAngle - startAngle);
  const tip = polar(radius * length, angle);
  const base = polar(Math.max(gap, radius * length - width * 2), angle);
  const start = polar(gap, angle);
  const left = polar(width / 2, angle - 90);
  const right = polar(width / 2, angle + 90);

  return (
    <g>
      <line
        x1={start.x}
        y1={start.y}
        x2={base.x}
        y2={base.y}
        stroke={color}
        strokeWidth={width}
        strokeLinecap="round"
      />
      <polygon
        points={`${left.x},${left.y} ${tip.x},${tip.y} ${right.x},${right.y}`}
        fill={color}
      />
    </g>
  );
};

type GaugeHubProps = {
  radius?: number;
  color?: string;
};

export const GaugeHub = ({
  radius = 12,
  color = "currentColor",
}: GaugeHubProps) => (
  <circle r={radius} fill={color} />
);
