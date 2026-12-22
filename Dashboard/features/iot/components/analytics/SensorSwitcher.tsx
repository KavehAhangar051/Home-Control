"use client";

import type { KeyboardEvent } from "react";
import type { Segment } from "@/features/iot/hooks/store/types";
import { getSegmentIcon } from "@/features/iot/utils/icons";
import { cn } from "@/lib/utils";
import type { SensorCategory, SensorProfile } from "./sensorKind";

export type SensorFilterId = "all" | SensorCategory;

export interface SensorSwitcherProps {
  sensors: readonly Segment[];
  profilesById: Readonly<Record<string, SensorProfile>>;
  selectedId: string | undefined;
  onSelect: (sensorId: string) => void;
  /** Live reading or state label per sensor; missing when unknown. */
  readings: Readonly<Record<string, string>>;
  filter: SensorFilterId;
  onFilterChange: (filter: SensorFilterId) => void;
  hasAnalog: boolean;
  hasDigital: boolean;
}

const FILTER_OPTIONS: ReadonlyArray<{ id: SensorFilterId; label: string }> = [
  { id: "all", label: "همه" },
  { id: "analog", label: "آنالوگ" },
  { id: "digital", label: "دیجیتال" },
];

/**
 * Horizontal sensor rail with optional Analog/Digital category filter.
 * Each chip shows icon, sensor name, hardware kind badge, and current reading or state.
 */
export function SensorSwitcher({
  sensors,
  profilesById,
  selectedId,
  onSelect,
  readings,
  filter,
  onFilterChange,
  hasAnalog,
  hasDigital,
}: SensorSwitcherProps) {
  const showFilter = hasAnalog && hasDigital;

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const rtl = event.currentTarget.closest("[dir=rtl]") !== null;
    let nextIndex = index;

    if (event.key === "ArrowRight") nextIndex = index + (rtl ? -1 : 1);
    else if (event.key === "ArrowLeft") nextIndex = index + (rtl ? 1 : -1);
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = sensors.length - 1;
    else return;

    event.preventDefault();
    nextIndex = (nextIndex + sensors.length) % sensors.length;
    onSelect(sensors[nextIndex].id);

    const buttons =
      event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>("button");
    buttons?.[nextIndex]?.focus();
  };

  return (
    <div className="min-w-0 space-y-2">
      {showFilter && (
        <fieldset className="inline-flex items-center gap-1 rounded-xl border border-border-color bg-card-bg p-0.5 text-[11px]">
          <legend className="sr-only">فیلتر نوع ورودی سنسورها</legend>
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              aria-pressed={filter === opt.id}
              onClick={() => onFilterChange(opt.id)}
              className={cn(
                "cursor-pointer rounded-lg px-2.5 py-1 font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3",
                filter === opt.id
                  ? "bg-accent3 text-accent3-foreground"
                  : "text-text-secondary hover:text-text-primary",
              )}
            >
              {opt.label}
            </button>
          ))}
        </fieldset>
      )}

      <fieldset className="@container/sensor-switcher relative min-w-0">
        <legend className="sr-only">انتخاب سنسور برای تحلیل</legend>
        <div
          className={cn(
            "flex snap-x snap-mandatory gap-2 overflow-x-auto overscroll-x-contain pb-1 scroll-px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden @2xl/sensor-switcher:flex-wrap @2xl/sensor-switcher:overflow-visible",
            sensors.length > 1 && "pe-6 @2xl/sensor-switcher:pe-0",
          )}
        >
          {sensors.map((sensor, index) => {
            const active = sensor.id === selectedId;
            const Icon = getSegmentIcon(sensor.icon);
            const reading = readings[sensor.id];
            const profile = profilesById[sensor.id];
            const isDigital = profile?.category === "digital";

            return (
              <button
                key={sensor.id}
                type="button"
                aria-pressed={active}
                aria-label={`${sensor.title || `سنسور ${sensor.pin}`} (${profile?.kindLabel ?? ""})، وضعیت فعلی: ${reading ?? "بدون داده"}`}
                onClick={() => onSelect(sensor.id)}
                onKeyDown={(event) => handleKeyDown(event, index)}
                className={cn(
                  "flex min-h-11 min-w-11 shrink-0 snap-start cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-1.5 text-start [-webkit-tap-highlight-color:transparent] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3",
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
                    dir={isDigital ? "rtl" : "ltr"}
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
            className="pointer-events-none absolute inset-y-0 end-0 bottom-1 w-7 bg-gradient-to-l from-bg-main/90 to-transparent rtl:bg-gradient-to-r @2xl/sensor-switcher:hidden"
          />
        )}
      </fieldset>
    </div>
  );
}
