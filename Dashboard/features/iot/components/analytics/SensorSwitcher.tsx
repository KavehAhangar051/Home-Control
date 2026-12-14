"use client";

import type { Segment } from "@/features/iot/hooks/store/types";
import { getSegmentIcon } from "@/features/iot/utils/icons";
import { cn } from "@/lib/utils";

export interface SensorSwitcherProps {
  sensors: readonly Segment[];
  selectedId: string | undefined;
  onSelect: (sensorId: string) => void;
  /** Live reading per sensor, already formatted; missing when unknown. */
  readings: Readonly<Record<string, string>>;
}

/**
 * Horizontal sensor rail. Each chip carries the icon, the name and the current
 * reading, so switching sensors on a phone is one thumb tap with the numbers
 * already visible instead of a name-only list.
 */
export function SensorSwitcher({ sensors, selectedId, onSelect, readings }: SensorSwitcherProps) {
  return (
    <fieldset className="relative min-w-0">
      <legend className="sr-only">انتخاب سنسور برای تحلیل</legend>
      <div
        className={cn(
          "flex snap-x snap-mandatory gap-2 overflow-x-auto overscroll-x-contain pb-1 scroll-px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
          sensors.length > 1 && "pe-6",
        )}
      >
        {sensors.map((sensor) => {
          const active = sensor.id === selectedId;
          const Icon = getSegmentIcon(sensor.icon);
          const reading = readings[sensor.id];

          return (
            <button
              key={sensor.id}
              type="button"
              aria-pressed={active}
              onClick={() => onSelect(sensor.id)}
              className={cn(
                "flex min-h-11 shrink-0 snap-start cursor-pointer items-center gap-2 rounded-xl border px-2.5 text-start [-webkit-tap-highlight-color:transparent] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3",
                "transition-[background-color,border-color,color,transform] duration-150 motion-reduce:transition-none",
                active
                  ? "border-accent3/60 bg-accent3/10 text-text-primary"
                  : "border-border-color bg-card-bg text-text-secondary hover:border-accent3/35 hover:text-text-primary",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-lg",
                  active ? "bg-accent3/15 text-accent3" : "bg-bg-main text-text-muted",
                )}
              >
                <Icon className="size-4" strokeWidth={1.75} />
              </span>
              <span className="min-w-0">
                <span
                  className="block max-w-32 truncate text-xs font-semibold"
                  title={sensor.title || `سنسور ${sensor.pin}`}
                >
                  {sensor.title || `سنسور ${sensor.pin}`}
                </span>
                <span
                  className={cn(
                    "block text-[11px] tabular-nums",
                    active ? "text-text-primary" : "text-text-muted",
                  )}
                  dir="auto"
                >
                  {reading ?? "—"}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      {sensors.length > 1 && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 end-0 bottom-1 w-7 bg-gradient-to-l from-bg-main/90 to-transparent rtl:bg-gradient-to-r"
        />
      )}
    </fieldset>
  );
}
