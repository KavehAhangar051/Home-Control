import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
}: {
  threshold: SensorThreshold;
  unit: string;
  onChange: (threshold: SensorThreshold) => void;
}) {
  const [minValue, setMinValue] = useState(toFieldValue(threshold.min));
  const [maxValue, setMaxValue] = useState(toFieldValue(threshold.max));

  useEffect(() => {
    setMinValue(toFieldValue(threshold.min));
    setMaxValue(toFieldValue(threshold.max));
  }, [threshold.min, threshold.max]);

  const save = () => onChange({ min: parseFieldValue(minValue), max: parseFieldValue(maxValue) });
  const clear = () => onChange({ min: null, max: null });

  return (
    <Card className="border-border-color bg-card-bg">
      <CardHeader className="pb-3">
        <CardTitle className="text-base text-text-primary">آستانه هشدار</CardTitle>
        <p className="text-xs leading-5 text-text-secondary">
          اگر مقدار فعلی از این محدوده خارج شود، کارت خلاصه هشدار می‌دهد. همه چیز فقط در همین مرورگر ذخیره می‌شود.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="sensor-threshold-min">حداقل مجاز {unit ? `(${unit})` : ""}</Label>
            <Input
              id="sensor-threshold-min"
              inputMode="decimal"
              value={minValue}
              onChange={(event) => setMinValue(event.target.value)}
              placeholder="مثلاً ۱۸"
              dir="ltr"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sensor-threshold-max">حداکثر مجاز {unit ? `(${unit})` : ""}</Label>
            <Input
              id="sensor-threshold-max"
              inputMode="decimal"
              value={maxValue}
              onChange={(event) => setMaxValue(event.target.value)}
              placeholder="مثلاً ۳۰"
              dir="ltr"
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" onClick={save}>ذخیره آستانه</Button>
          <Button type="button" size="sm" variant="outline" onClick={clear}>حذف آستانه</Button>
        </div>
      </CardContent>
    </Card>
  );
}
