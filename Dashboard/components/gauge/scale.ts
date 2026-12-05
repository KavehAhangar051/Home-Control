
import { arcBox, arcPath, polar } from "./math";

type GaugePoint = { x: number; y: number };

export type GaugeScale = {
  start: number;
  end: number;
  point: (position: number, offset?: number) => GaugePoint;
  path: (from: number, to: number, offset?: number) => string;
  box: (offset?: number) => { x: number; y: number; width: number; height: number };
};

export const arcScale = (
  radius: number,
  startAngle: number,
  endAngle: number,
): GaugeScale => ({
  start: startAngle,
  end: endAngle,
  point: (angle, offset = 0) => polar(radius + offset, angle),
  path: (from, to, offset = 0) => arcPath(radius + offset, from, to),
  box: (offset = 0) => arcBox(radius + offset, startAngle, endAngle),
});
