"use client";

import { Activity } from "@/components/ui/dashboard-direct-icons";
import { DEFAULT_HOLD_REPEAT_INTERVAL_MS, RULE_TRIGGER_DOUBLE_CLICK } from "@/features/iot";
import type { AnalogSegmentMeta } from "./boardCanvasHelpers";
import type { CircuitSimulationInput, CircuitSimulationResult } from "./conditionCircuitModel";

const DIGITAL_SIM_PATTERNS: ReadonlyArray<{ hold: number; label: string }> = [
  { hold: 0, label: "تک‌کلیک" },
  { hold: RULE_TRIGGER_DOUBLE_CLICK, label: "دو کلیک" },
  { hold: 3, label: "3 ثانیه" },
  { hold: 5, label: "5 ثانیه" },
  { hold: 10, label: "10 ثانیه" },
  { hold: -DEFAULT_HOLD_REPEAT_INTERVAL_MS, label: "تکرار" },
];

interface BoardWorkflowSimulationBarProps {
  isAnalog: boolean;
  isSensor: boolean;
  analogMeta: AnalogSegmentMeta | null;
  simulation: CircuitSimulationInput;
  simResult: CircuitSimulationResult;
  onSimulationChange: (patch: Partial<CircuitSimulationInput>) => void;
}

export function BoardWorkflowSimulationBar({
  isAnalog,
  isSensor,
  analogMeta,
  simulation,
  simResult,
  onSimulationChange,
}: BoardWorkflowSimulationBarProps) {
  return (
    <section
      aria-label="کنترل شبیه‌ساز آفلاین مدار"
      className="shrink-0 space-y-1.5 border-b border-success/35 bg-success/5 px-2 py-2 @min-[460px]/canvas:px-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <div className="flex min-w-0 items-center gap-1.5 text-xs font-bold text-success">
          <Activity className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="text-pretty">شبیه‌ساز آفلاین · بدون فرمان به سخت‌افزار</span>
        </div>

        <button
          type="button"
          onClick={() => onSimulationChange({ guardsPass: !simulation.guardsPass })}
          className={`min-h-9 shrink-0 cursor-pointer rounded-md border px-2 text-micro font-semibold @min-[680px]/canvas:min-h-0 @min-[680px]/canvas:py-0.5 ${
            simulation.guardsPass
              ? "border-success/50 bg-success/15 text-success"
              : "border-destructive/50 bg-destructive/10 text-destructive"
          }`}
        >
          پیش‌شرط‌ها: {simulation.guardsPass ? "برقرار" : "مسدود"}
        </button>
      </div>

      {isAnalog && analogMeta ? (
        <div className="flex items-center gap-3">
          <span className="shrink-0 text-micro font-semibold text-text-secondary">مقدار فرضی:</span>
          <input
            type="range"
            aria-label="مقدار فرضی سنسور آنالوگ برای شبیه‌سازی"
            dir="ltr"
            min={analogMeta.displayRange.min}
            max={analogMeta.displayRange.max}
            step={analogMeta.displayRange.precision > 0 ? 0.1 : 1}
            value={simulation.analogDisplayValue}
            onChange={(e) =>
              onSimulationChange({ analogDisplayValue: Number.parseFloat(e.target.value) })
            }
            className="h-11 min-w-0 flex-1 cursor-pointer accent-success @min-[680px]/canvas:h-6"
          />
          <span dir="ltr" className="min-w-16 font-mono text-xs font-bold tabular-nums">
            {analogMeta.displayRange.precision > 0
              ? simulation.analogDisplayValue.toFixed(analogMeta.displayRange.precision)
              : Math.round(simulation.analogDisplayValue)}{" "}
            {analogMeta.displayRange.unit}
          </span>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-border-color bg-card-bg-solid p-0.5">
            <button
              type="button"
              onClick={() => onSimulationChange({ digitalEdge: "high" })}
              className={`min-h-9 cursor-pointer rounded-md px-2.5 text-micro font-bold @min-[680px]/canvas:min-h-0 @min-[680px]/canvas:py-0.5 ${
                simulation.digitalEdge === "high" ? "bg-success text-white" : "text-text-secondary"
              }`}
            >
              فعال شدن (HIGH)
            </button>
            <button
              type="button"
              onClick={() => onSimulationChange({ digitalEdge: "low" })}
              className={`min-h-9 cursor-pointer rounded-md px-2.5 text-micro font-bold @min-[680px]/canvas:min-h-0 @min-[680px]/canvas:py-0.5 ${
                simulation.digitalEdge === "low" ? "bg-warning text-black" : "text-text-secondary"
              }`}
            >
              غیرفعال شدن (LOW)
            </button>
          </div>

          {!isSensor && (
            <div className="flex flex-wrap items-center gap-1">
              {DIGITAL_SIM_PATTERNS.map((pat) => (
                <button
                  key={pat.hold}
                  type="button"
                  onClick={() => onSimulationChange({ holdPattern: pat.hold })}
                  className={`min-h-9 cursor-pointer rounded-md border px-2 text-micro font-semibold @min-[680px]/canvas:min-h-0 @min-[680px]/canvas:py-0.5 ${
                    simulation.holdPattern === pat.hold
                      ? "border-accent3 bg-accent3 text-accent3-foreground"
                      : "border-border-color bg-card-bg-solid text-text-secondary"
                  }`}
                >
                  {pat.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {simResult.outputs.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-micro">
          <span className="font-semibold text-text-secondary">خروجی‌های فعال‌شده:</span>
          {simResult.outputs.map((out) => (
            <span
              key={out.key}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-medium ${
                out.active
                  ? "border-success/50 bg-success/15 text-success"
                  : "border-border-color bg-card-bg-solid text-text-muted"
              }`}
            >
              <span>{out.title}:</span>
              <strong>{out.active ? out.proportionalText || out.summary : "غیرفعال"}</strong>
            </span>
          ))}
        </div>
      )}
    </section>
  );
}
