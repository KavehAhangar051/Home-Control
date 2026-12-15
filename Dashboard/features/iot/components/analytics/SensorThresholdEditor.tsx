import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { SensorThreshold } from "./sensorThresholds";

function toFieldValue(value: number | null): string {
  return value === null ? "" : String(value);
}

function parseFieldValue(value: string): number | null {
  if (!value.trim()) return null;

  const numeric = Number(value);

  return Number.isFinite(numeric) ? numeric : null;
}

export function SensorThresholdEditor({
  threshold,
  unit,
  onChange,
  onSaved,
}: {
  threshold: SensorThreshold;
  unit: string;
  onChange: (threshold: SensorThreshold) => void;
  onSaved?: () => void;
}) {
  const editorId = useId();
  const [minValue, setMinValue] = useState(toFieldValue(threshold.min));
  const [maxValue, setMaxValue] = useState(toFieldValue(threshold.max));
  const minInvalid = minValue.trim() !== "" && parseFieldValue(minValue) === null;
  const maxInvalid = maxValue.trim() !== "" && parseFieldValue(maxValue) === null;

  useEffect(() => {
    setMinValue(toFieldValue(threshold.min));
    setMaxValue(toFieldValue(threshold.max));
  }, [threshold.min, threshold.max]);

  const save = () => {
    if (minInvalid || maxInvalid) return;

    onChange({ min: parseFieldValue(minValue), max: parseFieldValue(maxValue) });
    onSaved?.();
  };

  const clear = () => {
    onChange({ min: null, max: null });
    onSaved?.();
  };

  return (
    <div className="@container/threshold-editor min-w-0 space-y-3">
      <p id={`${editorId}-help`} className="pb-3 text-xs leading-5 text-text-secondary">
        خارج شدن مقدار از این محدوده، کارت خوانش را هشدار می‌کند. فقط در همین مرورگر ذخیره می‌شود. هر
        دو حد اختیاری هستند.
      </p>
      <div className="grid min-w-0 gap-3 @md/threshold-editor:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="sensor-threshold-min">حداقل مجاز {unit ? `(${unit})` : ""}</Label>
          <Input
            id={`${editorId}-min`}
            inputMode="decimal"
            value={minValue}
            onChange={(event) => setMinValue(event.target.value)}
            placeholder="مثلاً ۱۸"
            dir="ltr"
            aria-invalid={minInvalid || undefined}
            aria-describedby={`${editorId}-help ${editorId}-min-error`}
            className="min-h-11 text-left font-mono tabular-nums"
          />
          <p
            id={`${editorId}-min-error`}
            className={minInvalid ? "text-xs text-destructive" : "sr-only"}
          >
            {minInvalid ? "یک عدد معتبر یا مقدار خالی وارد کن." : ""}
          </p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="sensor-threshold-max">حداکثر مجاز {unit ? `(${unit})` : ""}</Label>
          <Input
            id={`${editorId}-max`}
            inputMode="decimal"
            value={maxValue}
            onChange={(event) => setMaxValue(event.target.value)}
            placeholder="مثلاً ۳۰"
            dir="ltr"
            aria-invalid={maxInvalid || undefined}
            aria-describedby={`${editorId}-help ${editorId}-max-error`}
            className="min-h-11 text-left font-mono tabular-nums"
          />
          <p
            id={`${editorId}-max-error`}
            className={maxInvalid ? "text-xs text-destructive" : "sr-only"}
          >
            {maxInvalid ? "یک عدد معتبر یا مقدار خالی وارد کن." : ""}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          onClick={save}
          disabled={minInvalid || maxInvalid}
          className="min-h-11 min-w-11"
        >
          ذخیره آستانه
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={clear}
          className="min-h-11 min-w-11"
        >
          حذف آستانه
        </Button>
      </div>
    </div>
  );
}
