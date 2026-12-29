"use client";

import { useId } from "react";
import { Tabs, TabsList, TabsTrigger } from "@/components/motion/tabs";
import { Checkbox } from "@/components/ui/checkbox";
import { DeleteButton } from "@/components/ui/delete-button";
import { Plus } from "@/components/ui/hugeicons-groups/shell";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { TimeInput } from "@/components/ui/time-input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type {
  ConditionLogic,
  MacroActionCondition,
  MacroConditionParameter,
  RuleGuardCondition,
  Segment,
} from "../../hooks/store/types";
import {
  clampAdcResolution,
  getAdcMaxValue,
  getAnalogInputDisplayRange,
  isAnalogInputSegment,
  isDigitalInputSegment,
  MAX_RULE_CONDITIONS_PER_ACTION,
  MAX_RULE_EVENT_WINDOW_SEC,
  normalizeAnalogInputInterpretation,
  RULE_TRIGGER_DOUBLE_CLICK,
} from "../../utils/analogInput";
import {
  clampPwmResolution,
  getAnalogMaxDuty,
  isAnalogOutputSegment,
} from "../../utils/analogOutput";
import { isDigitalSensorInput } from "../../utils/digitalInput";
import {
  createDefaultMacroCondition,
  isDigitalMacroOutput,
  isRangeOperator,
  MACRO_ANALOG_OUTPUT_OPERATOR_LABELS,
  MACRO_CONDITION_PARAMETER_META,
  MACRO_NUMERIC_OPERATOR_LABELS,
  MACRO_WEEKDAY_OPTIONS,
} from "../../utils/macroEngine";

interface ActionConditionsEditorProps {
  actionLabel: string;
  title?: string;
  conditions: readonly MacroActionCondition[];
  conditionLogic?: ConditionLogic;
  segments: readonly Segment[];
  allowTimeRange?: boolean;
  allowInputEvent?: boolean;
  allowFailureMessage?: boolean;
  maxConditions?: number;
  excludeSourcePin?: string;
  animatedLogicSelector?: boolean;
  /** "card" renders a standalone bordered panel; "inline" drops the shell when nested in another card. */
  variant?: "card" | "inline";
  onChange: (nextConditions: MacroActionCondition[], nextLogic?: ConditionLogic) => void;
}

function createInitialCondition(
  segments: readonly Segment[],
  allowTimeRange: boolean,
  excludeSourcePin?: string,
): MacroActionCondition {
  const usableSegments = excludeSourcePin
    ? segments.filter((s) => s.pin.trim() !== excludeSourcePin.trim())
    : segments;

  if (allowTimeRange) {
    return createDefaultMacroCondition("time_range", usableSegments);
  }

  if (usableSegments.some((s) => isDigitalInputSegment(s) && s.pin.trim().length > 0)) {
    return createDefaultMacroCondition("digital_input", usableSegments);
  }

  if (usableSegments.some((s) => isAnalogInputSegment(s) && s.pin.trim().length > 0)) {
    return createDefaultMacroCondition("analog_input", usableSegments);
  }

  if (usableSegments.some((s) => isDigitalMacroOutput(s))) {
    return createDefaultMacroCondition("digital_output", usableSegments);
  }

  if (usableSegments.some((s) => isAnalogOutputSegment(s) && s.pin.trim().length > 0)) {
    return createDefaultMacroCondition("analog_output", usableSegments);
  }

  return createDefaultMacroCondition("digital_input", usableSegments);
}

export function ActionConditionsEditor({
  actionLabel,
  title = "شرط‌های اجرای عملیات",
  conditions,
  conditionLogic = "and",
  segments,
  allowTimeRange = true,
  allowInputEvent = false,
  allowFailureMessage = true,
  maxConditions = 6,
  excludeSourcePin,
  animatedLogicSelector = false,
  variant = "card",
  onChange,
}: ActionConditionsEditorProps) {
  const isInline = variant === "inline";
  const baseId = useId();
  const excludedPin = excludeSourcePin?.trim();

  const eligibleSegments = excludedPin
    ? segments.filter((s) => s.pin.trim() !== excludedPin)
    : segments;

  const parameterOptions = MACRO_CONDITION_PARAMETER_META.filter(
    (meta) =>
      (allowTimeRange || meta.id !== "time_range") &&
      (allowInputEvent || meta.id !== "input_event"),
  );

  const canAddMore = conditions.length < maxConditions;

  const handleAddCondition = () => {
    if (!canAddMore) return;
    const nextCond = createInitialCondition(segments, allowTimeRange, excludeSourcePin);
    const nextList = [...conditions, nextCond];
    onChange(nextList, nextList.length > 1 ? conditionLogic : undefined);
  };

  const handleUpdateCondition = (index: number, nextCond: MacroActionCondition) => {
    const nextList = conditions.map((c, idx) => (idx === index ? nextCond : c));
    onChange(nextList, nextList.length > 1 ? conditionLogic : undefined);
  };

  const handleRemoveCondition = (index: number) => {
    const nextList = conditions.filter((_, idx) => idx !== index);
    onChange(nextList, nextList.length > 1 ? conditionLogic : undefined);
  };

  return (
    <div
      className={
        isInline
          ? "min-w-0 space-y-2 text-micro sm:text-xs"
          : "min-w-0 space-y-2.5 rounded-xl border border-border-color/80 bg-bg-primary/60 p-2.5 text-xs sm:p-3"
      }
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <h3 className="heading-subgroup min-w-0">{title}</h3>
          {conditions.length > 0 && (
            <span
              dir="ltr"
              className="inline-flex h-5 shrink-0 items-center rounded-md border border-border-color bg-card-bg-solid px-1.5 font-mono text-xs font-medium tabular-nums text-text-secondary"
            >
              {conditions.length}/{maxConditions}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={handleAddCondition}
          disabled={!canAddMore}
          aria-label={`افزودن شرط به ${actionLabel}`}
          className="inline-flex min-h-10 w-full shrink-0 cursor-pointer items-center justify-center gap-1 rounded-lg border border-accent3/50 bg-accent3/10 px-2.5 text-xs font-semibold text-accent3 transition-colors hover:bg-accent3 hover:text-accent3-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 disabled:cursor-not-allowed disabled:opacity-45 sm:min-h-9 sm:w-auto sm:py-1"
        >
          <Plus className="size-3" aria-hidden="true" />
          افزودن شرط
        </button>
      </div>

      {conditions.length > 1 && (
        <div className="flex flex-col gap-1.5 rounded-lg border border-border-color bg-card-bg-solid px-2.5 py-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-2 sm:py-1.5">
          <span className="text-xs font-medium leading-5 text-text-secondary">
            ترکیب شرط‌های {actionLabel}
          </span>
          {animatedLogicSelector ? (
            <Tabs
              value={conditionLogic === "or" ? "or" : "and"}
              onValueChange={(nextLogic) =>
                onChange([...conditions], nextLogic === "or" ? "or" : "and")
              }
              variant="pill"
              icons="selected"
              className="min-w-0 flex-1 sm:max-w-sm"
            >
              <TabsList
                aria-label={`ترکیب منطقی شرط‌های ${actionLabel}`}
                className="grid w-full min-w-0 grid-cols-2 gap-1 rounded-xl border border-border-color bg-bg-primary p-1"
              >
                <TabsTrigger
                  value="and"
                  className="min-h-10 w-full min-w-0 whitespace-normal px-2 py-1 text-center text-xs font-semibold leading-4 sm:px-3 sm:text-sm sm:leading-5"
                >
                  همه شرط‌ها (AND)
                </TabsTrigger>
                <TabsTrigger
                  value="or"
                  className="min-h-10 w-full min-w-0 whitespace-normal px-2 py-1 text-center text-xs font-semibold leading-4 sm:px-3 sm:text-sm sm:leading-5"
                >
                  یکی کافی است (OR)
                </TabsTrigger>
              </TabsList>
            </Tabs>
          ) : (
            <div className="inline-flex rounded-lg border border-border-color bg-bg-primary p-0.5">
              <button
                type="button"
                aria-pressed={conditionLogic !== "or"}
                onClick={() => onChange([...conditions], "and")}
                className={`min-h-10 sm:min-h-8 cursor-pointer rounded-md px-2.5 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${
                  conditionLogic !== "or"
                    ? "bg-accent3 text-accent3-foreground"
                    : "text-text-secondary hover:text-text-primary"
                }`}
              >
                همه شرط‌ها (AND)
              </button>
              <button
                type="button"
                aria-pressed={conditionLogic === "or"}
                onClick={() => onChange([...conditions], "or")}
                className={`min-h-10 sm:min-h-8 cursor-pointer rounded-md px-2.5 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${
                  conditionLogic === "or"
                    ? "bg-accent3 text-accent3-foreground"
                    : "text-text-secondary hover:text-text-primary"
                }`}
              >
                حداقل یک شرط (OR)
              </button>
            </div>
          )}
        </div>
      )}

      {conditions.length === 0 ? (
        <p className="text-nano leading-4 text-text-secondary sm:text-micro">
          شرطی تعریف نشده است؛ عملیات بدون محدودیت اجرا می‌شود.
        </p>
      ) : (
        <div className="space-y-2">
          {conditions.map((cond, idx) => {
            const condId = `${baseId}-cond-${idx}`;
            const paramId = `${condId}-param`;
            const sourceId = `${condId}-source`;
            const opId = `${condId}-op`;
            const unitId = `${condId}-unit`;
            const valId = `${condId}-val`;
            const maxValId = `${condId}-maxval`;
            const startId = `${condId}-start`;
            const endId = `${condId}-end`;
            const timeModeId = `${condId}-timemode`;
            const timeZoneId = `${condId}-timezone`;
            const msgId = `${condId}-msg`;

            const matchingSegments = eligibleSegments.filter((seg) => {
              if (seg.type === "placeholder" || !seg.pin.trim()) return false;

              switch (cond.parameter) {
                case "digital_input":
                case "input_event":
                  return isDigitalInputSegment(seg);
                case "analog_input":
                  return isAnalogInputSegment(seg);
                case "digital_output":
                  return isDigitalMacroOutput(seg);
                case "analog_output":
                  return isAnalogOutputSegment(seg);
                default:
                  return false;
              }
            });

            const selectedSegment = matchingSegments.find(
              (s) => s.pin.trim() === (cond.sourcePin ?? "").trim(),
            );

            const rawMaxLimit =
              cond.parameter === "analog_input"
                ? getAdcMaxValue(clampAdcResolution(selectedSegment?.adcResolution))
                : getAnalogMaxDuty(clampPwmResolution(selectedSegment?.pwmResolution));

            const selectedInterpretation = normalizeAnalogInputInterpretation(
              selectedSegment?.analogInterpretation,
              selectedSegment?.analogInputSource ?? "sensor",
              selectedSegment?.adcResolution,
            );

            const interpretedRange = getAnalogInputDisplayRange(
              selectedInterpretation,
              selectedSegment?.adcResolution,
            );

            const canUseInterpretedUnit =
              cond.parameter === "analog_input" && interpretedRange.unit !== "ADC";

            const numericMin =
              cond.unit === "interpreted" && canUseInterpretedUnit ? interpretedRange.min : 0;

            const numericMax =
              cond.unit === "raw"
                ? rawMaxLimit
                : cond.unit === "interpreted" && canUseInterpretedUnit
                  ? interpretedRange.max
                  : 100;

            const showNumericFields =
              cond.parameter === "analog_input" ||
              (cond.parameter === "analog_output" &&
                cond.operator !== "is_on" &&
                cond.operator !== "is_off");

            return (
              <div
                key={condId}
                className={`${isInline ? "min-w-0 space-y-2 border-t border-border-color/60 pt-2 first:border-t-0 first:pt-0" : "min-w-0 space-y-2.5 rounded-xl border border-border-color bg-card-bg-solid p-2.5 sm:p-3"} ${cond.enabled === false ? "opacity-65" : ""}`}
              >
                <div className="flex min-w-0 items-center justify-between gap-2 border-b border-border-color/60 pb-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="inline-flex h-6 shrink-0 items-center rounded-md bg-bg-primary px-1.5 font-mono text-xs font-semibold tabular-nums text-text-primary">
                      شرط {idx + 1}
                    </span>
                    <label
                      htmlFor={`${condId}-enabled`}
                      className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-text-secondary"
                    >
                      <Checkbox
                        id={`${condId}-enabled`}
                        size="sm"
                        checked={cond.enabled !== false}
                        onCheckedChange={(checked) =>
                          handleUpdateCondition(idx, { ...cond, enabled: checked })
                        }
                      />
                      <span>فعال</span>
                    </label>
                  </div>

                  <DeleteButton
                    size="sm"
                    resetAfter={0}
                    onConfirm={() => handleRemoveCondition(idx)}
                    label={`حذف شرط ${idx + 1} از ${actionLabel}`}
                  />
                </div>

                {/* Condition parameter type */}
                <div className="space-y-1">
                  <Label
                    htmlFor={paramId}
                    className="text-nano font-medium leading-snug text-text-secondary sm:text-micro"
                  >
                    نوع شرط
                  </Label>
                  <Select
                    id={paramId}
                    value={cond.parameter}
                    onChange={(e) => {
                      // SAFETY: this Select's options are built from the supported MacroConditionParameter values.
                      const nextParam = e.target.value as MacroConditionParameter;

                      const rebuilt = createDefaultMacroCondition(
                        nextParam,
                        eligibleSegments,
                        cond.failureMessage,
                      );

                      handleUpdateCondition(idx, { ...rebuilt, enabled: cond.enabled });
                    }}
                    className="min-h-10 bg-bg-primary text-ui sm:text-sm"
                  >
                    {parameterOptions.map((meta) => (
                      <option key={meta.id} value={meta.id}>
                        {meta.label}
                      </option>
                    ))}
                  </Select>
                </div>

                {cond.parameter === "time_range" ? (
                  <div className="space-y-2">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <div className="space-y-1">
                        <Label
                          htmlFor={startId}
                          className="text-nano font-medium leading-snug text-text-secondary sm:text-micro"
                        >
                          از ساعت
                        </Label>
                        <TimeInput
                          id={startId}
                          size="sm"
                          value={cond.startTime ?? "18:00"}
                          onChange={(nextTime) =>
                            handleUpdateCondition(idx, { ...cond, startTime: nextTime })
                          }
                          className="bg-bg-primary"
                          aria-label="از ساعت"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label
                          htmlFor={endId}
                          className="text-nano font-medium leading-snug text-text-secondary sm:text-micro"
                        >
                          تا ساعت
                        </Label>
                        <TimeInput
                          id={endId}
                          size="sm"
                          value={cond.endTime ?? "06:00"}
                          onChange={(nextTime) =>
                            handleUpdateCondition(idx, { ...cond, endTime: nextTime })
                          }
                          className="bg-bg-primary"
                          aria-label="تا ساعت"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label
                          htmlFor={timeModeId}
                          className="text-nano font-medium leading-snug text-text-secondary sm:text-micro"
                        >
                          وضعیت بازه
                        </Label>
                        <Select
                          id={timeModeId}
                          value={cond.timeMode === "outside" ? "outside" : "inside"}
                          onChange={(e) =>
                            handleUpdateCondition(idx, {
                              ...cond,
                              timeMode: e.target.value === "outside" ? "outside" : "inside",
                            })
                          }
                          className="min-h-10 bg-bg-primary text-ui sm:text-sm"
                        >
                          <option value="inside">داخل بازه زمانی</option>
                          <option value="outside">خارج از بازه زمانی</option>
                        </Select>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <Label
                        htmlFor={timeZoneId}
                        className="text-nano font-medium leading-snug text-text-secondary sm:text-micro"
                      >
                        منطقه زمانی (IANA)
                      </Label>
                      <Input
                        id={timeZoneId}
                        dir="ltr"
                        spellCheck={false}
                        value={cond.timeZone ?? "Asia/Tehran"}
                        onChange={(event) =>
                          handleUpdateCondition(idx, { ...cond, timeZone: event.target.value })
                        }
                        placeholder="Asia/Tehran"
                        className="min-h-10 bg-bg-primary font-mono text-base sm:text-sm"
                        aria-label="منطقه زمانی شرط"
                      />
                    </div>

                    <div className="space-y-1">
                      <span className="block text-xs font-medium leading-5 text-text-secondary">
                        روزهای هفته (در صورت انتخاب نشدن، هر روز بررسی می‌شود)
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {MACRO_WEEKDAY_OPTIONS.map((w) => {
                          const activeDays = cond.days ?? [];
                          const selected = activeDays.includes(w.day);

                          return (
                            <Tooltip key={w.day}>
                              <TooltipTrigger
                                render={
                                  <button
                                    type="button"
                                    aria-pressed={selected}
                                    aria-label={w.label}
                                    onClick={() => {
                                      const nextDays = selected
                                        ? activeDays.filter((d) => d !== w.day)
                                        : [...activeDays, w.day];

                                      const { days: _prevDays, ...condWithoutDays } = cond;
                                      handleUpdateCondition(idx, {
                                        ...condWithoutDays,
                                        ...(nextDays.length > 0 ? { days: nextDays } : {}),
                                      });
                                    }}
                                    className={`min-h-9 min-w-9 cursor-pointer rounded-lg border px-2 text-xs font-semibold transition-colors ${
                                      selected
                                        ? "border-accent3 bg-accent3 text-accent3-foreground"
                                        : "border-border-color bg-bg-primary text-text-secondary hover:text-text-primary"
                                    }`}
                                  >
                                    {w.shortLabel}
                                  </button>
                                }
                              />
                              <TooltipContent>{w.label}</TooltipContent>
                            </Tooltip>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div className="space-y-1">
                      <Label
                        htmlFor={sourceId}
                        className="text-nano font-medium leading-snug text-text-secondary sm:text-micro"
                      >
                        قطعه مرجع شرط
                      </Label>
                      <Select
                        id={sourceId}
                        value={cond.sourcePin ?? ""}
                        onChange={(e) =>
                          handleUpdateCondition(idx, { ...cond, sourcePin: e.target.value })
                        }
                        className="min-h-10 bg-bg-primary text-ui sm:text-sm"
                      >
                        <option value="">
                          {matchingSegments.length === 0
                            ? "قطعه متناسبی در داشبورد یافت نشد"
                            : "انتخاب قطعه مرجع…"}
                        </option>
                        {matchingSegments.map((seg) => (
                          <option key={seg.id} value={seg.pin.trim()}>
                            {seg.title} — GPIO {seg.pin}
                          </option>
                        ))}
                      </Select>
                    </div>

                    {(cond.parameter === "digital_input" ||
                      cond.parameter === "digital_output" ||
                      cond.parameter === "input_event") && (
                      <div className="grid grid-cols-2 gap-1 rounded-lg border border-border-color bg-bg-primary p-0.5">
                        <button
                          type="button"
                          aria-pressed={cond.expectedState !== false}
                          onClick={() =>
                            handleUpdateCondition(idx, { ...cond, expectedState: true })
                          }
                          className={`min-h-10 cursor-pointer rounded-lg px-2 py-1 text-xs font-semibold transition-colors ${
                            cond.expectedState !== false
                              ? "bg-accent3 text-accent3-foreground"
                              : "text-text-secondary hover:text-text-primary"
                          }`}
                        >
                          {cond.parameter === "digital_output" ? "روشن" : "فعال (HIGH)"}
                        </button>
                        <button
                          type="button"
                          aria-pressed={cond.expectedState === false}
                          onClick={() =>
                            handleUpdateCondition(idx, { ...cond, expectedState: false })
                          }
                          className={`min-h-10 cursor-pointer rounded-lg px-2 py-1 text-xs font-semibold transition-colors ${
                            cond.expectedState === false
                              ? "bg-destructive text-destructive-foreground"
                              : "text-text-secondary hover:text-text-primary"
                          }`}
                        >
                          {cond.parameter === "digital_output" ? "خاموش" : "غیرفعال (LOW)"}
                        </button>
                      </div>
                    )}

                    {cond.parameter === "input_event" && (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <div className="space-y-1">
                          <Label
                            htmlFor={`${condId}-hold`}
                            className="text-nano font-medium leading-snug text-text-secondary sm:text-micro"
                          >
                            الگوی رخداد روی قطعه مرجع
                          </Label>
                          <Select
                            id={`${condId}-hold`}
                            value={
                              selectedSegment &&
                              isDigitalSensorInput(
                                selectedSegment.type,
                                selectedSegment.digitalInputSource,
                              )
                                ? 0
                                : (cond.eventHoldTime ?? 0)
                            }
                            onChange={(e) => {
                              const parsed = Number.parseInt(e.target.value, 10);
                              handleUpdateCondition(idx, {
                                ...cond,
                                eventHoldTime: Number.isFinite(parsed) ? parsed : 0,
                              });
                            }}
                            className="min-h-10 bg-bg-primary text-ui sm:text-sm"
                          >
                            {selectedSegment &&
                            isDigitalSensorInput(
                              selectedSegment.type,
                              selectedSegment.digitalInputSource,
                            ) ? (
                              <option value={0}>تغییر وضعیت (فوری)</option>
                            ) : (
                              <>
                                <option value={0}>تک‌کلیک (لحظه‌ای)</option>
                                <option value={RULE_TRIGGER_DOUBLE_CLICK}>دو کلیک سریع</option>
                                <option value={3}>نگه‌داشتن 3 ثانیه</option>
                                <option value={5}>نگه‌داشتن 5 ثانیه</option>
                                <option value={10}>نگه‌داشتن 10 ثانیه</option>
                              </>
                            )}
                          </Select>
                        </div>

                        <div className="space-y-1">
                          <Label
                            htmlFor={`${condId}-window`}
                            className="text-nano font-medium leading-snug text-text-secondary sm:text-micro"
                          >
                            در بازه زمانی قبل (1 تا {MAX_RULE_EVENT_WINDOW_SEC} ثانیه)
                          </Label>
                          <Input
                            id={`${condId}-window`}
                            type="number"
                            dir="ltr"
                            min={1}
                            max={MAX_RULE_EVENT_WINDOW_SEC}
                            value={cond.windowSec ?? 5}
                            onChange={(e) => {
                              const parsed = Number.parseInt(e.target.value, 10);
                              handleUpdateCondition(idx, {
                                ...cond,
                                windowSec: Number.isFinite(parsed)
                                  ? Math.min(MAX_RULE_EVENT_WINDOW_SEC, Math.max(1, parsed))
                                  : 1,
                              });
                            }}
                            className="min-h-10 bg-bg-primary font-mono text-base tabular-nums sm:text-sm"
                          />
                        </div>
                      </div>
                    )}

                    {(cond.parameter === "analog_input" || cond.parameter === "analog_output") && (
                      <div className="space-y-2">
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <div className="space-y-1">
                            <Label
                              htmlFor={opId}
                              className="text-nano font-medium leading-snug text-text-secondary sm:text-micro"
                            >
                              عملگر مقایسه
                            </Label>
                            <Select
                              id={opId}
                              value={
                                cond.operator ??
                                (cond.parameter === "analog_output" ? "is_on" : "gt")
                              }
                              onChange={(e) => {
                                const selectedOperator = e.target.value;

                                if (cond.parameter === "analog_output") {
                                  const nextOperator = MACRO_ANALOG_OUTPUT_OPERATOR_LABELS.find(
                                    (operator) => operator.value === selectedOperator,
                                  )?.value;

                                  if (!nextOperator) return;
                                  handleUpdateCondition(idx, { ...cond, operator: nextOperator });

                                  return;
                                }

                                const nextOperator = MACRO_NUMERIC_OPERATOR_LABELS.find(
                                  (operator) => operator.value === selectedOperator,
                                )?.value;

                                if (!nextOperator) return;
                                handleUpdateCondition(idx, { ...cond, operator: nextOperator });
                              }}
                              className="min-h-10 bg-bg-primary text-ui sm:text-sm"
                            >
                              {(cond.parameter === "analog_output"
                                ? MACRO_ANALOG_OUTPUT_OPERATOR_LABELS
                                : MACRO_NUMERIC_OPERATOR_LABELS
                              ).map((op) => (
                                <option key={op.value} value={op.value}>
                                  {op.label}
                                </option>
                              ))}
                            </Select>
                          </div>

                          {showNumericFields && (
                            <div className="space-y-1">
                              <Label
                                htmlFor={unitId}
                                className="text-nano font-medium leading-snug text-text-secondary sm:text-micro"
                              >
                                واحد مقدار
                              </Label>
                              <Select
                                id={unitId}
                                value={
                                  cond.unit === "raw"
                                    ? "raw"
                                    : cond.unit === "interpreted" && canUseInterpretedUnit
                                      ? "interpreted"
                                      : "percent"
                                }
                                onChange={(e) => {
                                  const nextUnit = e.target.value;

                                  if (
                                    nextUnit !== "raw" &&
                                    nextUnit !== "interpreted" &&
                                    nextUnit !== "percent"
                                  )
                                    return;

                                  const unitMax =
                                    nextUnit === "raw"
                                      ? rawMaxLimit
                                      : nextUnit === "interpreted"
                                        ? interpretedRange.max
                                        : 100;

                                  const nextCondition: MacroActionCondition = {
                                    ...cond,
                                    unit: nextUnit,
                                    value:
                                      nextUnit === "interpreted"
                                        ? selectedInterpretation.model === "lm35"
                                          ? 25
                                          : Math.round(
                                              (interpretedRange.min + interpretedRange.max) / 2,
                                            )
                                        : Math.round(unitMax * 0.5),
                                  };

                                  if (isRangeOperator(cond.operator))
                                    nextCondition.maxValue = Math.round(
                                      nextUnit === "interpreted"
                                        ? interpretedRange.min +
                                            (interpretedRange.max - interpretedRange.min) * 0.8
                                        : unitMax * 0.8,
                                    );
                                  handleUpdateCondition(idx, nextCondition);
                                }}
                                className="min-h-10 bg-bg-primary text-ui sm:text-sm"
                              >
                                <option value="percent">درصد (0 تا 100٪)</option>
                                <option value="raw">مقدار خام (0 تا {rawMaxLimit})</option>
                                {canUseInterpretedUnit && (
                                  <option value="interpreted">
                                    {selectedInterpretation.model === "lm35"
                                      ? "دمای تفسیرشده"
                                      : "شدت نور"}{" "}
                                    ({interpretedRange.unit})
                                  </option>
                                )}
                              </Select>
                            </div>
                          )}
                        </div>

                        {showNumericFields && (
                          <div
                            className={`grid gap-2 ${
                              isRangeOperator(cond.operator) ? "grid-cols-2" : "grid-cols-1"
                            }`}
                          >
                            <div className="space-y-1">
                              <Label
                                htmlFor={valId}
                                className="text-nano font-medium leading-snug text-text-secondary sm:text-micro"
                              >
                                {isRangeOperator(cond.operator) ? "حداقل مقدار" : "مقدار آستانه"}
                              </Label>
                              <Input
                                id={valId}
                                type="number"
                                dir="ltr"
                                min={numericMin}
                                max={numericMax}
                                step={
                                  cond.unit === "interpreted" && interpretedRange.precision > 0
                                    ? 0.1
                                    : 1
                                }
                                value={cond.value ?? 0}
                                onChange={(e) => {
                                  const parsed =
                                    cond.unit === "interpreted"
                                      ? Number.parseFloat(e.target.value)
                                      : Number.parseInt(e.target.value, 10);

                                  handleUpdateCondition(idx, {
                                    ...cond,
                                    value: Number.isFinite(parsed)
                                      ? Math.min(numericMax, Math.max(0, parsed))
                                      : 0,
                                  });
                                }}
                                className="min-h-10 bg-bg-primary font-mono text-base tabular-nums sm:text-sm"
                              />
                            </div>

                            {isRangeOperator(cond.operator) && (
                              <div className="space-y-1">
                                <Label
                                  htmlFor={maxValId}
                                  className="text-nano font-medium leading-snug text-text-secondary sm:text-micro"
                                >
                                  حداکثر مقدار
                                </Label>
                                <Input
                                  id={maxValId}
                                  type="number"
                                  dir="ltr"
                                  min={numericMin}
                                  max={numericMax}
                                  step={
                                    cond.unit === "interpreted" && interpretedRange.precision > 0
                                      ? 0.1
                                      : 1
                                  }
                                  value={cond.maxValue ?? numericMax}
                                  onChange={(e) => {
                                    const parsed =
                                      cond.unit === "interpreted"
                                        ? Number.parseFloat(e.target.value)
                                        : Number.parseInt(e.target.value, 10);

                                    handleUpdateCondition(idx, {
                                      ...cond,
                                      maxValue: Number.isFinite(parsed)
                                        ? Math.min(numericMax, Math.max(0, parsed))
                                        : 0,
                                    });
                                  }}
                                  className="min-h-10 bg-bg-primary font-mono text-base tabular-nums sm:text-sm"
                                />
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {allowFailureMessage && (
                  <div className="space-y-1">
                    <Label
                      htmlFor={msgId}
                      className="text-nano font-medium leading-snug text-text-secondary sm:text-micro"
                    >
                      پیام خطای دلخواه در صورت برقرار نبودن شرط (اختیاری)
                    </Label>
                    <Input
                      id={msgId}
                      type="text"
                      value={cond.failureMessage ?? ""}
                      onChange={(e) =>
                        handleUpdateCondition(idx, { ...cond, failureMessage: e.target.value })
                      }
                      placeholder="مثال: در پارکینگ بسته است"
                      className="min-h-10 bg-bg-primary text-base sm:text-sm"
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface RuleGuardConditionsEditorProps {
  actionLabel: string;
  title?: string;
  conditions?: readonly RuleGuardCondition[];
  conditionLogic?: ConditionLogic;
  segments: readonly Segment[];
  excludeSourcePin?: string;
  variant?: "card" | "inline";
  onChange: (nextConditions: RuleGuardCondition[] | undefined, nextLogic?: ConditionLogic) => void;
}

export function RuleGuardConditionsEditor({
  actionLabel,
  title = "شرط‌های نگهبان سخت‌افزاری",
  conditions = [],
  conditionLogic,
  segments,
  excludeSourcePin,
  variant = "card",
  onChange,
}: RuleGuardConditionsEditorProps) {
  const mapped: MacroActionCondition[] = conditions.map((cond) => ({
    ...cond,
    failureMessage: "",
  }));

  return (
    <ActionConditionsEditor
      actionLabel={actionLabel}
      title={title}
      conditions={mapped}
      {...(conditionLogic !== undefined ? { conditionLogic } : {})}
      segments={segments}
      allowTimeRange={true}
      allowInputEvent={true}
      allowFailureMessage={false}
      maxConditions={MAX_RULE_CONDITIONS_PER_ACTION}
      {...(excludeSourcePin !== undefined ? { excludeSourcePin } : {})}
      variant={variant}
      onChange={(nextList, nextLogic) => {
        const cleaned: RuleGuardCondition[] = nextList.map((condition) => {
          const { failureMessage: _ignored, sourcePin, ...rest } = condition;

          if (condition.parameter === "time_range") {
            return { ...rest, parameter: "time_range" };
          }

          return {
            ...rest,
            parameter: condition.parameter,
            sourcePin: sourcePin ?? "",
          };
        });

        onChange(
          cleaned.length > 0 ? cleaned : undefined,
          cleaned.length > 1 ? (nextLogic ?? "and") : undefined,
        );
      }}
    />
  );
}
