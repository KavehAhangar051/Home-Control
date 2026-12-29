"use client";

import type { KeyboardEvent } from "react";
import type { Segment } from "@/features/iot/hooks/store/types";
import { getSegmentIcon } from "@/features/iot/utils/icons";
import { cn } from "@/lib/utils";
import type { SensorCategory, SensorProfile } from "./sensorKind";

export type SensorFilterId = "all" | SensorCategory;

export interface SensorFilterBarProps {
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

/** Minimal category filter tabs matching the dashboard's segmented controls. */
export function SensorFilterBar({
  filter,
  onFilterChange,
  hasAnalog,
  hasDigital,
}: SensorFilterBarProps) {
  if (!hasAnalog || !hasDigital) return null;

  return (
    <fieldset className="inline-flex shrink-0 items-center gap-0.5 rounded-xl border border-border-color bg-card-bg p-0.5 text-xs">
      <legend className="sr-only">فیلتر سنسورها</legend>
      {FILTER_OPTIONS.map((opt) => (
        <button
          key={opt.id}
          type="button"
          aria-pressed={filter === opt.id}
          onClick={() => onFilterChange(opt.id)}
          className={cn(
            "cursor-pointer rounded-lg px-3 py-1.5 font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3",
            filter === opt.id
              ? "bg-accent3 text-accent3-foreground"
              : "text-text-secondary hover:text-text-primary",
          )}
        >
          {opt.label}
        </button>
      ))}
    </fieldset>
  );
}

export interface SensorSwitcherProps {
  sensors: readonly Segment[];
  profilesById: Readonly<Record<string, SensorProfile>>;
  selectedId: string | undefined;
  onSelect: (sensorId: string) => void;
  readings: Readonly<Record<string, string>>;
}

/** Compact horizontal chip rail used only inside the focused detail view. */
export function SensorSwitcher({
  sensors,
  profilesById,
  selectedId,
  onSelect,
  readings,
}: SensorSwitcherProps) {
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
    const nextSensor = sensors[nextIndex];
    if (nextSensor) onSelect(nextSensor.id);

    const buttons =
      event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>("button");
    buttons?.[nextIndex]?.focus();
  };

  return (
    <fieldset className="min-w-0">
      <legend className="sr-only">انتخاب سنسور</legend>
      <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {sensors.map((sensor, index) => {
          const active = sensor.id === selectedId;
          const Icon = getSegmentIcon(sensor.icon);
          const reading = readings[sensor.id];
          const isDigital = profilesById[sensor.id]?.category === "digital";

          return (
            <button
              key={sensor.id}
              type="button"
              aria-pressed={active}
              onClick={() => onSelect(sensor.id)}
              onKeyDown={(event) => handleKeyDown(event, index)}
              className={cn(
                "flex min-h-10 shrink-0 cursor-pointer items-center gap-2 rounded-xl border px-2.5 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3",
                active
                  ? "border-accent3/60 bg-accent3/10 text-text-primary"
                  : "border-border-color bg-card-bg text-text-secondary hover:text-text-primary",
              )}
            >
              <Icon className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span className="max-w-28 truncate text-xs font-semibold">
                {sensor.title || `سنسور ${sensor.pin}`}
              </span>
              {reading && (
                <span
                  className="text-micro tabular-nums text-text-muted"
                  dir={isDigital ? "rtl" : "ltr"}
                >
                  {reading}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
