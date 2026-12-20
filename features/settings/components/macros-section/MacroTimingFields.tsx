"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { MacroAction } from "@/features/iot";

interface MacroTimingFieldsProps {
  action: MacroAction;
  index: number;
  onChange: (updates: Partial<MacroAction>) => void;
}

/** Browser-side timing controls for manual dashboard macro actions. */
export function MacroTimingFields({ action, index, onChange }: MacroTimingFieldsProps) {
  const actionType = action.actionType ?? 0;
  const isPeriodic = actionType === 3;
  const isLightingEffect = action.analogMode === "effect";
  const delay = Math.min(3600, Math.max(1, action.delay ?? (isPeriodic ? 10 : 5)));
  const interval = Math.min(3600, Math.max(1, action.periodicIntervalSec ?? 1));
  const canBeTemporary = action.actionKind !== "http" && action.actionKind !== "notify";

  return (
    <div className="space-y-2 rounded-xl border border-border-color bg-bg-primary/60 p-2.5">
      <div className="space-y-1">
        <Label htmlFor={`macro-${index}-timing`} className="text-xs font-semibold">
          زمان‌بندی اجرای عملیات
        </Label>
        <Select
          id={`macro-${index}-timing`}
          value={actionType}
          onChange={(event) => {
            const parsedType = Number.parseInt(event.target.value, 10);

            const nextType: NonNullable<MacroAction["actionType"]> =
              parsedType === 1 || parsedType === 2 || parsedType === 3 ? parsedType : 0;

            if (nextType === 0) {
              onChange({ actionType: undefined, delay: undefined, periodicIntervalSec: undefined });

              return;
            }

            if (nextType === 3) {
              onChange({
                actionType: 3,
                periodicIntervalSec: interval,
                delay: Math.max(interval, delay),
              });

              return;
            }

            onChange({
              actionType: nextType,
              delay,
              periodicIntervalSec: undefined,
            });
          }}
          className="min-h-10 bg-card-bg-solid text-sm"
        >
          <option value={0}>فوری</option>
          <option value={1}>اجرا پس از تأخیر</option>
          {canBeTemporary && <option value={2}>اجرا برای مدت مشخص و بازگشت به وضعیت قبلی</option>}
          <option value={3} disabled={isLightingEffect}>
            تایمر دوره‌ای (تکرار عملیات)
          </option>
        </Select>
      </div>

      {(actionType === 1 || actionType === 2) && (
        <div className="space-y-1">
          <Label htmlFor={`macro-${index}-delay`} className="text-xs text-text-secondary">
            {actionType === 1 ? "مدت تأخیر (ثانیه)" : "مدت حفظ وضعیت (ثانیه)"}
          </Label>
          <Input
            id={`macro-${index}-delay`}
            type="number"
            dir="ltr"
            min={1}
            max={3600}
            value={delay}
            onChange={(event) => {
              const parsed = Number.parseInt(event.target.value, 10);

              if (!Number.isFinite(parsed)) return;
              onChange({ delay: Math.min(3600, Math.max(1, parsed)) });
            }}
            className="min-h-10 bg-card-bg-solid font-mono tabular-nums"
          />
        </div>
      )}

      {isPeriodic && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor={`macro-${index}-interval`} className="text-xs text-text-secondary">
              فاصله هر اجرا (ثانیه)
            </Label>
            <Input
              id={`macro-${index}-interval`}
              type="number"
              dir="ltr"
              min={1}
              max={3600}
              value={interval}
              onChange={(event) => {
                const parsed = Number.parseInt(event.target.value, 10);

                if (!Number.isFinite(parsed)) return;
                const nextInterval = Math.min(3600, Math.max(1, parsed));
                onChange({
                  periodicIntervalSec: nextInterval,
                  delay: Math.max(nextInterval, delay),
                });
              }}
              className="min-h-10 bg-card-bg-solid font-mono tabular-nums"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`macro-${index}-total`} className="text-xs text-text-secondary">
              مدت کل تکرار (ثانیه)
            </Label>
            <Input
              id={`macro-${index}-total`}
              type="number"
              dir="ltr"
              min={interval}
              max={3600}
              value={Math.max(interval, delay)}
              onChange={(event) => {
                const parsed = Number.parseInt(event.target.value, 10);

                if (!Number.isFinite(parsed)) return;
                onChange({ delay: Math.min(3600, Math.max(interval, parsed)) });
              }}
              className="min-h-10 bg-card-bg-solid font-mono tabular-nums"
            />
          </div>
        </div>
      )}

      {isPeriodic && (
        <p className="text-[11px] leading-5 text-text-muted">
          عملیات یک‌بار در شروع اجرا می‌شود و سپس در هر فاصله تکرار خواهد شد.
        </p>
      )}
      <p className="text-[11px] leading-5 text-text-muted">
        این زمان‌بندی روی داشبورد اجرا می‌شود. در تب پس‌زمینه ممکن است مرورگر اجرای تایمرها را به تأخیر بیندازد؛
        برای اجرای دقیق و مستقل پس از بستن برنامه، از قوانین سخت‌افزاری میکروکنترلر استفاده کن.
      </p>
    </div>
  );
}
