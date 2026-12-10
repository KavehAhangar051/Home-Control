import { useId, useRef, useState } from "react";
import { Info } from "@/components/ui/hugeicons-groups/controls";
import { Plus } from "@/components/ui/hugeicons-groups/shell";
import { useIoTStore } from "@/features/iot";
import {
  isReadOnlyInputSegment,
  MAX_RULE_ACTIONS_PER_SIDE,
  RULE_TRIGGER_DOUBLE_CLICK,
} from "@/features/iot";
import { clampPwmResolution, isAnalogOutputSegment, percentToAnalogDuty } from "@/features/iot";
import { type ConditionAction, ConditionActionItem } from "./ConditionActionItem";

const TRIGGER_QUICK_ADD_OPTIONS: ReadonlyArray<{ hold: number; label: string }> = [
  { hold: 0, label: "تک‌کلیک" },
  { hold: RULE_TRIGGER_DOUBLE_CLICK, label: "دابل‌کلیک" },
  { hold: 3, label: "۳ ثانیه" },
  { hold: 5, label: "۵ ثانیه" },
  { hold: 10, label: "۱۰ ثانیه" },
];

interface Props {
  type: "high" | "low";
  inputPin: string;
  actions: ConditionAction[];
  isDigitalSensor?: boolean;
  onUpdate: (actions: ConditionAction[]) => void;
}

export function ConditionActionsList({
  type,
  inputPin,
  actions,
  isDigitalSensor = false,
  onUpdate,
}: Props) {
  const keyCounterRef = useRef(actions.length);

  const [rowKeys, setRowKeys] = useState<string[]>(() => actions.map((_, pos) => `act-${pos}`));

  const segments = useIoTStore((state) => state.segments);
  const pinsPwmResolution = useIoTStore((state) => state.pinsPwmResolution);
  const showToast = useIoTStore((state) => state.showToast);
  const isHigh = type === "high";
  const headingId = useId();
  const colorClasses = isHigh ? "text-accent3" : "text-text-primary";
  const bgClass = isHigh ? "bg-accent3" : "bg-text-muted";

  const borderClass = isHigh ? "border-accent3-transparent" : "border-border-color";

  const containerBg = isHigh ? "bg-accent3-transparent" : "bg-bg-primary/40";

  const quickAddOptions = isDigitalSensor
    ? [{ hold: 0, label: "تغییر وضعیت" }]
    : TRIGGER_QUICK_ADD_OPTIONS;

  const hasSingleClick = actions.some((action) => action.reqHold === 0);
  const hasDoubleClick = actions.some((action) => action.reqHold === RULE_TRIGGER_DOUBLE_CLICK);
  const hasClickCoexistence = !isDigitalSensor && hasSingleClick && hasDoubleClick;
  const canAddMore = actions.length < MAX_RULE_ACTIONS_PER_SIDE;

  const addAction = (preferredHold?: number) => {
    if (!canAddMore) {
      showToast(`حداکثر ${MAX_RULE_ACTIONS_PER_SIDE} عملیات برای هر وضعیت مجاز است`, "error");

      return;
    }

    const defaultHold = isDigitalSensor
      ? 0
      : preferredHold !== undefined
        ? preferredHold
        : actions.length > 0
          ? actions[actions.length - 1].reqHold
          : 0;

    const defaultOutput = segments.find(
      (seg) =>
        seg.type !== "placeholder" &&
        !isReadOnlyInputSegment(seg) &&
        seg.pin.trim().length > 0 &&
        seg.pin.trim() !== inputPin.trim(),
    );

    const targetPin = defaultOutput?.pin.trim() ?? "";
    const isAnalogTarget = isAnalogOutputSegment(defaultOutput);

    const resolution = clampPwmResolution(
      pinsPwmResolution[targetPin] ?? defaultOutput?.pwmResolution,
    );

    const nextKey = `act-${++keyCounterRef.current}`;
    setRowKeys((prev) => [...prev.slice(0, actions.length), nextKey]);
    onUpdate([
      ...actions,
      isAnalogTarget
        ? {
            reqHold: defaultHold,
            targetPin,
            actionOn: true,
            analogMode: "set",
            targetValue: percentToAnalogDuty(50, resolution),
            actionType: 0,
            delay: 0,
          }
        : { reqHold: defaultHold, targetPin, actionOn: true, actionType: 0, delay: 0 },
    ]);
  };

  const removeAction = (index: number) => {
    setRowKeys((prev) => prev.filter((_, i) => i !== index));
    const next = [...actions];
    next.splice(index, 1);
    onUpdate(next);
  };

  const updateAction = (index: number, updates: Partial<ConditionAction>) => {
    const next = [...actions];
    next[index] = { ...next[index], ...updates };
    onUpdate(next);
  };

  return (
    <section
      aria-labelledby={headingId}
      className={`rounded-xl border p-3.5 sm:p-4 ${borderClass} ${containerBg}`}
    >
      <div className="mb-2.5 flex flex-col gap-2.5 sm:mb-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-2">
        <div className="flex items-center gap-2">
          <h4
            id={headingId}
            className={`${colorClasses} flex items-center gap-1.5 text-xs font-bold leading-snug sm:gap-2 sm:text-[13px]`}
          >
            <span aria-hidden="true" className={`size-1.5 rounded-full sm:size-2 ${bgClass}`} />
            هنگام {isHigh ? "فعال شدن" : "غیرفعال شدن"}
          </h4>
          <span
            dir="ltr"
            className="rounded-md border border-border-color bg-card-bg-solid px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-text-muted sm:px-2 sm:text-[11px]"
          >
            {actions.length}/{MAX_RULE_ACTIONS_PER_SIDE}
          </span>
        </div>
        <button
          type="button"
          onClick={() => addAction()}
          disabled={!canAddMore}
          className={`flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3 disabled:opacity-50 sm:w-auto sm:gap-2 sm:text-sm ${
            isHigh
              ? "border-accent3 text-accent3 hover:bg-accent3 hover:text-accent3-foreground"
              : "border-border-color text-text-primary hover:border-accent3 hover:text-accent3"
          }`}
        >
          <Plus aria-hidden="true" className="size-3" /> افزودن عملیات
        </button>
      </div>

      <div className="mb-2.5 sm:mb-3">
        <span className="mb-1.5 block text-[11px] font-medium text-text-muted sm:text-xs">
          افزودن سریع برای حالت:
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          {quickAddOptions.map((opt) => {
            const count = actions.filter((a) => a.reqHold === opt.hold).length;

            return (
              <button
                key={opt.hold}
                type="button"
                disabled={!canAddMore}
                onClick={() => addAction(opt.hold)}
                className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3 disabled:opacity-45 sm:gap-2 sm:px-3 sm:py-2 sm:text-xs ${
                  count > 0
                    ? "border-accent3/50 bg-accent3/10 text-accent3 hover:bg-accent3/20"
                    : "border-border-color bg-card-bg-solid text-text-secondary hover:border-accent3/40 hover:text-text-primary"
                }`}
              >
                <Plus aria-hidden="true" className="size-2.5" />
                <span>{opt.label}</span>
                {count > 0 && (
                  <span className="rounded bg-accent3/20 px-1 font-mono text-[10px] tabular-nums">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {hasClickCoexistence && (
        <div
          role="note"
          className="mb-2.5 flex items-start gap-2 rounded-lg border border-warning/40 bg-warning-soft px-2.5 py-2 text-[11px] leading-relaxed text-amber-800 sm:mb-3 sm:rounded-xl sm:px-3 sm:text-xs dark:text-amber-300"
        >
          <Info aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 sm:size-4" />
          <p className="leading-relaxed">
            هنگام ترکیب تک‌کلیک و دابل‌کلیک روی یک کلید، اجرای تک‌کلیک با تأخیر ۴۰۰ میلی‌ثانیه برای
            تشخیص کلیک دوم انجام می‌شود.
          </p>
        </div>
      )}
      {actions.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border-color bg-card-bg-solid px-3 py-3.5 text-center text-[11px] text-text-tertiary sm:py-4 sm:text-xs">
          برای این وضعیت عملیاتی ثبت نشده است.
        </div>
      ) : (
        <div className="space-y-2.5 sm:space-y-3">
          {actions.map((action, idx) => (
            <ConditionActionItem
              key={rowKeys[idx] ?? `act-${idx}`}
              action={action}
              idx={idx}
              inputPin={inputPin}
              digitalSensor={isDigitalSensor}
              canAddSameTrigger={canAddMore}
              onAddSameTrigger={() => addAction(isDigitalSensor ? 0 : action.reqHold)}
              onRemove={() => removeAction(idx)}
              onUpdate={(updates) => updateAction(idx, updates)}
            />
          ))}
        </div>
      )}
    </section>
  );
}
