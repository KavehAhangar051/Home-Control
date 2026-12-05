
"use client";

import { useGauge } from "./context";

type StrokeCap = "round" | "butt";

type GaugeTicksProps = {
  count?: number;
  length?: number;
  width?: number;
  color?: string;
  opacity?: number;
  cap?: StrokeCap;
  offset?: number;
};

export const GaugeTicks = ({
  count = 10,
  length = 12,
  width = 2,
  color = "currentColor",
  opacity = 1,
  cap = "round",
  offset = 0,
}: GaugeTicksProps) => {
  const { min, max, scale, positionOf } = useGauge();
  const intervals = Math.max(1, Math.round(count));

  const values = Array.from(
    { length: intervals + 1 },
    (_, index) => min + ((max - min) * index) / intervals,
  );

  return (
    <g
      stroke={color}
      strokeOpacity={opacity}
      strokeWidth={width}
      strokeLinecap={cap}
    >
      {values.map((value) => {
        const position = positionOf(value);
        const start = scale.point(position, offset - length / 2);
        const end = scale.point(position, offset + length / 2);

        return (
          <line
            key={value}
            x1={start.x}
            y1={start.y}
            x2={end.x}
            y2={end.y}
          />
        );
      })}
    </g>
  );
};

type GaugeTickLabelsProps = {
  count?: number;
  offset?: number;
  fontSize?: number;
  color?: string;
  weight?: "normal" | "medium" | "bold";
  format?: (value: number) => string;
};

export const GaugeTickLabels = ({
  count = 5,
  offset = 30,
  fontSize = 12,
  color = "currentColor",
  weight = "medium",
  format,
}: GaugeTickLabelsProps) => {
  const { min, max, scale, positionOf } = useGauge();
  const intervals = Math.max(1, Math.round(count));

  const values = Array.from(
    { length: intervals + 1 },
    (_, index) => min + ((max - min) * index) / intervals,
  );

  return (
    <g
      fill={color}
      fontSize={fontSize}
      fontWeight={weight}
      textAnchor="middle"
      dominantBaseline="central"
      className="tabular-nums"
    >
      {values.map((value) => {
        const point = scale.point(positionOf(value), offset);

        return (
          <text key={value} x={point.x} y={point.y}>
            {format ? format(value) : Math.round(value)}
          </text>
        );
      })}
    </g>
  );
};
