"use client";

import { useId, useRef, useState } from "react";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  clampSliderValue,
  computeRangeTrackGeometry,
  normalizeSliderDomain,
  panRangeWindow,
  trackRatioToValue,
  valueToTrackPercent,
} from "./rangeSliderMath";

type RangeTone = "accent" | "success" | "warning" | "danger" | "neutral";

type DragTarget = "min" | "max" | "window" | "hyst" | null;

interface ToneBarStyle {
  fillClass: string;
  thumbRingClass: string;
  badgeClass: string;
}

interface AnalogRangeBarSliderProps {
  domainMin: number;
  domainMax: number;
  minValue: number;
  maxValue: number;
  hysteresis?: number;
  maxHysteresis?: number;
  liveValue?: number;
  unit?: string;
  precision?: number;
  tone?: RangeTone;
  compact?: boolean;
  ariaLabelPrefix?: string;
  onRangeChange: (nextMin: number, nextMax: number) => void;
  onHysteresisChange?: (nextHyst: number) => void;
}

function getToneBarStyle(tone: RangeTone, isLiveInside: boolean): ToneBarStyle {
  if (isLiveInside) {
    return {
      fillClass: "bg-success/80",
      thumbRingClass: "border-success text-success",
      badgeClass: "border-success/40 bg-success/10 text-success",
    };
  }

  switch (tone) {
    case "warning":
      return {
        fillClass: "bg-warning/75",
        thumbRingClass: "border-warning text-warning",
        badgeClass: "border-warning/40 bg-warning/10 text-warning",
      };
    case "danger":
      return {
        fillClass: "bg-destructive/75",
        thumbRingClass: "border-destructive text-destructive",
        badgeClass: "border-destructive/40 bg-destructive/10 text-destructive",
      };
    case "neutral":
      return {
        fillClass: "bg-text-secondary/65",
        thumbRingClass: "border-text-secondary text-text-secondary",
        badgeClass: "border-border-color bg-bg-main text-text-secondary",
      };
    case "success":
      return {
        fillClass: "bg-success/70",
        thumbRingClass: "border-success text-success",
        badgeClass: "border-success/40 bg-success/10 text-success",
      };
    default:
      return {
        fillClass: "bg-accent3/75",
        thumbRingClass: "border-accent3 text-accent3",
        badgeClass: "border-accent3/40 bg-accent3/10 text-accent3",
      };
  }
}

export function AnalogRangeBarSlider({
  domainMin,
  domainMax,
  minValue,
  maxValue,
  hysteresis = 0,
  maxHysteresis = 0,
  liveValue,
  unit = "ADC",
  precision = 0,
  tone = "success",
  compact = false,
  ariaLabelPrefix = "بازه",
  onRangeChange,
  onHysteresisChange,
}: AnalogRangeBarSliderProps) {
  const baseId = useId();
  const reduceMotion = useDashboardReducedMotion();
  const trackRef = useRef<HTMLDivElement>(null);
  const hystTrackRef = useRef<HTMLDivElement>(null);
  const panAnchorRef = useRef<{ startValue: number; initMin: number; initMax: number } | null>(
    null,
  );
  const [dragging, setDragging] = useState<DragTarget>(null);
  const [showExactInputs, setShowExactInputs] = useState(false);

  const domain = normalizeSliderDomain(domainMin, domainMax, precision);
  const orderedMin = clampSliderValue(
    Math.min(minValue, maxValue),
    domain.min,
    domain.max,
    precision,
  );
  const orderedMax = clampSliderValue(
    Math.max(minValue, maxValue),
    domain.min,
    domain.max,
    precision,
  );
  const safeMaxHyst = Math.max(0, maxHysteresis);
  const safeHyst = clampSliderValue(hysteresis, 0, safeMaxHyst > 0 ? safeMaxHyst : 1, precision);

  const geom = computeRangeTrackGeometry({
    domainMin: domain.min,
    domainMax: domain.max,
    minValue: orderedMin,
    maxValue: orderedMax,
    hysteresis: safeMaxHyst > 0 ? safeHyst : 0,
    ...(liveValue !== undefined ? { liveValue } : {}),
  });

  const formatVal = (val: number) =>
    precision > 0 ? Number(val.toFixed(precision)).toString() : String(Math.round(val));

  const toneStyle = getToneBarStyle(tone, geom.isLiveInside);
  const spanValue = Math.max(0, orderedMax - orderedMin);

  const ratioFromClientX = (el: HTMLElement | null, clientX: number): number => {
    if (!el) return 0;

    const rect = el.getBoundingClientRect();

    if (rect.width <= 0) return 0;

    return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  };

  const applyThumbValue = (which: "min" | "max", nextVal: number) => {
    const clamped = clampSliderValue(nextVal, domain.min, domain.max, precision);

    if (which === "min") {
      onRangeChange(Math.min(clamped, orderedMax), Math.max(clamped, orderedMax));

      return;
    }

    onRangeChange(Math.min(orderedMin, clamped), Math.max(orderedMin, clamped));
  };

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const ratio = ratioFromClientX(trackRef.current, e.clientX);
    const pointerVal = trackRatioToValue(ratio, domain.min, domain.max, precision);

    const target: "min" | "max" =
      Math.abs(pointerVal - orderedMin) <= Math.abs(pointerVal - orderedMax) ? "min" : "max";

    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(target);
    applyThumbValue(target, pointerVal);
  };

  const handleThumbPointerDown = (
    which: "min" | "max",
    e: React.PointerEvent<HTMLButtonElement>,
  ) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(which);
  };

  const handleWindowPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const ratio = ratioFromClientX(trackRef.current, e.clientX);
    const startValue = trackRatioToValue(ratio, domain.min, domain.max, precision);

    panAnchorRef.current = { startValue, initMin: orderedMin, initMax: orderedMax };
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging("window");
  };

  const handleTrackPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (!dragging || dragging === "hyst") return;

    const ratio = ratioFromClientX(trackRef.current, e.clientX);
    const pointerVal = trackRatioToValue(ratio, domain.min, domain.max, precision);

    if (dragging === "window" && panAnchorRef.current) {
      const delta = pointerVal - panAnchorRef.current.startValue;

      const [nextMin, nextMax] = panRangeWindow(
        panAnchorRef.current.initMin,
        panAnchorRef.current.initMax,
        delta,
        domain.min,
        domain.max,
        precision,
      );

      onRangeChange(nextMin, nextMax);

      return;
    }

    if (dragging === "min" || dragging === "max") {
      applyThumbValue(dragging, pointerVal);
    }
  };

  const stopDragging = () => {
    panAnchorRef.current = null;
    setDragging(null);
  };

  const handleThumbKeyDown = (which: "min" | "max", e: React.KeyboardEvent<HTMLButtonElement>) => {
    const current = which === "min" ? orderedMin : orderedMax;
    const coarse = e.shiftKey ? domain.step * 10 : domain.step;

    switch (e.key) {
      case "ArrowRight":
      case "ArrowUp":
        e.preventDefault();
        applyThumbValue(which, current + coarse);
        break;
      case "ArrowLeft":
      case "ArrowDown":
        e.preventDefault();
        applyThumbValue(which, current - coarse);
        break;
      case "PageUp":
        e.preventDefault();
        applyThumbValue(which, current + domain.span * 0.1);
        break;
      case "PageDown":
        e.preventDefault();
        applyThumbValue(which, current - domain.span * 0.1);
        break;
      case "Home":
        e.preventDefault();
        applyThumbValue(which, domain.min);
        break;
      case "End":
        e.preventDefault();
        applyThumbValue(which, domain.max);
        break;
    }
  };

  const handleHystPointer = (clientX: number) => {
    if (!onHysteresisChange || safeMaxHyst <= 0) return;

    const ratio = ratioFromClientX(hystTrackRef.current, clientX);
    const nextHyst = trackRatioToValue(ratio, 0, safeMaxHyst, precision);

    onHysteresisChange(nextHyst);
  };

  const hystPct = safeMaxHyst > 0 ? valueToTrackPercent(safeHyst, 0, safeMaxHyst) : 0;

  return (
    <div className="space-y-2 rounded-xl border border-border-color/70 bg-bg-main/45 p-2.5">
      {/* Live Visual Header Summary */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            dir="ltr"
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-xs font-bold tabular-nums ${toneStyle.badgeClass}`}
          >
            <span>{formatVal(orderedMin)}</span>
            <span className="opacity-60">–</span>
            <span>{formatVal(orderedMax)}</span>
            <span className="text-xs font-normal opacity-80">{unit}</span>
          </span>
          <span className="text-xs text-text-muted">
            (عرض:{" "}
            <b dir="ltr" className="font-mono tabular-nums">
              {formatVal(spanValue)}
            </b>{" "}
            {unit})
          </span>
        </div>

        <div className="flex items-center gap-2">
          {liveValue !== undefined && Number.isFinite(liveValue) && (
            <span
              className={`inline-flex items-center gap-1 text-xs font-semibold ${
                geom.isLiveInside ? "text-success" : "text-text-muted"
              }`}
            >
              <span
                className={`size-1.5 rounded-full ${
                  geom.isLiveInside ? "bg-success" : "bg-text-muted/60"
                }`}
              />
              <span>فعلی:</span>
              <b dir="ltr" className="font-mono tabular-nums text-text-primary">
                {formatVal(liveValue)}
              </b>
            </span>
          )}
          <button
            type="button"
            onClick={() => setShowExactInputs((prev) => !prev)}
            className="cursor-pointer rounded-md border border-border-color/80 bg-card-bg-solid px-1.5 py-0.5 text-xs font-semibold text-text-secondary transition-colors hover:border-accent3 hover:text-accent3"
          >
            {showExactInputs ? "بستن عدد" : "ورود دقیق"}
          </button>
        </div>
      </div>

      {/* Main Dual-Thumb Interactive Track */}
      <div className={compact ? "pt-4 pb-1" : "pt-5 pb-1"}>
        <div
          ref={trackRef}
          dir="ltr"
          onPointerDown={handleTrackPointerDown}
          onPointerMove={handleTrackPointerMove}
          onPointerUp={stopDragging}
          onPointerCancel={stopDragging}
          className="relative flex h-9 cursor-pointer touch-none select-none items-center"
        >
          {/* Base Rail */}
          <div className="relative h-3 w-full overflow-hidden rounded-full border border-border-color bg-card-bg-solid">
            {/* Subtle calibration ticks */}
            {[25, 50, 75].map((pct) => (
              <span
                key={pct}
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 w-px bg-border-color/70"
                style={{ left: `${pct}%` }}
              />
            ))}

            {/* Left & Right Hysteresis Halos */}
            {geom.leftHystWidthPct > 0 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 border-l border-dashed border-warning/70 bg-warning/20"
                style={{ left: `${geom.leftHystPct}%`, width: `${geom.leftHystWidthPct}%` }}
              />
            )}
            {geom.rightHystWidthPct > 0 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 border-r border-dashed border-warning/70 bg-warning/20"
                style={{ left: `${geom.rightHystStartPct}%`, width: `${geom.rightHystWidthPct}%` }}
              />
            )}
          </div>

          {/* Draggable Active Window Band */}
          <div
            aria-hidden="true"
            title="برای جابه‌جایی کل بازه بکش"
            onPointerDown={handleWindowPointerDown}
            onPointerMove={handleTrackPointerMove}
            onPointerUp={stopDragging}
            onPointerCancel={stopDragging}
            className={`absolute h-3.5 rounded-full ${toneStyle.fillClass} ${
              dragging === "window" ? "cursor-grabbing brightness-110" : "cursor-grab"
            } ${reduceMotion ? "" : "transition-[filter] duration-150"}`}
            style={{
              left: `${geom.minPct}%`,
              width: `${Math.max(1.2, geom.bandWidthPct)}%`,
            }}
          />

          {/* Live Sensor Marker */}
          {geom.livePct !== null && (
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute top-1 bottom-1 z-10 w-0.5 -translate-x-1/2 rounded-full ${
                geom.isLiveInside
                  ? "bg-success shadow-[0_0_6px_var(--success)]"
                  : "bg-text-primary/85 shadow-[0_0_0_1px_var(--bg-main)]"
              }`}
              style={{ left: `${geom.livePct}%` }}
            />
          )}

          {/* Min Handle Thumb */}
          <button
            type="button"
            role="slider"
            aria-label={`حداقل ${ariaLabelPrefix} (${unit})`}
            aria-valuemin={domain.min}
            aria-valuemax={orderedMax}
            aria-valuenow={orderedMin}
            onPointerDown={(e) => handleThumbPointerDown("min", e)}
            onPointerMove={handleTrackPointerMove}
            onPointerUp={stopDragging}
            onPointerCancel={stopDragging}
            onKeyDown={(e) => handleThumbKeyDown("min", e)}
            className={`group absolute top-1/2 z-20 flex size-5 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize items-center justify-center rounded-full border-2 bg-bg-primary shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3 ${
              toneStyle.thumbRingClass
            } ${dragging === "min" ? "scale-115 z-30 shadow-lg" : "can-hover:hover:scale-110"} ${
              reduceMotion
                ? ""
                : "transition-transform duration-150 ease-[var(--ease-out)] motion-reduce:transition-none"
            }`}
            style={{ left: `${geom.minPct}%` }}
          >
            <span className="size-1.5 rounded-full bg-current" />
            <span
              className={`pointer-events-none absolute -top-6 rounded bg-bg-primary px-1.5 py-0.5 font-mono text-xs font-bold tabular-nums text-text-primary shadow-sm ring-1 ring-border-color transition-opacity duration-120 ease-[var(--ease-out)] motion-reduce:transition-none ${
                dragging === "min" || dragging === "window"
                  ? "opacity-100"
                  : "opacity-0 can-hover:group-hover:opacity-100 group-focus-visible:opacity-100"
              }`}
            >
              {formatVal(orderedMin)}
            </span>
          </button>

          {/* Max Handle Thumb */}
          <button
            type="button"
            role="slider"
            aria-label={`حداکثر ${ariaLabelPrefix} (${unit})`}
            aria-valuemin={orderedMin}
            aria-valuemax={domain.max}
            aria-valuenow={orderedMax}
            onPointerDown={(e) => handleThumbPointerDown("max", e)}
            onPointerMove={handleTrackPointerMove}
            onPointerUp={stopDragging}
            onPointerCancel={stopDragging}
            onKeyDown={(e) => handleThumbKeyDown("max", e)}
            className={`group absolute top-1/2 z-20 flex size-5 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize items-center justify-center rounded-full border-2 bg-bg-primary shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3 ${
              toneStyle.thumbRingClass
            } ${dragging === "max" ? "scale-115 z-30 shadow-lg" : "can-hover:hover:scale-110"} ${
              reduceMotion
                ? ""
                : "transition-transform duration-150 ease-[var(--ease-out)] motion-reduce:transition-none"
            }`}
            style={{ left: `${geom.maxPct}%` }}
          >
            <span className="size-1.5 rounded-full bg-current" />
            <span
              className={`pointer-events-none absolute -top-6 rounded bg-bg-primary px-1.5 py-0.5 font-mono text-xs font-bold tabular-nums text-text-primary shadow-sm ring-1 ring-border-color transition-opacity duration-120 ease-[var(--ease-out)] motion-reduce:transition-none ${
                dragging === "max" || dragging === "window"
                  ? "opacity-100"
                  : "opacity-0 can-hover:group-hover:opacity-100 group-focus-visible:opacity-100"
              }`}
            >
              {formatVal(orderedMax)}
            </span>
          </button>
        </div>

        {/* Scale Bounds Footer */}
        <div
          dir="ltr"
          className="flex items-center justify-between font-mono text-xs tabular-nums text-text-muted"
        >
          <span>
            {formatVal(domain.min)} {unit}
          </span>
          <span>
            {formatVal(domain.min + domain.span * 0.5)} {unit}
          </span>
          <span>
            {formatVal(domain.max)} {unit}
          </span>
        </div>
      </div>

      {/* Graphical Hysteresis Track (when handler provided) */}
      {onHysteresisChange && safeMaxHyst > 0 && (
        <div className="space-y-1 border-t border-border-color/50 pt-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-text-secondary">
              باند هیسترزیس (جلوگیری از لرزش لبه‌ها)
            </span>
            <span dir="ltr" className="font-mono font-bold tabular-nums text-warning">
              ±{formatVal(safeHyst)} {unit}
            </span>
          </div>
          <div
            ref={hystTrackRef}
            dir="ltr"
            role="slider"
            tabIndex={0}
            aria-label={`هیسترزیس ${ariaLabelPrefix} (${unit})`}
            aria-valuemin={0}
            aria-valuemax={safeMaxHyst}
            aria-valuenow={safeHyst}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              setDragging("hyst");
              handleHystPointer(e.clientX);
            }}
            onPointerMove={(e) => {
              if (dragging === "hyst") handleHystPointer(e.clientX);
            }}
            onPointerUp={stopDragging}
            onPointerCancel={stopDragging}
            onKeyDown={(e) => {
              const coarse = e.shiftKey ? domain.step * 10 : domain.step;

              if (e.key === "ArrowRight" || e.key === "ArrowUp") {
                e.preventDefault();
                onHysteresisChange(clampSliderValue(safeHyst + coarse, 0, safeMaxHyst, precision));
              } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
                e.preventDefault();
                onHysteresisChange(clampSliderValue(safeHyst - coarse, 0, safeMaxHyst, precision));
              }
            }}
            className="relative flex h-7 cursor-pointer touch-none select-none items-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-warning"
          >
            <div className="relative h-2 w-full overflow-hidden rounded-full border border-border-color bg-card-bg-solid">
              <div className="h-full rounded-full bg-warning/75" style={{ width: `${hystPct}%` }} />
            </div>
            <span
              className={`pointer-events-none absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-warning bg-bg-primary shadow-sm ${
                dragging === "hyst" ? "scale-115" : ""
              }`}
              style={{ left: `${hystPct}%` }}
            />
          </div>
        </div>
      )}

      {/* Optional Exact Numeric Fine-Tuning Row (collapsed by default for visual cleanliness) */}
      {showExactInputs && (
        <div
          className={`grid gap-2 border-t border-border-color/50 pt-2 ${
            onHysteresisChange && safeMaxHyst > 0 ? "grid-cols-3" : "grid-cols-2"
          }`}
        >
          <div className="min-w-0 space-y-1">
            <Label htmlFor={`${baseId}-exact-min`} className="text-xs text-text-secondary">
              حداقل ({unit})
            </Label>
            <Input
              id={`${baseId}-exact-min`}
              type="number"
              dir="ltr"
              min={domain.min}
              max={orderedMax}
              step={domain.step}
              value={Number(orderedMin.toFixed(precision))}
              onChange={(e) => {
                const parsed = Number.parseFloat(e.target.value);

                if (Number.isFinite(parsed)) {
                  applyThumbValue("min", parsed);
                }
              }}
              className="h-9 bg-card-bg-solid px-2 text-left font-mono text-xs tabular-nums"
            />
          </div>
          <div className="min-w-0 space-y-1">
            <Label htmlFor={`${baseId}-exact-max`} className="text-xs text-text-secondary">
              حداکثر ({unit})
            </Label>
            <Input
              id={`${baseId}-exact-max`}
              type="number"
              dir="ltr"
              min={orderedMin}
              max={domain.max}
              step={domain.step}
              value={Number(orderedMax.toFixed(precision))}
              onChange={(e) => {
                const parsed = Number.parseFloat(e.target.value);

                if (Number.isFinite(parsed)) {
                  applyThumbValue("max", parsed);
                }
              }}
              className="h-9 bg-card-bg-solid px-2 text-left font-mono text-xs tabular-nums"
            />
          </div>
          {onHysteresisChange && safeMaxHyst > 0 && (
            <div className="min-w-0 space-y-1">
              <Label htmlFor={`${baseId}-exact-hyst`} className="text-xs text-text-secondary">
                هیسترزیس
              </Label>
              <Input
                id={`${baseId}-exact-hyst`}
                type="number"
                dir="ltr"
                min={0}
                max={safeMaxHyst}
                step={domain.step}
                value={Number(safeHyst.toFixed(precision))}
                onChange={(e) => {
                  const parsed = Number.parseFloat(e.target.value);

                  if (Number.isFinite(parsed)) {
                    onHysteresisChange(clampSliderValue(parsed, 0, safeMaxHyst, precision));
                  }
                }}
                className="h-9 bg-card-bg-solid px-2 text-left font-mono text-xs tabular-nums"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
