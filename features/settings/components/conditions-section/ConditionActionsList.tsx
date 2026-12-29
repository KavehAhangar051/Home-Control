import { useId, useRef, useState } from "react";
import { Info } from "@/components/ui/hugeicons-groups/controls";
import { Plus } from "@/components/ui/hugeicons-groups/shell";
import {
  clampPwmResolution,
  DEFAULT_HOLD_REPEAT_INTERVAL_MS,
  isAnalogOutputSegment,
  isHoldRepeatTrigger,
  isReadOnlyInputSegment,
  MAX_RULE_ACTIONS_PER_SIDE,
  percentToAnalogDuty,
  RULE_TRIGGER_DOUBLE_CLICK,
  useIoTStore,
} from "@/features/iot";
import { type ConditionAction, ConditionActionItem } from "./ConditionActionItem";

const TRIGGER_QUICK_ADD_OPTIONS: ReadonlyArray<{ hold: number; label: string }> = [
  { hold: 0, label: "تک‌کلیک" },
  { hold: RULE_TRIGGER_DOUBLE_CLICK, label: "دو کلیک" },
  { hold: 3, label: "3 ثانیه" },
  { hold: 5, label: "5 ثانیه" },
  { hold: 10, label: "10 ثانیه" },
  { hold: -DEFAULT_HOLD_REPEAT_INTERVAL_MS, label: "تکرار پیوسته" },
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

  const containerBg = isHigh ? "bg-accent3-transparent" : "bg-bg-primary/40";

  const quickAddOptions = isDigitalSensor
    ? [{ hold: 0, label: "تغییر وضعیت" }]
    : TRIGGER_QUICK_ADD_OPTIONS;

  const hasSingleClick = actions.some((action) => action.reqHold === 0);
  const hasDoubleClick = actions.some((action) => action.reqHold === RULE_TRIGGER_DOUBLE_CLICK);
  const hasClickCoexistence = !isDigitalSensor && hasSingleClick && hasDoubleClick;

  const hasMixedConditionalTrigger = actions.some((candidate) => {
    const hasCond = candidate.conditions?.some((c) => c.enabled !== false) ?? false;

    if (!hasCond) return false;

    return actions.some(
      (other) =>
        other !== candidate &&
        other.reqHold === candidate.reqHold &&
        !(other.conditions?.some((c) => c.enabled !== false) ?? false),
    );
  });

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
          ? (actions[actions.length - 1]?.reqHold ?? 0)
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

  const updateAction = (
    index: number,
    updates: { [K in keyof ConditionAction]?: ConditionAction[K] | undefined },
  ) => {
    const next = [...actions];
    const current = next[index];
    if (!current) return;
    next[index] = { ...current, ...updates } as ConditionAction;
    onUpdate(next);
  };

  return (
    <section
      aria-labelledby={headingId}
      className={`min-w-0 rounded-xl px-2.5 py-2.5 sm:p-3 ${containerBg}`}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h4
            id={headingId}
            className={`heading-subgroup flex min-w-0 items-center gap-1.5 ${colorClasses}`}
          >
            <span aria-hidden="true" className={`size-1.5 rounded-full sm:size-2 ${bgClass}`} />
            هنگام {isHigh ? "فعال شدن" : "غیرفعال شدن"}
          </h4>
          <span
            dir="ltr"
            className="shrink-0 rounded bg-card-bg-solid px-1 py-0.5 font-mono text-xs tabular-nums text-text-muted"
          >
            {actions.length}/{MAX_RULE_ACTIONS_PER_SIDE}
          </span>
        </div>
        <button
          type="button"
          onClick={() => addAction()}
          disabled={!canAddMore}
          className={`flex min-h-11 shrink-0 items-center justify-center gap-1 rounded-md border px-2 py-1 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3 disabled:opacity-50 sm:min-h-11 sm:text-xs ${
            isHigh
              ? "border-accent3 text-accent3 hover:bg-accent3 hover:text-accent3-foreground"
              : "border-border-color text-text-primary hover:border-accent3 hover:text-accent3"
          }`}
        >
          <Plus aria-hidden="true" className="size-3" /> افزودن عملیات
        </button>
      </div>

      <div className="mb-2 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-2">
        <span className="col-span-2 text-xs font-medium text-text-muted sm:col-span-1">
          افزودن سریع:
        </span>
        {quickAddOptions.map((opt) => {
          const count = isHoldRepeatTrigger(opt.hold)
            ? actions.filter((a) => isHoldRepeatTrigger(a.reqHold)).length
            : actions.filter((a) => a.reqHold === opt.hold).length;

          return (
            <button
              key={opt.hold}
              type="button"
              disabled={!canAddMore}
              onClick={() => addAction(opt.hold)}
              className={`inline-flex min-h-11 w-full items-center justify-center gap-1 rounded-md border px-1.5 py-0.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3 disabled:opacity-45 ${
                count > 0
                  ? "border-accent3/50 bg-accent3/10 text-accent3 hover:bg-accent3/20"
                  : "border-border-color bg-card-bg-solid text-text-secondary hover:border-accent3/40 hover:text-text-primary"
              }`}
            >
              <Plus aria-hidden="true" className="size-2.5" />
              <span>{opt.label}</span>
              {count > 0 && (
                <span className="rounded bg-accent3/20 px-1 font-mono text-xs tabular-nums">
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {hasClickCoexistence && (
        <div
          role="note"
          className="mb-2 flex items-start gap-1.5 rounded-lg border border-warning/40 bg-warning-soft px-2 py-1.5 text-xs leading-relaxed text-warning"
        >
          <Info aria-hidden="true" className="mt-0.5 size-3 shrink-0" />
          <p className="leading-relaxed">
            وقتی تک‌کلیک و دو کلیک را روی یک کلید ترکیب کنی، اجرای تک‌کلیک 400 میلی‌ثانیه صبر می‌کند تا
            کلیک دوم را تشخیص دهد.
          </p>
        </div>
      )}
      {hasMixedConditionalTrigger && (
        <div
          role="note"
          className="mb-2 flex items-start gap-1.5 rounded-lg border border-accent3/35 bg-accent3/10 px-2 py-1.5 text-xs leading-relaxed text-text-secondary"
        >
          <Info aria-hidden="true" className="mt-0.5 size-3 shrink-0 text-accent3" />
          <p className="leading-relaxed">
            برای هر الگو، عملیات بدون شرط ابتدا اجرا می‌شوند و سپس عملیات‌های شرط‌دار در صورت برقراری
            شرط اجرا می‌گردند.
          </p>
        </div>
      )}
      {actions.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border-color/70 px-2 py-3 text-center text-xs text-text-tertiary sm:text-xs">
          برای این وضعیت عملیاتی ثبت نشده است.
        </div>
      ) : (
        <div className="space-y-1.5">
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
