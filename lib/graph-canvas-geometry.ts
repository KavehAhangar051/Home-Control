interface BezierPathGeometry {
  path: string;
  midX: number;
  midY: number;
  startX: number;
  startY: number;
  control1X: number;
  control1Y: number;
  control2X: number;
  control2Y: number;
  endX: number;
  endY: number;
}

export function buildCanvasBezierPath(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  offset: number,
): BezierPathGeometry {
  const cp1X = startX + offset;
  const cp2X = endX - offset;

  return {
    path: `M ${startX} ${startY} C ${cp1X} ${startY}, ${cp2X} ${endY}, ${endX} ${endY}`,
    midX: (startX + endX) / 2,
    midY: (startY + endY) / 2,
    startX,
    startY,
    control1X: cp1X,
    control1Y: startY,
    control2X: cp2X,
    control2Y: endY,
    endX,
    endY,
  };
}
