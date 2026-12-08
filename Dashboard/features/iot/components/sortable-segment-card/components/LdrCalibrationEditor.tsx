"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  fitLdrCalibration,
  MAX_LDR_CALIBRATION_LUX,
  MAX_LDR_CALIBRATION_POINTS,
  MIN_LDR_CALIBRATION_LUX,
  type LdrCalibrationConfig,
} from "@/features/iot/utils/analogInput";

interface LdrCalibrationEditorProps {
  calibration: LdrCalibrationConfig;
  liveRawValue?: number;
  resolution: number;
  onChange: (next: LdrCalibrationConfig) => void;
  onCommit: (next: LdrCalibrationConfig) => void;
}

export default function LdrCalibrationEditor({
  calibration,
  liveRawValue,
  resolution,
  onChange,
  onCommit,
}: LdrCalibrationEditorProps) {
  const [referenceLux, setReferenceLux] = useState("");
  const preview = fitLdrCalibration(calibration.points, resolution);
  const appliedPoints = calibration.applied?.points ?? [];
  const draftPoints = [...calibration.points].sort((left, right) => left.rawAdc - right.rawAdc);

  const draftMatchesApplied =
    calibration.applied !== null &&
    draftPoints.length === appliedPoints.length &&
    draftPoints.every((point, index) => {
      const appliedPoint = appliedPoints[index];

      return (
        appliedPoint !== undefined &&
        point.rawAdc === appliedPoint.rawAdc &&
        point.lux === appliedPoint.lux
      );
    });

  const maxRawValue = (1 << resolution) - 1;

  const isLiveRawValueValid =
    liveRawValue !== undefined &&
    Number.isFinite(liveRawValue) &&
    liveRawValue >= 0 &&
    liveRawValue <= maxRawValue;

  const isPointLimitReached = calibration.points.length >= MAX_LDR_CALIBRATION_POINTS;
  const parsedReferenceLux = Number(referenceLux);

  const isReferenceLuxValid =
    referenceLux.trim().length > 0 &&
    Number.isFinite(parsedReferenceLux) &&
    parsedReferenceLux >= MIN_LDR_CALIBRATION_LUX &&
    parsedReferenceLux <= MAX_LDR_CALIBRATION_LUX;

  const updatePoints = (points: LdrCalibrationConfig["points"]) => {
    onChange({ ...calibration, points });
  };

  const handleAddPoint = () => {
    if (!isLiveRawValueValid || !isReferenceLuxValid || isPointLimitReached) return;

    const next = {
      ...calibration,
      points: [
        ...calibration.points,
        {
          id: crypto.randomUUID(),
          lux: parsedReferenceLux,
          rawAdc: Math.round(liveRawValue ?? 0),
        },
      ],
    };

    onChange(next);
    onCommit(next);
    setReferenceLux("");
  };

  const handleApply = () => {
    if (!preview) return;

    const next = { ...calibration, applied: preview };
    onChange(next);
    onCommit(next);
  };

  const handleReset = () => {
    const next: LdrCalibrationConfig = { points: [], applied: null };
    onChange(next);
    onCommit(next);
  };

  const previewLuxValues = preview?.points.map((point) => point.lux) ?? [];
  const previewLuxMin = previewLuxValues.length > 0 ? Math.min(...previewLuxValues) : 0;
  const previewLuxMax = previewLuxValues.length > 0 ? Math.max(...previewLuxValues) : 0;

  return (
    <section className="space-y-2.5 rounded-xl border border-border-color bg-bg-primary p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-text-primary">کالیبراسیون شدت نور (LDR)</h3>
        <span className="font-mono text-xs tabular-nums text-text-secondary">
          {calibration.points.length}/{MAX_LDR_CALIBRATION_POINTS}
        </span>
      </div>

      <p className="text-xs leading-5 text-text-secondary">
        لوکس‌متر مرجع را بخوانید و ADC زنده را ثبت کنید؛ دو نقطه لازم است.
      </p>

      <div className="flex items-end gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <Label htmlFor="ldr-reference-lux" className="text-xs text-text-secondary">
            شدت نور مرجع (lux)
          </Label>
          <Input
            id="ldr-reference-lux"
            type="number"
            min={MIN_LDR_CALIBRATION_LUX}
            max={MAX_LDR_CALIBRATION_LUX}
            step="0.1"
            dir="ltr"
            value={referenceLux}
            onChange={(event) => setReferenceLux(event.target.value)}
            placeholder="مثلاً 350"
            className="h-10 bg-secondary font-mono tabular-nums text-base sm:h-8 sm:text-xs"
          />
        </div>
        <button
          type="button"
          disabled={!isLiveRawValueValid || !isReferenceLuxValid || isPointLimitReached}
          onClick={handleAddPoint}
          className="h-10 cursor-pointer rounded-lg bg-accent3 px-3 text-xs font-semibold text-accent3-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 disabled:cursor-not-allowed disabled:opacity-40 sm:h-8"
        >
          ثبت ADC فعلی
        </button>
      </div>

      <div className="flex items-center justify-between gap-2 rounded-lg bg-secondary px-2.5 py-2">
        <span className="text-xs text-text-secondary">ADC زنده</span>
        <span className="font-mono text-xs tabular-nums text-text-primary">
          {isLiveRawValueValid ? Math.round(liveRawValue ?? 0) : "دریافت نشده"}
        </span>
      </div>

      <div className="overflow-hidden rounded-lg border border-border-color">
        <div className="grid grid-cols-[1fr_1fr_auto] gap-2 border-b border-border-color px-2 py-1.5 text-xs font-semibold text-text-secondary">
          <span>لوکس مرجع</span>
          <span>مقدار ADC</span>
          <span>حذف</span>
        </div>

        {calibration.points.length === 0 ? (
          <p className="px-2 py-3 text-center text-xs text-text-secondary">
            هنوز نقطه‌ای ثبت نشده است.
          </p>
        ) : (
          <div className="max-h-40 space-y-1 overflow-y-auto p-1.5">
            {calibration.points.map((point, index) => (
              <div
                key={point.id}
                className="grid grid-cols-[1fr_1fr_auto] items-center gap-2"
              >
                <Input
                  aria-label={`لوکس مرجع نقطه ${index + 1}`}
                  type="number"
                  min={MIN_LDR_CALIBRATION_LUX}
                  max={MAX_LDR_CALIBRATION_LUX}
                  step="0.1"
                  dir="ltr"
                  value={point.lux}
                  onChange={(event) => {
                    const lux = Number(event.target.value);

                    if (
                      !Number.isFinite(lux) ||
                      lux < 0 ||
                      lux > MAX_LDR_CALIBRATION_LUX
                    ) {
                      return;
                    }

                    updatePoints(
                      calibration.points.map((item, pointIndex) =>
                        pointIndex === index ? { ...item, lux } : item,
                      ),
                    );
                  }}
                  onBlur={() => onCommit(calibration)}
                  className="h-9 min-w-0 bg-secondary px-1.5 font-mono tabular-nums text-base sm:h-7 sm:text-xs"
                />

                <Input
                  aria-label={`مقدار ADC نقطه ${index + 1}`}
                  type="number"
                  min={0}
                  max={maxRawValue}
                  step={1}
                  dir="ltr"
                  value={point.rawAdc}
                  onChange={(event) => {
                    const rawAdc = Number(event.target.value);

                    if (
                      !Number.isInteger(rawAdc) ||
                      rawAdc < 0 ||
                      rawAdc > maxRawValue
                    ) {
                      return;
                    }

                    updatePoints(
                      calibration.points.map((item, pointIndex) =>
                        pointIndex === index ? { ...item, rawAdc } : item,
                      ),
                    );
                  }}
                  onBlur={() => onCommit(calibration)}
                  className="h-9 min-w-0 bg-secondary px-1.5 font-mono tabular-nums text-base sm:h-7 sm:text-xs"
                />

                <button
                  type="button"
                  aria-label={`حذف نقطه ${index + 1}`}
                  onClick={() => {
                    const next = {
                      ...calibration,
                      points: calibration.points.filter(
                        (_, pointIndex) => pointIndex !== index,
                      ),
                    };

                    onChange(next);
                    onCommit(next);
                  }}
                  className="flex size-9 cursor-pointer items-center justify-center rounded-md text-destructive hover:bg-destructive/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 sm:size-7"
                >
                  <span aria-hidden="true">×</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {preview ? (
        <div className="space-y-1.5 rounded-lg bg-secondary p-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-text-primary">
              پیش‌نمایش منحنی کالیبراسیون
            </span>
            <span className="font-mono text-xs tabular-nums text-text-secondary">
              {preview.pointCount} نقطه
            </span>
          </div>
          <p className="text-xs text-text-secondary">
            بازه: {previewLuxMin.toFixed(1)} تا {previewLuxMax.toFixed(1)} lx · روند{" "}
            {preview.direction === "increasing" ? "صعودی" : "نزولی"}
          </p>
          <button
            type="button"
            onClick={handleApply}
            className="min-h-10 w-full cursor-pointer rounded-lg bg-accent3 px-3 text-xs font-semibold text-accent3-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 sm:min-h-8"
          >
            اعمال کالیبراسیون
          </button>
        </div>
      ) : (
        <p className="text-xs leading-5 text-text-secondary">
          {calibration.points.length < 2
            ? "حداقل دو نقطه یکتا لازم است."
            : "ADC و لوکس باید یکتا و روند آن‌ها یکنواخت باشد."}
        </p>
      )}

      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-text-secondary" role="status" aria-live="polite">
          {!calibration.applied
            ? "کالیبراسیون فعال نیست · نمایش ADC"
            : draftMatchesApplied
              ? `کالیبراسیون فعال · ${calibration.applied.pointCount} نقطه`
              : `کالیبراسیون قبلی فعال · ${calibration.applied.pointCount} نقطه`}
        </span>
        <button
          type="button"
          disabled={calibration.points.length === 0 && !calibration.applied}
          onClick={handleReset}
          className="min-h-9 cursor-pointer rounded-lg border border-border-color px-2.5 text-xs font-medium text-text-secondary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 disabled:cursor-not-allowed disabled:opacity-40"
        >
          بازنشانی
        </button>
      </div>

      {calibration.applied && !draftMatchesApplied && (
        <p className="text-[11px] leading-5 text-text-muted">
          تغییرات جدید تا زمان اعمال، روی نمایش فعلی اثر ندارند.
        </p>
      )}
      {calibration.applied && (
        <p className="text-[11px] leading-5 text-text-muted">
          بیرون از بازه کالیبراسیون، نزدیک‌ترین مقدار مرجع استفاده می‌شود.
        </p>
      )}
    </section>
  );
}
