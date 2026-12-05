
"use client";

import type { Zone } from "./utils";
import { useGauge } from "./context";

type StrokeCap = "round" | "butt";

type ArcStyleProps = {
  width?: number;
  color?: string;
  opacity?: number;
  cap?: StrokeCap;
  offset?: number;
};

export const GaugeTrack = ({
  width = 24,
  color = "currentColor",
  opacity = 0.15,
  cap = "round",
  offset = 0,
}: ArcStyleProps) => {
  const { scale } = useGauge();

  return (
    <path
      d={scale.path(scale.start, scale.end, offset)}
      fill="none"
      stroke={color}
      strokeOpacity={opacity}
      strokeWidth={width}
      strokeLinecap={cap}
    />
  );
};

type GaugeArcProps = ArcStyleProps & {
  from?: number;
  to?: number;
};

export const GaugeArc = ({
  width = 24,
  color = "currentColor",
  opacity = 1,
  cap = "round",
  offset = 0,
  from,
  to,
}: GaugeArcProps) => {
  const { min, value, scale, positionOf } = useGauge();
  const start = positionOf(from ?? min);
  const end = positionOf(to ?? value);

  if (end <= start) {
    return null;
  }

  return (
    <path
      d={scale.path(start, end, offset)}
      fill="none"
      stroke={color}
      strokeOpacity={opacity}
      strokeWidth={width}
      strokeLinecap={cap}
    />
  );
};

type GaugeZonesProps = Omit<ArcStyleProps, "color"> & {
  zones: Zone[];
  gap?: number;
  endCap?: StrokeCap;
};

export const GaugeZones = ({
  zones,
  width = 8,
  opacity = 1,
  cap = "butt",
  endCap = cap,
  offset = 0,
  gap = 0,
}: GaugeZonesProps) => {
  const { min, max, scale, positionOf } = useGauge();

  if (zones.length === 0) {
    return null;
  }

  const dot = (position: number, color: string, key: string) => {
    const point = scale.point(position, offset);

    return <circle key={key} cx={point.x} cy={point.y} r={width / 2} fill={color} />;
  };

  return (
    <g opacity={opacity}>
      {zones.map((zone, index) => {
        const from = index === 0 ? min : zones[index - 1].to;
        const to = index === zones.length - 1 ? max : Math.min(zone.to, max);
        const start = positionOf(from) + (index === 0 ? 0 : gap / 2);

        const end =
          positionOf(to) - (index === zones.length - 1 ? 0 : gap / 2);

        if (end <= start) {
          return null;
        }

        const startCap = index === 0 ? endCap : cap;
        const finishCap = index === zones.length - 1 ? endCap : cap;

        return (
          <g key={zone.to}>
            <path
              d={scale.path(start, end, offset)}
              fill="none"
              stroke={zone.color}
              strokeWidth={width}
              strokeLinecap="butt"
            />
            {startCap === "round" ? dot(start, zone.color, "start") : null}
            {finishCap === "round" ? dot(end, zone.color, "end") : null}
          </g>
        );
      })}
    </g>
  );
};
