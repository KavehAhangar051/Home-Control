"use client";
export function AnalogRangeBarSlider({
  value = 0,
  min = 0,
  max = 100,
  onChange,
}: {
  value?: number;
  min?: number;
  max?: number;
  onChange?: (value: number) => void;
  [key: string]: unknown;
}) {
  return (
    <input
      type="range"
      min={min}
      max={max}
      value={value}
      onChange={(e) => onChange?.(Number(e.target.value))}
      className="h-2 w-full cursor-pointer accent-accent3"
    />
  );
}
