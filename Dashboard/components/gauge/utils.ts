export type Zone = {
  to: number;
  color: string;
};

export const zoneColor = (zones: Zone[], value: number, fallback: string) => {
  for (let index = 0; index < zones.length - 1; index += 1) {
    if (value < zones[index].to) {
      return zones[index].color;
    }
  }

  return zones.at(-1)?.color ?? fallback;
};
