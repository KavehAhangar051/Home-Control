"use client";

import { Button } from "@/components/ui/button";
import {
  analogInputRawToDisplayValue,
  clampAdcResolution,
  formatSegmentPinLabel,
  getAnalogInputDisplayRange,
  isAnalogInputSegment,
  isDigitalSensorInput,
  isReadOnlyInputSegment,
  normalizeAnalogInputInterpretation,
  normalizeAnalogRangeRuleActions,
  type AnalogRangeAction,
  type RuleAction,
  type RuleGuardCondition,
  type Segment,
  type SegmentRule,
} from "@/features/iot";
import {
  formatActionTimingLabel,
  formatOutputActionSummary,
  formatTriggerPatternLabel,
  summarizeSegmentRule,
} from "./conditionCircuitModel";
import { getConditionComponentLabel } from "./conditionSegmentFilters";

interface ConditionRulesOverviewProps {
  inputSegments: readonly Segment[];
  allSegments: readonly Segment[];
  draftRules: Readonly<Record<string, SegmentRule>>;
  dirtySegmentIds: ReadonlySet<string>;
  pinsPwmResolution: Readonly<Record<string, number>>;
  onEditSegment: (segmentId: string) => void;
}

const CONDITION_PARAMETER_LABELS: Record<RuleGuardCondition["parameter"], string> = {
  time_range: "بازه زمانی",
  digital_input: "ورودی دیجیتال",
  input_event: "رویداد ورودی",
  analog_input: "ورودی آنالوگ",
  digital_output: "خروجی دیجیتال",
  analog_output: "خروجی آنالوگ",
};

const CONDITION_OPERATOR_LABELS: Record<string, string> = {
  gt: "بزرگ‌تر از",
  gte: "بزرگ‌تر یا مساوی",
  lt: "کوچک‌تر از",
  lte: "کوچک‌تر یا مساوی",
  eq: "برابر با",
  between: "بین",
  outside: "خارج از بازه",
  is_on: "روشن باشد",
  is_off: "خاموش باشد",
};

function getSourceLabel(condition: RuleGuardCondition, segments: readonly Segment[]) {
  if (!condition.sourcePin) return "منبع انتخاب نشده";
  const source = segments.find(
    (segment) => segment.pin.trim() === condition.sourcePin?.trim(),
  );
  return source?.title ?? `GPIO ${condition.sourcePin}`;
}

function formatGuardCondition(
  condition: RuleGuardCondition,
  segments: readonly Segment[],
): string {
  if (condition.parameter === "time_range") {
    const days = condition.days?.length
      ? ` · روزها: ${condition.days.map((day) => ["یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه", "شنبه"][day] ?? day).join("، ")}`
      : "";
    const mode = condition.timeMode === "outside" ? "خارج از" : "داخل";
    return `${mode} ${condition.startTime ?? "00:00"} تا ${condition.endTime ?? "23:59"}${days}`;
  }

  const source = getSourceLabel(condition, segments);
  if (condition.parameter === "digital_input" || condition.parameter === "digital_output") {
    return `${source} · ${condition.expectedState === false ? "خاموش" : "روشن"}`;
  }
  if (condition.parameter === "input_event") {
    return `${source} · ${formatTriggerPatternLabel(condition.eventHoldTime ?? 0)}`;
  }

  const operator = CONDITION_OPERATOR_LABELS[condition.operator ?? "eq"] ?? "برابر با";
  const unit = condition.unit === "percent" ? "%" : condition.unit === "raw" ? " خام" : "";
  const value = condition.value ?? "—";
  if (condition.operator === "between" || condition.operator === "outside") {
    return `${source} · ${operator} ${value} تا ${condition.maxValue ?? "—"}${unit}`;
  }
  return `${source} · ${operator} ${value}${unit}`;
}

function GuardList({
  conditions,
  logic,
  allSegments,
}: {
  conditions?: readonly RuleGuardCondition[];
  logic?: "and" | "or";
  allSegments: readonly Segment[];
}) {
  if (!conditions?.length) return null;
  return (
    <div className="mt-2 rounded-lg border border-border-color/70 bg-bg-main/70 p-2">
      <div className="mb-1 text-[10px] font-bold text-text-secondary">
        پیش‌شرط‌ها · {logic === "or" ? "یکی از موارد (OR)" : "همه موارد (AND)"}
      </div>
      <ul className="space-y-1">
        {conditions.map((condition, index) => (
          <li
            key={`${condition.parameter}-${condition.sourcePin ?? "time"}-${index}`}
            className={`flex items-start gap-1.5 text-[11px] leading-relaxed ${condition.enabled === false ? "text-text-muted line-through" : "text-text-secondary"}`}
          >
            <span className="mt-0.5 shrink-0">{condition.enabled === false ? "○" : "●"}</span>
            <span>
              <span className="font-semibold">{CONDITION_PARAMETER_LABELS[condition.parameter]}:</span>{" "}
              {formatGuardCondition(condition, allSegments)}
              {condition.enabled === false ? " · غیرفعال" : ""}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ActionSummary({
  action,
  allSegments,
  pinsPwmResolution,
}: {
  action: RuleAction | AnalogRangeAction;
  allSegments: readonly Segment[];
  pinsPwmResolution: Readonly<Record<string, number>>;
}) {
  const target = allSegments.find(
    (segment) =>
      segment.type !== "placeholder" &&
      !isReadOnlyInputSegment(segment) &&
      segment.pin.trim() === action.targetPin.trim(),
  );
  const timing = formatActionTimingLabel(
    action.actionType,
    action.delay,
    "periodicIntervalSec" in action ? action.periodicIntervalSec : undefined,
  );
  return (
    <div className="rounded-md border border-border-color/60 bg-bg-main/60 px-2 py-1.5">
      <div className="text-[11px] font-semibold text-text-primary">
        {formatOutputActionSummary(action, target, pinsPwmResolution as Record<string, number>)}
      </div>
      {timing && <div className="mt-0.5 text-[10px] text-warning">{timing}</div>}
    </div>
  );
}

function DigitalRuleDetails({
  segment,
  rule,
  allSegments,
  pinsPwmResolution,
}: {
  segment: Segment;
  rule: SegmentRule;
  allSegments: readonly Segment[];
  pinsPwmResolution: Readonly<Record<string, number>>;
}) {
  const groups = [
    { label: "وقتی ورودی فعال است", actions: rule.highActions ?? [] },
    { label: "وقتی ورودی غیرفعال است", actions: rule.lowActions ?? [] },
  ];
  return (
    <div className="space-y-2">
      {groups.map((group) => (
        <section key={group.label} className="rounded-lg border border-border-color/70 p-2">
          <div className="mb-1.5 text-[11px] font-bold text-text-primary">{group.label}</div>
          {group.actions.length ? (
            <div className="space-y-1.5">
              {group.actions.map((action, index) => (
                <div key={`${action.targetPin}-${action.reqHold}-${index}`}>
                  <div className="mb-1 text-[10px] text-text-muted">
                    {formatTriggerPatternLabel(
                      action.reqHold,
                      isDigitalSensorInput(segment.type, segment.digitalInputSource),
                    )}
                  </div>
                  <ActionSummary
                    action={action}
                    allSegments={allSegments}
                    pinsPwmResolution={pinsPwmResolution}
                  />
                  <GuardList
                    conditions={action.conditions}
                    logic={action.conditionLogic}
                    allSegments={allSegments}
                  />
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[10px] text-text-muted">عملیاتی برای این وضعیت تعریف نشده است.</p>
          )}
        </section>
      ))}
    </div>
  );
}

function AnalogRuleDetails({
  segment,
  rule,
  allSegments,
  pinsPwmResolution,
}: {
  segment: Segment;
  rule: SegmentRule;
  allSegments: readonly Segment[];
  pinsPwmResolution: Readonly<Record<string, number>>;
}) {
  const resolution = clampAdcResolution(
    pinsPwmResolution[segment.pin] ?? segment.adcResolution,
  );
  const interpretation = normalizeAnalogInputInterpretation(
    segment.analogInterpretation,
    segment.analogInputSource ?? "sensor",
    resolution,
  );
  const displayRange = getAnalogInputDisplayRange(interpretation, resolution);
  const toDisplay = (raw: number) =>
    analogInputRawToDisplayValue(raw, interpretation, resolution);
  const formatValue = (value: number) =>
    displayRange.precision > 0 ? value.toFixed(displayRange.precision) : String(Math.round(value));
  const ranges = (rule.analogRanges ?? []).map(normalizeAnalogRangeRuleActions);

  if (!ranges.length) {
    return <p className="text-[11px] text-text-muted">هیچ بازه شرطی تعریف نشده است.</p>;
  }

  return (
    <div className="space-y-2">
      {ranges.map((range, index) => {
        const min = Math.min(toDisplay(range.minValue), toDisplay(range.maxValue));
        const max = Math.max(toDisplay(range.minValue), toDisplay(range.maxValue));
        return (
          <section key={`range-${index}`} className="rounded-lg border border-border-color/70 p-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] font-bold text-text-primary">
                بازه {index + 1} · {formatValue(min)} تا {formatValue(max)} {displayRange.unit}
              </div>
              {range.enabled === false && (
                <span className="rounded bg-bg-main px-1.5 py-0.5 text-[10px] text-text-muted">
                  غیرفعال
                </span>
              )}
            </div>
            <GuardList
              conditions={range.conditions}
              logic={range.conditionLogic}
              allSegments={allSegments}
            />
            <div className="mt-2 grid grid-cols-1 gap-2 lg:grid-cols-2">
              <div>
                <div className="mb-1 text-[10px] font-bold text-success">هنگام ورود به بازه</div>
                {range.onEnterActions.length ? (
                  <div className="space-y-1">
                    {range.onEnterActions.map((action, actionIndex) => (
                      <ActionSummary
                        key={`enter-${action.targetPin}-${actionIndex}`}
                        action={action}
                        allSegments={allSegments}
                        pinsPwmResolution={pinsPwmResolution}
                      />
                    ))}
                  </div>
                ) : (
                  <p className="text-[10px] text-text-muted">بدون عملیات</p>
                )}
              </div>
              <div>
                <div className="mb-1 text-[10px] font-bold text-warning">هنگام خروج از بازه</div>
                {range.onExitActions.length ? (
                  <div className="space-y-1">
                    {range.onExitActions.map((action, actionIndex) => (
                      <ActionSummary
                        key={`exit-${action.targetPin}-${actionIndex}`}
                        action={action}
                        allSegments={allSegments}
                        pinsPwmResolution={pinsPwmResolution}
                      />
                    ))}
                  </div>
                ) : (
                  <p className="text-[10px] text-text-muted">بدون عملیات</p>
                )}
              </div>
            </div>
            {(range.proportionalActions ?? []).length > 0 && (
              <div className="mt-2 border-t border-border-color/60 pt-2">
                <div className="mb-1 text-[10px] font-bold text-accent3">خروجی تناسبی</div>
                <div className="space-y-1">
                  {range.proportionalActions?.map((action, actionIndex) => {
                    const target = allSegments.find((item) => item.pin.trim() === action.targetPin.trim());
                    return (
                      <div key={`prop-${action.targetPin}-${actionIndex}`} className="text-[11px] text-text-secondary">
                        {target?.title ?? `GPIO ${action.targetPin}`} · {action.outMin} تا {action.outMax}
                        {action.unit === "raw" ? " واحد خام" : "%"}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

export function ConditionRulesOverview({
  inputSegments,
  allSegments,
  draftRules,
  dirtySegmentIds,
  pinsPwmResolution,
  onEditSegment,
}: ConditionRulesOverviewProps) {
  const configuredCount = inputSegments.filter((segment) => {
    const rule = draftRules[segment.id] ?? segment.rule;
    return summarizeSegmentRule(segment, rule).hasRules;
  }).length;
  const dirtyCount = inputSegments.filter((segment) => dirtySegmentIds.has(segment.id)).length;

  return (
    <section aria-label="بوم مشترک شرط‌های تمام سگمنت‌های ورودی" data-testid="condition-rules-shared-canvas" className="relative isolate overflow-hidden rounded-2xl border border-border-color bg-bg-main shadow-inner">
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 border-b border-border-color bg-card-bg-solid/95 p-3 backdrop-blur-sm">
        <div>
          <h3 className="text-sm font-bold text-text-primary">بوم مشترک همه شرط‌ها</h3>
          <p className="mt-1 text-xs text-text-secondary">
            تمام ورودی‌ها و زنجیره شرط‌ها و عملیاتشان در یک شیت واحد نمایش داده می‌شوند؛ برای ویرایش، ورودی موردنظر را باز کنید.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-[11px]">
          <span className="rounded-lg bg-bg-main px-2 py-1 text-text-secondary">
            {inputSegments.length} ورودی
          </span>
          <span className="rounded-lg bg-success/10 px-2 py-1 text-success">
            {configuredCount} دارای شرط
          </span>
          <span className="rounded-lg bg-warning/10 px-2 py-1 text-warning">
            {dirtyCount} ذخیره‌نشده
          </span>
        </div>
      </div>

      {inputSegments.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border-color p-6 text-center text-xs text-text-muted">
          ورودی‌ای با فیلترهای فعلی پیدا نشد.
        </div>
      ) : (
        <div className="relative space-y-4 bg-[radial-gradient(var(--tw-gradient-stops))] from-border-color/35 via-bg-main to-bg-main p-3 sm:p-5">
          {inputSegments.map((segment) => {
            const rule = draftRules[segment.id] ?? segment.rule ?? {
              highActions: [],
              lowActions: [],
              analogRanges: [],
            };
            const summary = summarizeSegmentRule(segment, rule);
            const isAnalog = isAnalogInputSegment(segment);
            const isDirty = dirtySegmentIds.has(segment.id);

            return (
              <article
                key={segment.id}
                className="min-w-0 rounded-xl border border-border-color bg-card-bg-solid p-3"
              >
                <header className="mb-3 flex items-start justify-between gap-2 border-b border-border-color pb-2.5">
                  <div className="min-w-0">
                    <h4 className="truncate text-sm font-bold text-text-primary">{segment.title}</h4>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-text-muted">
                      <span dir="ltr" className="font-mono">{formatSegmentPinLabel(segment)}</span>
                      <span>·</span>
                      <span>{getConditionComponentLabel(segment)}</span>
                      {isDirty && <span className="font-bold text-warning">ویرایش ذخیره‌نشده</span>}
                    </div>
                  </div>
                  <span className={`shrink-0 rounded-md px-2 py-1 text-[10px] font-bold ${isAnalog ? "bg-warning/10 text-warning" : "bg-accent3/10 text-accent3"}`}>
                    {isAnalog ? "آنالوگ" : "دیجیتال"}
                  </span>
                </header>

                {summary.hasRules ? (
                  isAnalog ? (
                    <AnalogRuleDetails
                      segment={segment}
                      rule={rule}
                      allSegments={allSegments}
                      pinsPwmResolution={pinsPwmResolution}
                    />
                  ) : (
                    <DigitalRuleDetails
                      segment={segment}
                      rule={rule}
                      allSegments={allSegments}
                      pinsPwmResolution={pinsPwmResolution}
                    />
                  )
                ) : (
                  <p className="rounded-lg border border-dashed border-border-color p-3 text-center text-[11px] text-text-muted">
                    هنوز شرطی برای این ورودی تعریف نشده است.
                  </p>
                )}

                <footer className="mt-3 border-t border-border-color pt-2.5">
                  <div className="mb-2 flex flex-wrap gap-2 text-[10px] text-text-muted">
                    <span>{summary.totalOutputs} عملیات</span>
                    <span>·</span>
                    <span>{summary.guardCount} پیش‌شرط</span>
                    {summary.requiresWorker && <span className="text-warning">نیازمند سرویس ابری</span>}
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => onEditSegment(segment.id)}
                    className="w-full text-xs"
                  >
                    ویرایش شرط‌های این ورودی
                  </Button>
                </footer>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
