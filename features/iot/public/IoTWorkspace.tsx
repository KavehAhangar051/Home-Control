"use client";
import { Droplet, Fan, Lightbulb, Lock, Power, Sun, Thermometer, Unlock, Zap } from "lucide-react";
import { useIoTStore } from "../hooks/useIoTStore";
import { isReadOnlyInputSegment } from "../utils/analogInput";

export default function IoTWorkspace() {
  const segments = useIoTStore((s) => s.segments);
  const selectedGroup = useIoTStore((s) => s.selectedGroup);
  const setSelectedGroup = useIoTStore((s) => s.setSelectedGroup);
  const groups = useIoTStore((s) => s.groups);
  const telemetry = useIoTStore((s) => s.telemetry);
  const toggleSegment = useIoTStore((s) => s.toggleSegment);
  const setSegmentValue = useIoTStore((s) => s.setSegmentValue);
  const macros = useIoTStore((s) => s.macros);
  const executeMacro = useIoTStore((s) => s.executeMacro);

  const visibleSegments =
    !selectedGroup || selectedGroup === "همه"
      ? segments
      : segments.filter((seg) => seg.group === selectedGroup);

  const activeLights = segments.filter((s) => s.category === "light" && Boolean(s.state)).length;
  const totalLights = segments.filter((s) => s.category === "light").length;

  return (
    <div dir="rtl" className="mx-auto flex w-full max-w-6xl flex-col gap-5 p-4 sm:p-6">
      {/* Telemetry overview */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-border-color bg-card-bg p-4">
          <div className="flex items-center justify-between text-text-muted">
            <span className="text-xs">دمای سالن</span>
            <Thermometer className="size-4" />
          </div>
          <p className="mt-2 text-2xl font-bold text-text-primary tabular-nums">
            {telemetry.temperature}°C
          </p>
        </div>
        <div className="rounded-2xl border border-border-color bg-card-bg p-4">
          <div className="flex items-center justify-between text-text-muted">
            <span className="text-xs">رطوبت محیط</span>
            <Droplet className="size-4" />
          </div>
          <p className="mt-2 text-2xl font-bold text-text-primary tabular-nums">
            {telemetry.humidity}%
          </p>
        </div>
        <div className="rounded-2xl border border-border-color bg-card-bg p-4">
          <div className="flex items-center justify-between text-text-muted">
            <span className="text-xs">روشنایی فعال</span>
            <Lightbulb className="size-4" />
          </div>
          <p className="mt-2 text-2xl font-bold text-text-primary tabular-nums">
            {activeLights} / {totalLights}
          </p>
        </div>
        <div className="rounded-2xl border border-border-color bg-card-bg p-4">
          <div className="flex items-center justify-between text-text-muted">
            <span className="text-xs">مصرف لحظه‌ای</span>
            <Zap className="size-4" />
          </div>
          <p className="mt-2 text-2xl font-bold text-text-primary tabular-nums">
            {telemetry.powerKw} kW
          </p>
        </div>
      </div>

      {/* Group filter pills */}
      <div className="flex flex-wrap items-center gap-2">
        {groups.map((group) => {
          const active = selectedGroup === group;
          return (
            <button
              key={group}
              type="button"
              onClick={() => setSelectedGroup(group)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? "bg-primary text-primary-foreground"
                  : "border border-border-color bg-card-bg text-text-secondary hover:bg-card-hover-bg hover:text-text-primary"
              }`}
            >
              {group}
            </button>
          );
        })}
      </div>

      {/* Quick macros */}
      <div className="flex flex-wrap gap-2.5">
        {macros.map((macro) => (
          <button
            key={macro.id}
            type="button"
            onClick={() => executeMacro(macro.id)}
            className="flex items-center gap-2 rounded-xl border border-border-color bg-card-bg px-3.5 py-2 text-xs font-medium text-text-primary transition-colors hover:bg-card-hover-bg"
          >
            <Power className="size-3.5 text-text-muted" />
            <span>{macro.name}</span>
          </button>
        ))}
      </div>

      {/* Device grid */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {visibleSegments.map((seg) => {
          const isSensor = isReadOnlyInputSegment(seg);
          const isOn = Boolean(seg.state);
          const Icon =
            seg.type === "lock"
              ? isOn
                ? Lock
                : Unlock
              : seg.type === "fan"
                ? Fan
                : seg.type === "dimmer"
                  ? Sun
                  : seg.icon === "thermometer"
                    ? Thermometer
                    : seg.icon === "droplet"
                      ? Droplet
                      : Lightbulb;

          return (
            <div
              key={seg.id}
              className={`flex flex-col justify-between gap-3 rounded-2xl border p-4 transition-colors ${
                !isSensor && isOn
                  ? "border-accent3/30 bg-card-bg"
                  : "border-border-color bg-card-bg/80"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className={`flex size-10 items-center justify-center rounded-xl border ${
                      isOn
                        ? "border-accent3/30 bg-accent3/10 text-accent3"
                        : "border-border-color bg-secondary text-text-muted"
                    }`}
                  >
                    <Icon className="size-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-text-primary">{seg.name}</h3>
                    <p className="text-xs text-text-muted">
                      {seg.group} · GPIO {seg.pin}
                    </p>
                  </div>
                </div>

                {!isSensor ? (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isOn}
                    onClick={() => toggleSegment(seg.id)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                      isOn
                        ? "border-accent3 bg-accent3"
                        : "border-border-color bg-secondary"
                    }`}
                  >
                    <span
                      className={`inline-block size-4 rounded-full bg-background transition-transform ${
                        isOn ? "-translate-x-5" : "-translate-x-1"
                      }`}
                    />
                  </button>
                ) : (
                  <span className="rounded-lg bg-secondary px-2.5 py-1 text-sm font-bold text-text-primary tabular-nums">
                    {seg.value ?? seg.state}
                    {seg.unit ?? ""}
                  </span>
                )}
              </div>

              {!isSensor && typeof seg.value === "number" && (
                <div className="flex items-center gap-3 pt-1">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={isOn ? seg.value : 0}
                    onChange={(e) => setSegmentValue(seg.id, Number(e.target.value))}
                    className="h-1.5 flex-1 cursor-pointer accent-accent3"
                  />
                  <span className="w-10 text-left text-xs text-text-muted tabular-nums">
                    {isOn ? seg.value : 0}%
                  </span>
                </div>
              )}

              {seg.description && (
                <p className="text-xs text-text-muted">{seg.description}</p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
