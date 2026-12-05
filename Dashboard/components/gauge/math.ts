
export const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

export const polar = (radius: number, angle: number) => {
  const theta = ((angle + 90) * Math.PI) / 180;

  return {
    x: round(radius * Math.cos(theta)),
    y: round(radius * Math.sin(theta)),
  };
};

const round = (value: number) => Math.round(value * 1000) / 1000;

export const valueToAngle = (
  value: number,
  min: number,
  max: number,
  startAngle: number,
  endAngle: number,
) => {
  const span = max - min;
  const progress = span === 0 ? 0 : (clamp(value, min, max) - min) / span;

  return startAngle + progress * (endAngle - startAngle);
};

export const arcPath = (radius: number, from: number, to: number) => {
  const sweep = Math.min(to - from, 360);

  if (sweep <= 0 || radius <= 0) {
    return "";
  }

  const pieces = Math.max(1, Math.ceil(sweep / 180));
  const step = sweep / pieces;
  const start = polar(radius, from);
  const commands = [`M ${round(start.x)} ${round(start.y)}`];

  for (let index = 1; index <= pieces; index += 1) {
    const point = polar(radius, from + step * index);

    commands.push(
      `A ${radius} ${radius} 0 0 1 ${round(point.x)} ${round(point.y)}`,
    );
  }

  return commands.join(" ");
};

export const arcBox = (
  radius: number,
  from: number,
  to: number,
  padding = 0,
) => {
  const end = from + clamp(to - from, 0, 360);
  const points = [polar(radius, from), polar(radius, end), { x: 0, y: 0 }];

  for (let angle = Math.ceil(from / 90) * 90; angle <= end; angle += 90) {
    points.push(polar(radius, angle));
  }

  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const x = round(Math.min(...xs) - padding);
  const y = round(Math.min(...ys) - padding);

  return {
    x,
    y,
    width: round(Math.max(...xs) + padding - x),
    height: round(Math.max(...ys) + padding - y),
  };
};
