"use client";

import { useId } from "react";
import { Tabs, TabsList, TabsTrigger } from "@/components/motion/tabs";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { MacroAction } from "@/features/iot";

interface MacroTimingFieldsProps {
  action: MacroAction;
  index: number;
  onChange: (updates: Partial<MacroAction>) => void;
}

const MAX_TIMING_SEC = 3600;

function clampSeconds(raw: string, fallback: number): number {
  const parsed = Number(raw);

  if (!Number.isFinite(parsed)) return fallback;

  return Math.min(MAX_TIMING_SEC, Math.max(1, Math.round(parsed)));
}

export function MacroTimingFields({ action, index, onChange }: MacroTimingFieldsProps) {
  const baseId = useId();
  const delayInputId = `${baseId}-delay`;
  const intervalInputId = `${baseId}-interval`;

  const actionType = action.actionType ?? 0;
  const delaySec = Math.min(MAX_TIMING_SEC, Math.max(1, Math.round(action.delay ?? 5)));
  const intervalSec = Math.min(
    MAX_TIMING_SEC,
    Math.max(1, Math.round(action.periodicIntervalSec ?? 1)),
  );

  const handleModeChange = (value: string) => {
    const nextType = Number(value) as 0 | 1 | 2 | 3;

    if (nextType === actionType) return;

    if (nextType === 0) {
      onChange({ actionType: 0, delay: undefined, periodicIntervalSec: undefined });

      return;
    }

    if (nextType === 3) {
      onChange({
        actionType: 3,
        delay: delaySec,
        periodicIntervalSec: intervalSec,
      });

      return;
    }

    onChange({
      actionType: nextType,
      delay: delaySec,
      periodicIntervalSec: undefined,
    });
  };

  return (
    <fieldset className="min-w-0 space-y-2 rounded-xl border border-border-color bg-bg-primary p-2.5">
      <legend className="px-1 text-xs font-semibold text-text-secondary">
        زمان‌بندی اجرای عملیات {index}
      </legend>

      <Tabs value={String(actionType)} onValueChange={handleModeChange}>
        <TabsList className="grid h-auto w-full grid-cols-2 gap-1 p-1 sm:grid-cols-4">
          <TabsTrigger value="0" className="min-h-9 text-xs font-semibold">
            فوری
          </TabsTrigger>
          <TabsTrigger value="1" className="min-h-9 text-xs font-semibold">
            با تأخیر
          </TabsTrigger>
          <TabsTrigger value="2" className="min-h-9 text-xs font-semibold">
            موقت
          </TabsTrigger>
          <TabsTrigger value="3" className="min-h-9 text-xs font-semibold">
            دوره‌ای
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {actionType !== 0 && (
        <div
          className={`grid gap-2 ${actionType === 3 ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1"}`}
        >
          <div className="min-w-0 space-y-1">
            <Label htmlFor={delayInputId} className="text-xs text-text-secondary">
              {actionType === 1
                ? "تأخیر تا اجرا (ثانیه)"
                : actionType === 2
                  ? "مدت نگهداری پیش از بازگشت (ثانیه)"
                  : "مدت کل اجرای دوره‌ای (ثانیه)"}
            </Label>
            <Input
              id={delayInputId}
              type="number"
              dir="ltr"
              min={1}
              max={MAX_TIMING_SEC}
              step={1}
              value={delaySec}
              onChange={(e) => onChange({ delay: clampSeconds(e.target.value, delaySec) })}
              className="h-10 font-mono text-sm tabular-nums"
            />
          </div>

          {actionType === 3 && (
            <div className="min-w-0 space-y-1">
              <Label htmlFor={intervalInputId} className="text-xs text-text-secondary">
                فاصله هر تکرار (ثانیه)
              </Label>
              <Input
                id={intervalInputId}
                type="number"
                dir="ltr"
                min={1}
                max={MAX_TIMING_SEC}
                step={1}
                value={intervalSec}
                onChange={(e) =>
                  onChange({ periodicIntervalSec: clampSeconds(e.target.value, intervalSec) })
                }
                className="h-10 font-mono text-sm tabular-nums"
              />
            </div>
          )}
        </div>
      )}
    </fieldset>
  );
}
