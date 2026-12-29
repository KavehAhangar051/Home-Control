"use client";

import { AnimatePresence, m } from "motion/react";
import { type ReactNode, useEffect, useId, useState } from "react";
import { AutoHeight, Effect } from "@/components/animate-ui/primitives/effects";
import { ProgressSteps } from "@/components/dissolve/progress-steps";
// Source: https://microinteractions.dev/chevron-morph/
import { CHEVRON_MORPH_HOST_CLASSES, ChevronMorphIcon } from "@/components/microinteractions";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Edit2, Info, Thermometer } from "@/components/ui/hugeicons-groups/controls";
import { Clock, Clock3, Plus } from "@/components/ui/hugeicons-groups/shell";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ActionConditionsEditor } from "@/features/iot";
import type {
  MacroConditionParameter,
  SegmentConditionParameter,
} from "@/features/iot/hooks/store/types";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { validateConditionEntry } from "@/features/iot/utils/macroEngine";
import {
  DURATION,
  EASE_IN_OUT,
  EASE_OUT,
  ERROR_SHAKE_KEYFRAMES,
  TRANSITION_ENTER_QUICK,
  TRANSITION_EXIT_QUICK,
} from "@/lib/ease";
import { cn } from "@/lib/utils";
import {
  type AutomationFormHookValue,
  useOptionalAutomationContext,
} from "../../context/AutomationContext";
import ActionBuilder from "./ActionBuilder";
import {
  ScheduleFields,
  TimerFields,
  WeatherConditionFields,
  WeatherIntervalFields,
} from "./AutomationFields";

function isSegmentCondition<T extends { parameter: MacroConditionParameter }>(
  condition: T,
): condition is T & { parameter: SegmentConditionParameter } {
  return condition.parameter !== "time_range";
}

interface TriggerModeOption {
  value: "schedule" | "timer" | "weather";
  label: string;
  icon: typeof Clock3;
}

const TRIGGER_MODE_OPTIONS: readonly TriggerModeOption[] = [
  { value: "schedule", label: "زمان‌بندی", icon: Clock3 },
  { value: "timer", label: "تایمر", icon: Clock },
  { value: "weather", label: "آب‌وهوا", icon: Thermometer },
];

const STEP_LABELS = ["محرک", "شرط‌ها", "عملیات"] as const;

interface AutomationFormProps {
  formHook?: AutomationFormHookValue;
}

interface AutomationWizardStepFrameProps {
  children: ReactNode;
  slideOffset: number;
  reduceMotion: boolean;
}

function AutomationWizardStepFrame({
  children,
  slideOffset,
  reduceMotion,
}: AutomationWizardStepFrameProps) {
  return (
    <m.div
      initial={reduceMotion ? false : { opacity: 0, x: slideOffset }}
      animate={{ opacity: 1, x: 0 }}
      exit={
        reduceMotion
          ? { opacity: 0, transition: { duration: 0 } }
          : { opacity: 0, x: -slideOffset, transition: { duration: 0.14, ease: EASE_OUT } }
      }
      transition={reduceMotion ? { duration: 0 } : { duration: 0.2, ease: EASE_OUT }}
    >
      {children}
    </m.div>
  );
}

export default function AutomationForm({ formHook: propFormHook }: AutomationFormProps) {
  const titleId = useId();
  const weatherCondId = useId();
  const segments = useIoTStore((s) => s.segments);
  const dashboardReduced = useDashboardReducedMotion();
  const reduceMotion = dashboardReduced;
  const formErrorId = useId();
  const context = useOptionalAutomationContext();
  const resolvedHook = propFormHook ?? context?.formHook;

  if (!resolvedHook) {
    throw new Error("AutomationForm requires AutomationProvider or a formHook prop");
  }

  const {
    editingId,
    title,
    setTitle,
    time,
    setTime,
    days,
    setDays,
    repeatCount,
    setRepeatCount,
    autoType,
    setAutoType,
    delayHours,
    setDelayHours,
    delayMinutes,
    setDelayMinutes,
    delaySeconds,
    setDelaySeconds,
    city,
    setCity,
    temperatureThreshold,
    setTemperatureThreshold,
    temperatureCondition,
    setTemperatureCondition,
    intervalMinutes,
    setIntervalMinutes,
    hasWeatherCondition,
    setHasWeatherCondition,
    isGettingLocation,
    actions,
    setActions,
    segmentConditions,
    setSegmentConditions,
    segmentConditionLogic,
    setSegmentConditionLogic,
    handleGetLocation,
    resetForm,
    handleSave,
  } = resolvedHook;

  const [step, setStep] = useState(0);
  const [maxUnlockedStep, setMaxUnlockedStep] = useState(0);
  const [stepDirection, setStepDirection] = useState<1 | -1>(1);
  const [formError, setFormError] = useState("");

  useEffect(() => {
    if (!editingId) return;
    setStep(0);
    setMaxUnlockedStep(0);
    setStepDirection(1);
    setFormError("");
  }, [editingId]);

  useEffect(() => {
    if (!formError) return;
    const activeStep = document.querySelector<HTMLElement>(`[data-automation-step="${step}"]`);
    const invalidField = activeStep?.querySelector<HTMLElement>('[aria-invalid="true"]');

    const focusableSelector =
      'input:not([type="checkbox"]):not([disabled]), [role="combobox"], button:not([disabled])';

    const target =
      (invalidField?.matches(focusableSelector) ? invalidField : null) ??
      invalidField?.querySelector<HTMLElement>(focusableSelector) ??
      activeStep?.querySelector<HTMLElement>(focusableSelector);

    target?.focus({ preventScroll: true });
  }, [formError, step]);

  const validateTrigger = (): boolean => {
    if (!title.trim()) {
      setFormError("عنوان اتوماسیون را وارد کن");

      return false;
    }

    if (autoType === "timer") {
      const dHours = Number(delayHours) || 0;
      const dMins = Number(delayMinutes) || 0;
      const dSecs = Number(delaySeconds) || 0;

      if (dHours <= 0 && dMins <= 0 && dSecs <= 0) {
        setFormError("مدت تاخیر (ساعت، دقیقه یا ثانیه) را مشخص کن");

        return false;
      }
    } else if (autoType === "weather") {
      if (!intervalMinutes) {
        setFormError("بازه بررسی آب‌وهوا را مشخص کن");

        return false;
      }
    } else if (!time || days.length === 0) {
      setFormError("ساعت اجرا و حداقل یک روز هفته را انتخاب کن");

      return false;
    }

    return true;
  };

  const validateConditions = (): boolean => {
    if (
      (autoType === "weather" || hasWeatherCondition) &&
      (!city.trim() || temperatureThreshold === "")
    ) {
      setFormError(
        autoType === "weather"
          ? "شهر و آستانه دما را برای محرک آب‌وهوا کامل کن"
          : "نام شهر و آستانه دما را برای شرط آب‌وهوا وارد کن",
      );

      return false;
    }

    for (let i = 0; i < segmentConditions.length; i++) {
      const cond = segmentConditions[i];
      if (!cond) continue;
      const condErr = validateConditionEntry(
        cond,
        segmentConditions.length > 1 ? `شرط قطعه ${i + 1}` : "شرط قطعه",
        segments,
      );

      if (condErr) {
        setFormError(condErr);

        return false;
      }
    }

    return true;
  };

  const validateActions = (): boolean => {
    if (actions.length === 0) {
      setFormError("حداقل یک عملیات به لیست اضافه کن");

      return false;
    }

    return true;
  };

  const handleNext = () => {
    setFormError("");

    if (step === 0 && !validateTrigger()) return;

    if (step === 1 && !validateConditions()) return;

    setStepDirection(1);
    setStep((currentStep) => Math.min(currentStep + 1, STEP_LABELS.length - 1));
    setMaxUnlockedStep((currentStep) =>
      Math.max(currentStep, Math.min(step + 1, STEP_LABELS.length - 1)),
    );
  };

  const handlePrevious = () => {
    setFormError("");
    setStepDirection(-1);
    setStep((currentStep) => Math.max(0, currentStep - 1));
  };

  const handleStepClick = (targetIndex: number) => {
    if (targetIndex < 0 || targetIndex > maxUnlockedStep || targetIndex === step) return;
    setFormError("");

    if (targetIndex > step) {
      if (step === 0 && !validateTrigger()) return;

      if (targetIndex >= 2 && !validateConditions()) {
        setStepDirection(1);
        setStep(1);

        return;
      }
    }

    setStepDirection(targetIndex > step ? 1 : -1);
    setStep(targetIndex);
  };

  const handleRuleSave = () => {
    setFormError("");

    if (!validateTrigger()) {
      setStepDirection(-1);
      setStep(0);

      return;
    }

    if (!validateConditions()) {
      setStepDirection(-1);
      setStep(1);

      return;
    }

    if (!validateActions()) return;

    if (handleSave()) {
      setStep(0);
      setMaxUnlockedStep(0);
      setStepDirection(1);
    }
  };

  const handleCancelEdit = () => {
    setFormError("");
    resetForm();
    setStep(0);
    setMaxUnlockedStep(0);
  };

  const slideOffset = stepDirection * -14;

  return (
    <div className="w-full min-w-0 sm:bezel-shell">
      <form
        onSubmit={(event) => {
          event.preventDefault();

          if (step < STEP_LABELS.length - 1) handleNext();
          else handleRuleSave();
        }}
        autoComplete="off"
        aria-label={editingId ? "ویرایش اتوماسیون" : "افزودن اتوماسیون جدید"}
        className="min-w-0"
      >
        <Card className="bezel-core !relative !gap-fluid-sm !overflow-hidden !p-fluid-md">
          <header className="border-b border-border-color/80 pb-fluid-sm">
            <div className="mb-fluid-xs flex items-center justify-between gap-fluid-sm">
              <h2 className="heading-panel">
                {editingId ? "ویرایش اتوماسیون" : "افزودن اتوماسیون جدید"}
              </h2>
              {editingId && (
                <span className="inline-flex size-9 items-center justify-center rounded-lg bg-accent3/10 text-accent3">
                  <Edit2 className="size-4" aria-hidden="true" />
                </span>
              )}
            </div>
            <ProgressSteps
              steps={[...STEP_LABELS]}
              current={step}
              size="md"
              reducedMotion={reduceMotion}
              ariaLabel="مراحل افزودن اتوماسیون"
              onStepPress={handleStepClick}
              canStepPress={(index) => index <= maxUnlockedStep}
              labelClassName="font-sans"
            />
            <p role="status" aria-live="polite" className="sr-only" aria-atomic="true">
              مرحله {step + 1} از {STEP_LABELS.length}: {STEP_LABELS[step]}
            </p>
          </header>

          <div className="min-w-0 space-y-fluid-sm">
            <AutoHeight deps={[step, autoType, hasWeatherCondition]} className="py-0.5">
              <AnimatePresence mode="wait" initial={false}>
                {step === 0 && (
                  <AutomationWizardStepFrame
                    key="automation-trigger-step"
                    slideOffset={slideOffset}
                    reduceMotion={reduceMotion}
                  >
                    <section
                      data-automation-step="0"
                      aria-label="تنظیم محرک"
                      className="space-y-fluid-md"
                    >
                      <div className="space-y-fluid-xs">
                        <Label
                          htmlFor={titleId}
                          className="block text-sm font-bold text-text-primary"
                        >
                          عنوان اتوماسیون
                        </Label>
                        <Input
                          id={titleId}
                          type="text"
                          value={title}
                          onChange={(event) => {
                            setTitle(event.target.value);

                            if (formError) setFormError("");
                          }}
                          placeholder="مثال: آبیاری صبحگاهی"
                          aria-invalid={formError === "عنوان اتوماسیون را وارد کن" || undefined}
                          aria-describedby={
                            formError === "عنوان اتوماسیون را وارد کن" ? formErrorId : undefined
                          }
                          className="h-11 bg-card-bg"
                        />
                      </div>

                      <fieldset className="space-y-fluid-xs">
                        <legend className="text-sm font-bold text-text-primary">نوع محرک</legend>
                        <div className="grid grid-cols-1 gap-1 rounded-xl border border-border-color bg-bg-main p-1 @2xs/card:grid-cols-3">
                          {TRIGGER_MODE_OPTIONS.map((option) => {
                            const OptionIcon = option.icon;
                            const isSelected = autoType === option.value;

                            return (
                              <button
                                key={option.value}
                                type="button"
                                aria-pressed={isSelected}
                                onClick={() => {
                                  setAutoType(option.value);
                                  setFormError("");
                                }}
                                className={cn(
                                  "inline-flex min-h-11 min-w-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 @sm/card:px-3",
                                  isSelected
                                    ? "bg-accent3 text-accent3-foreground shadow-2xs"
                                    : "text-text-secondary hover:text-text-primary",
                                )}
                              >
                                <OptionIcon
                                  className="size-4 shrink-0"
                                  strokeWidth={1.75}
                                  aria-hidden="true"
                                />
                                <span>{option.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </fieldset>

                      <Effect
                        key={autoType}
                        {...(dashboardReduced ? { initial: false as const } : {})}
                        fade
                        slide={{ direction: "up", offset: 8 }}
                        blur={{ initialBlur: 3 }}
                        className="grid grid-cols-2 gap-fluid-sm"
                      >
                        {autoType === "schedule" && (
                          <ScheduleFields
                            time={time}
                            setTime={setTime}
                            repeatCount={repeatCount}
                            setRepeatCount={setRepeatCount}
                            days={days}
                            setDays={setDays}
                            daysInvalid={
                              formError === "ساعت اجرا و حداقل یک روز هفته را انتخاب کن" &&
                              days.length === 0
                            }
                            timeInvalid={
                              formError === "ساعت اجرا و حداقل یک روز هفته را انتخاب کن" && !time
                            }
                            errorMessageId={formErrorId}
                          />
                        )}
                        {autoType === "timer" && (
                          <TimerFields
                            delayHours={delayHours}
                            setDelayHours={setDelayHours}
                            delayMinutes={delayMinutes}
                            setDelayMinutes={setDelayMinutes}
                            delaySeconds={delaySeconds}
                            setDelaySeconds={setDelaySeconds}
                            invalid={formError === "مدت تاخیر (ساعت، دقیقه یا ثانیه) را مشخص کن"}
                            errorMessageId={formErrorId}
                          />
                        )}
                        {autoType === "weather" && (
                          <WeatherIntervalFields
                            intervalMinutes={intervalMinutes}
                            setIntervalMinutes={setIntervalMinutes}
                            invalid={formError === "بازه بررسی آب‌وهوا را مشخص کن"}
                          />
                        )}
                      </Effect>
                    </section>
                  </AutomationWizardStepFrame>
                )}

                {step === 1 && (
                  <AutomationWizardStepFrame
                    key="automation-conditions-step"
                    slideOffset={slideOffset}
                    reduceMotion={reduceMotion}
                  >
                    <section
                      data-automation-step="1"
                      aria-label="شرط‌های اتوماسیون"
                      className="space-y-fluid-md"
                    >
                      {(autoType === "schedule" || autoType === "timer") && (
                        <label
                          htmlFor={weatherCondId}
                          className={cn(
                            "flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 transition-colors",
                            hasWeatherCondition
                              ? "border-accent3/45 bg-accent3/8"
                              : "border-border-color bg-card-bg hover:bg-card-hover-bg",
                          )}
                        >
                          <Checkbox
                            id={weatherCondId}
                            checked={hasWeatherCondition}
                            onCheckedChange={(checked) => {
                              setHasWeatherCondition(checked);
                              setFormError("");
                            }}
                          />
                          <span className="text-sm font-semibold text-text-primary">
                            افزودن شرط دمای محیط
                          </span>
                        </label>
                      )}

                      {(autoType === "weather" || hasWeatherCondition) && (
                        <Effect
                          key={`automation-weather-condition-${autoType}-${String(hasWeatherCondition)}`}
                          {...(dashboardReduced ? { initial: false as const } : {})}
                          fade
                          slide={{ direction: "up", offset: 8 }}
                          blur={{ initialBlur: 3 }}
                          className="grid grid-cols-2 gap-fluid-sm"
                        >
                          <WeatherConditionFields
                            city={city}
                            setCity={setCity}
                            handleGetLocation={handleGetLocation}
                            isGettingLocation={isGettingLocation}
                            temperatureCondition={temperatureCondition}
                            setTemperatureCondition={setTemperatureCondition}
                            temperatureThreshold={temperatureThreshold}
                            setTemperatureThreshold={setTemperatureThreshold}
                            cityInvalid={
                              (formError === "شهر و آستانه دما را برای محرک آب‌وهوا کامل کن" ||
                                formError === "نام شهر و آستانه دما را برای شرط آب‌وهوا وارد کن") &&
                              !city.trim()
                            }
                            temperatureInvalid={
                              (formError === "شهر و آستانه دما را برای محرک آب‌وهوا کامل کن" ||
                                formError === "نام شهر و آستانه دما را برای شرط آب‌وهوا وارد کن") &&
                              temperatureThreshold === ""
                            }
                            errorMessageId={formErrorId}
                          />
                        </Effect>
                      )}

                      <div className="border-t border-border-color/70 pt-fluid-md">
                        <ActionConditionsEditor
                          key={editingId ?? "new"}
                          actionLabel="اتوماسیون"
                          title="شرط‌های وضعیت قطعات (بررسی در Cloudflare)"
                          conditions={segmentConditions.map((condition) => ({
                            ...condition,
                            failureMessage: "",
                          }))}
                          conditionLogic={segmentConditionLogic}
                          segments={segments}
                          allowTimeRange={false}
                          allowFailureMessage={false}
                          maxConditions={6}
                          onChange={(nextConditions, nextLogic) => {
                            const cleaned = nextConditions
                              .filter(isSegmentCondition)
                              .map(
                                ({ failureMessage: _ignored, parameter, sourcePin, ...rest }) => ({
                                  ...rest,
                                  parameter,
                                  sourcePin: sourcePin ?? "",
                                }),
                              );

                            setSegmentConditions(cleaned);

                            if (nextLogic) setSegmentConditionLogic(nextLogic);

                            if (formError) setFormError("");
                          }}
                        />
                      </div>
                    </section>
                  </AutomationWizardStepFrame>
                )}

                {step === 2 && (
                  <AutomationWizardStepFrame
                    key="automation-actions-step"
                    slideOffset={slideOffset}
                    reduceMotion={reduceMotion}
                  >
                    <section
                      data-automation-step="2"
                      aria-label="عملیات اتوماسیون"
                      className="space-y-fluid-sm"
                    >
                      <ActionBuilder
                        actions={actions}
                        setActions={setActions}
                        invalid={formError === "حداقل یک عملیات به لیست اضافه کن"}
                        errorMessageId={formErrorId}
                      />
                    </section>
                  </AutomationWizardStepFrame>
                )}
              </AnimatePresence>
            </AutoHeight>

            <AnimatePresence mode="wait">
              {formError && (
                <m.div
                  key={formError}
                  id={formErrorId}
                  role="alert"
                  aria-atomic="true"
                  initial={reduceMotion ? false : { opacity: 0, y: -4 }}
                  animate={{
                    opacity: 1,
                    y: 0,
                    x: reduceMotion ? 0 : [...ERROR_SHAKE_KEYFRAMES],
                  }}
                  exit={
                    reduceMotion
                      ? { opacity: 0, transition: { duration: 0 } }
                      : { opacity: 0, y: -4, transition: TRANSITION_EXIT_QUICK }
                  }
                  transition={
                    reduceMotion
                      ? { duration: 0 }
                      : {
                          ...TRANSITION_ENTER_QUICK,
                          x: { duration: DURATION.slow, ease: EASE_IN_OUT },
                        }
                  }
                  className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
                >
                  <Info className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span className="leading-5">{formError}</span>
                </m.div>
              )}
            </AnimatePresence>

            <footer
              className={cn(
                "flex flex-wrap items-center justify-between gap-fluid-xs border-t border-border-color/80 pt-fluid-sm pb-[max(0.5rem,env(safe-area-inset-bottom,0px))]",
                step === 0 && !editingId && "justify-end",
              )}
            >
              {editingId && (
                <Button
                  variant="ghost"
                  type="button"
                  onClick={handleCancelEdit}
                  className="min-h-11 rounded-xl border border-border-color bg-card-hover-bg px-4 text-xs font-medium text-text-secondary hover:text-text-primary"
                >
                  انصراف از ویرایش
                </Button>
              )}

              {step > 0 && (
                <Button
                  variant="ghost"
                  type="button"
                  onClick={handlePrevious}
                  className={cn(
                    CHEVRON_MORPH_HOST_CLASSES,
                    "min-h-11 gap-1.5 rounded-xl border border-border-color bg-card-hover-bg px-4 text-xs font-medium text-text-secondary hover:text-text-primary",
                  )}
                >
                  <ChevronMorphIcon direction="previous" className="size-4" />
                  <span>مرحله قبل</span>
                </Button>
              )}

              {step < 2 ? (
                <Button
                  variant="ghost"
                  type="button"
                  onClick={handleNext}
                  className={cn(
                    CHEVRON_MORPH_HOST_CLASSES,
                    "min-h-11 gap-1.5 rounded-xl bg-accent3 px-5 text-xs font-semibold text-accent3-foreground hover:bg-accent3 hover:text-accent3-foreground hover:opacity-90",
                  )}
                >
                  <span>ادامه</span>
                  <ChevronMorphIcon direction="next" className="size-4" />
                </Button>
              ) : (
                <Button
                  variant="ghost"
                  type="button"
                  onClick={handleRuleSave}
                  className="group min-h-11 gap-2 rounded-xl bg-accent3 py-2 ps-5 pe-2.5 text-xs font-semibold text-accent3-foreground transition-[opacity,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none hover:bg-accent3 hover:text-accent3-foreground hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3 active:scale-[0.96]"
                >
                  <span>{editingId ? "ذخیره تغییرات" : "ثبت اتوماسیون"}</span>
                  <span className="flex size-7 items-center justify-center rounded-lg bg-accent3-foreground/15 transition-transform duration-200 ease-[var(--ease-out)] can-hover:group-hover:scale-105 motion-reduce:transition-none">
                    {editingId ? (
                      <Edit2 strokeWidth={2} className="size-3.5" aria-hidden="true" />
                    ) : (
                      <Plus strokeWidth={2} className="size-3.5" aria-hidden="true" />
                    )}
                  </span>
                </Button>
              )}
            </footer>
          </div>
        </Card>
      </form>
    </div>
  );
}
