"use client";

import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { AutoHeight, Effect } from "@/components/animate-ui/primitives/effects";
import { ProgressSteps } from "@/components/dissolve/progress-steps";
import { DashboardSlider } from "@/components/motion/dashboard-slider";
import { Card } from "@/components/ui/card";
import {
  Activity,
  Check,
  Cpu,
  Info,
  Power,
  Server,
  Waves,
} from "@/components/ui/hugeicons-groups/controls";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Plus,
  Settings2,
  Sliders,
} from "@/components/ui/hugeicons-groups/shell";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { useMediaQuery } from "@/features/iot/hooks/useMediaQuery";
import { isAnalogInputType } from "@/features/iot/utils/analogInput";
import {
  getAnalogMaxDuty,
  isAnalogOutputType,
  MAX_PWM_FREQUENCY,
  MIN_PWM_FREQUENCY,
  percentToAnalogDuty,
} from "@/features/iot/utils/analogOutput";
import {
  DURATION,
  EASE_IN,
  EASE_IN_OUT,
  EASE_OUT,
  ERROR_SHAKE_KEYFRAMES,
  SPRING_PRESS,
  TRANSITION_ENTER_QUICK,
  TRANSITION_EXIT_QUICK,
} from "@/lib/ease";
import { getSegmentIcon, hasIcon } from "@/features/iot/utils/icons";
import { cn } from "@/lib/utils";
import type { Segment } from "../core/types";
import { type OnAddSegmentFn, useAddSegmentForm } from "../hooks/useAddSegmentForm";
import AnalogInputSettingsPanel from "./AnalogInputSettingsPanel";
import ButtonModeSelector from "./ButtonModeSelector";
import FormDetailsInput from "./FormDetailsInput";
import PinSelector from "./PinSelector";
import VirtualPinSelector from "./VirtualPinSelector";

const PWM_FREQUENCY_PRESETS = [1000, 5000, 20000] as const;

const WIZARD_STEP_LABELS = ["نوع قطعه", "پایه و رفتار", "نام و گروه"];
const WIZARD_STEP_DESCRIPTIONS = [
  "نوع قطعه و بردی را که روی آن نصب شده انتخاب کنید.",
  "یک پایه آزاد انتخاب کنید و رفتار یا تنظیمات سخت‌افزاری آن را مشخص کنید.",
  "نام و گروه نمایش را نهایی کنید؛ تنظیمات قبلی در دسترس می‌مانند.",
] as const;

interface SegmentTypeOption {
  value: "gpio_toggle" | "analog_output" | "input" | "analog_input";
  label: string;
  summary: string;
  icon: typeof Power;
}

const SEGMENT_TYPE_OPTIONS: readonly SegmentTypeOption[] = [
  {
    value: "gpio_toggle",
    label: "کلید کنترل",
    summary: "چراغ، رله یا پمپ",
    icon: Power,
  },
  {
    value: "analog_output",
    label: "دیمر (PWM)",
    summary: "نور، فن یا دور موتور",
    icon: Sliders,
  },
  {
    value: "input",
    label: "ورودی دیجیتال",
    summary: "کلید، سنسور حرکت یا درب",
    icon: Activity,
  },
  {
    value: "analog_input",
    label: "سنسور آنالوگ",
    summary: "نور، رطوبت، گاز یا ولتاژ",
    icon: Waves,
  },
];

interface AddSegmentFormProps {
  onAddSegment: OnAddSegmentFn;
  onClose: () => void;
  segments: Segment[];
  animationsEnabled: boolean;
  targetPlaceholder?: Segment;
}

export default function AddSegmentForm({
  onAddSegment,
  onClose,
  segments,
  animationsEnabled,
  targetPlaceholder,
}: AddSegmentFormProps) {
  const openAuxNodeModal = useIoTStore((s) => s.openAuxNodeModal);
  const prefersReduced = useReducedMotion();
  const reduceMotion = !animationsEnabled || Boolean(prefersReduced);
  const isSmUp = useMediaQuery("(min-width: 640px)");
  const [stepDirection, setStepDirection] = useState<1 | -1>(1);
  const [showPwmAdvanced, setShowPwmAdvanced] = useState(false);

  const {
    step,
    maxUnlockedStep,
    goToNextStep,
    goToPrevStep,
    goToStep,
    sourceMode,
    setSourceMode,
    auxNodes,
    selectedNodeId,
    setSelectedNodeId,
    selectedAuxNode,
    remotePin,
    setRemotePin,
    selectedType,
    setSelectedType,
    targetPin,
    setTargetPin,
    customTitle,
    setCustomTitle,
    groupName,
    setGroupName,
    segmentIcon,
    setSegmentIcon,
    groupIcon,
    setGroupIcon,
    errorText,
    errorField,
    buttonMode,
    setButtonMode,
    pwmResolution,
    setPwmResolution,
    pwmFrequency,
    setPwmFrequency,
    initialPercent,
    setInitialPercent,
    adcResolution,
    handleAdcResolutionChange,
    adcSampleIntervalMs,
    setAdcSampleIntervalMs,
    adcDeltaThreshold,
    setAdcDeltaThreshold,
    adcHighThreshold,
    setAdcHighThreshold,
    adcLowThreshold,
    setAdcLowThreshold,
    applyAdcPreset,
    groupsOrder,
    handleSubmit,
  } = useAddSegmentForm(segments, onAddSegment, onClose, targetPlaceholder);

  const isAnalogOutput = isAnalogOutputType(selectedType);
  const isAnalogInput = isAnalogInputType(selectedType);
  const maxDuty = getAnalogMaxDuty(pwmResolution);
  const initialDuty = percentToAnalogDuty(initialPercent, pwmResolution);

  const selectedTypeMeta =
    SEGMENT_TYPE_OPTIONS.find((opt) => opt.value === selectedType) ?? SEGMENT_TYPE_OPTIONS[0];
  const SelectedTypeIcon = selectedTypeMeta.icon;
  const SegmentPreviewIcon =
    segmentIcon && hasIcon(segmentIcon) ? getSegmentIcon(segmentIcon) : SelectedTypeIcon;
  const GroupPreviewIcon = groupIcon && hasIcon(groupIcon) ? getSegmentIcon(groupIcon) : null;
  const isSegmentEmojiIcon = Boolean(segmentIcon && !hasIcon(segmentIcon));
  const isGroupEmojiIcon = Boolean(groupIcon && !hasIcon(groupIcon));

  const usedPins = useMemo(
    () =>
      new Set(
        segments
          .filter((s) => s.type !== "placeholder" && s.pin.trim().length > 0)
          .map((s) => s.pin.trim()),
      ),
    [segments],
  );

  const resolvedPinSummary =
    sourceMode === "virtual"
      ? selectedAuxNode
        ? `${selectedAuxNode.name} · GPIO ${remotePin.trim() || "—"}`
        : "برد کمکی انتخاب نشده"
      : `ESP32 · GPIO ${targetPin.trim() || "—"}`;

  const resolvedGroupSummary =
    sourceMode === "virtual"
      ? selectedAuxNode?.groupName || "—"
      : groupName.trim() || groupsOrder[0] || "Test";

  const handleNext = (event?: React.MouseEvent<HTMLButtonElement>) => {
    event?.preventDefault();
    setStepDirection(1);
    goToNextStep();
  };

  const handlePrev = () => {
    setStepDirection(-1);
    goToPrevStep();
  };

  const handleStepClick = (targetIndex: number) => {
    setStepDirection(targetIndex >= step ? 1 : -1);
    goToStep(targetIndex);
  };

  const slideOffset = stepDirection * -14;

  useEffect(() => {
    if (!errorText || step !== 1) return;

    const fieldId =
      errorField === "local-pin"
        ? "esp32-hardware-pin"
        : errorField === "remote-pin"
          ? "virtual-remote-pin-input"
          : errorField === "adc-threshold"
            ? "adc-low-threshold-input"
            : null;

    if (fieldId) document.getElementById(fieldId)?.focus();
  }, [errorField, errorText, step]);

  return (
    <TooltipProvider delay={350}>
      <form onSubmit={handleSubmit} aria-label="افزودن قطعه جدید" className="w-full min-w-0 space-y-4">
      <div className="min-w-0 sm:bezel-shell">
        <Card className="bezel-core w-full min-w-0 !gap-4 !p-3.5 sm:!gap-6 sm:!p-6 lg:!p-7">
          <div className="border-b border-border-color/80 pb-3.5 pt-0.5 sm:pb-5 sm:pt-1">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-text-primary">افزودن قطعه جدید</p>
                <p className="mt-0.5 text-[11px] text-text-muted">
                  انتخاب برد مرکزی یا یکی از بردهای کمکی
                </p>
              </div>
              <button
                type="button"
                onClick={() => openAuxNodeModal()}
                className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border-color bg-card-bg-solid px-3 text-xs font-semibold text-text-primary transition-colors hover:border-accent3 hover:bg-card-hover-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
              >
                <Cpu
                  className="size-3.5 shrink-0 text-accent3"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>افزودن برد کمکی</span>
              </button>
            </div>
            <ProgressSteps
              steps={WIZARD_STEP_LABELS}
              current={step}
              size={isSmUp ? "lg" : "md"}
              reducedMotion={reduceMotion}
              onStepPress={(index) => {
                if (index <= Math.max(step, maxUnlockedStep)) {
                  handleStepClick(index);
                }
              }}
              labelClassName="font-sans"
            />
            <div className="mt-3 space-y-1" aria-live="polite" aria-atomic="true">
              <p className="text-[11px] font-semibold tabular-nums text-text-secondary">
                مرحله {step + 1} از {WIZARD_STEP_LABELS.length}
              </p>
              <p className="text-xs leading-5 text-text-secondary">
                {WIZARD_STEP_DESCRIPTIONS[step]}
              </p>
            </div>
          </div>

          <AutoHeight
            deps={[step, selectedType, sourceMode, showPwmAdvanced]}
            className="-mx-1 px-1 py-0.5"
          >
            <AnimatePresence mode="wait" initial={false}>
              {step === 0 && (
                <m.div
                  key="add-segment-step-0"
                  initial={reduceMotion ? false : { opacity: 0, x: slideOffset }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={
                    reduceMotion
                      ? { opacity: 0, transition: { duration: 0 } }
                      : {
                          opacity: 0,
                          x: -slideOffset,
                          transition: { duration: 0.14, ease: EASE_IN },
                        }
                  }
                  transition={reduceMotion ? { duration: 0 } : { duration: 0.2, ease: EASE_OUT }}
                  className="space-y-4 sm:space-y-6"
                >
                  <div className="space-y-2.5 sm:space-y-3">
                    <div className="space-y-1">
                      <h2 className="text-sm font-bold text-text-primary sm:text-base">نوع قطعه</h2>
                      <p className="text-xs leading-5 text-text-secondary sm:text-[13px]">
                        کاری را که قطعه متصل انجام می‌دهد انتخاب کنید.
                      </p>
                    </div>
                    <fieldset className="grid grid-cols-1 gap-2.5 min-[420px]:grid-cols-2 sm:gap-3">
                      <legend className="sr-only">نوع قطعه</legend>
                      {SEGMENT_TYPE_OPTIONS.map((option) => {
                        const Icon = option.icon;
                        const isSelected = selectedType === option.value;
                        return (
                          <button
                            key={option.value}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => setSelectedType(option.value)}
                            className={cn(
                              "group relative flex min-h-20 cursor-pointer flex-col items-start gap-2 rounded-xl border p-3 text-start transition-[border-color,background-color,transform] duration-150 transform-gpu motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 focus-visible:ring-offset-2 focus-visible:ring-offset-ring-offset min-[420px]:min-h-24 sm:min-h-20 sm:flex-row sm:gap-3.5 sm:p-4",
                              isSelected
                                ? "border-accent3 bg-accent3/10 ring-1 ring-accent3/25"
                                : "border-border-color bg-bg-main hover:border-text-muted/50 hover:bg-card-hover-bg",
                            )}
                          >
                            <div className="flex w-full items-center justify-between gap-2 sm:w-auto">
                              <span
                                className={cn(
                                  "flex size-9 shrink-0 items-center justify-center rounded-xl border transition-colors sm:mt-0.5 sm:size-10",
                                  isSelected
                                    ? "border-accent3/30 bg-accent3 text-accent3-foreground"
                                    : "border-border-color bg-card-bg-solid text-text-secondary group-hover:text-text-primary",
                                )}
                              >
                                <Icon
                                  className="size-4.5 sm:size-5"
                                  strokeWidth={1.75}
                                  aria-hidden="true"
                                />
                              </span>

                              <span
                                aria-hidden="true"
                                className={cn(
                                  "flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors sm:hidden",
                                  isSelected
                                    ? "border-accent3 bg-accent3 text-accent3-foreground"
                                    : "border-border-color bg-transparent text-transparent",
                                )}
                              >
                                <Check className="size-3" strokeWidth={2.5} />
                              </span>
                            </div>

                            <div className="w-full min-w-0 flex-1 space-y-0.5 sm:space-y-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="truncate font-sans text-[13px] font-bold leading-5 text-text-primary sm:text-[15px] sm:leading-6">
                                  {option.label}
                                </span>
                                <span
                                  aria-hidden="true"
                                  className={cn(
                                    "hidden size-5 shrink-0 items-center justify-center rounded-full border transition-colors sm:flex",
                                    isSelected
                                      ? "border-accent3 bg-accent3 text-accent3-foreground"
                                      : "border-border-color bg-transparent text-transparent",
                                  )}
                                >
                                  <Check className="size-3" strokeWidth={2.5} />
                                </span>
                              </div>
                              <p className="text-[11px] leading-4 text-text-secondary sm:text-[13px] sm:leading-5">
                                {option.summary}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </fieldset>
                  </div>

                  <div className="space-y-2.5 sm:space-y-3">
                    <h3 className="text-sm font-bold text-text-primary sm:text-base">برد متصل</h3>
                    <fieldset className="grid min-w-0 grid-cols-2 gap-2.5 sm:gap-3">
                      <legend className="sr-only">انتخاب برد مبدأ قطعه</legend>
                      <button
                        type="button"
                        aria-pressed={sourceMode === "local"}
                        onClick={() => setSourceMode("local")}
                        className={cn(
                          "flex min-h-14 cursor-pointer items-center gap-2.5 rounded-xl border p-2.5 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 focus-visible:ring-offset-2 focus-visible:ring-offset-ring-offset sm:min-h-16 sm:gap-3.5 sm:p-4",
                          sourceMode === "local"
                            ? "border-accent3 bg-accent3/10 ring-1 ring-accent3/25"
                            : "border-border-color bg-bg-main hover:border-text-muted/50 hover:bg-card-hover-bg",
                        )}
                      >
                        <span
                          className={cn(
                            "flex size-9 shrink-0 items-center justify-center rounded-xl border transition-colors sm:size-10",
                            sourceMode === "local"
                              ? "border-accent3/30 bg-accent3 text-accent3-foreground"
                              : "border-border-color bg-card-bg-solid text-text-secondary",
                          )}
                        >
                          <Server
                            className="size-4.5 sm:size-5"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        </span>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <span className="block truncate text-xs font-bold text-text-primary sm:text-[15px]">
                            <span className="sm:hidden">برد مرکزی</span>
                            <span className="hidden sm:inline">برد مرکزی (ESP32)</span>
                          </span>
                          <span className="block truncate text-[11px] text-text-secondary sm:text-[13px]">
                            <span className="sm:hidden">هاب اصلی</span>
                            <span className="hidden sm:inline">پایه‌های هاب اصلی</span>
                          </span>
                        </div>
                        <span
                          aria-hidden="true"
                          className={cn(
                            "hidden size-5 shrink-0 items-center justify-center rounded-full border transition-colors sm:flex",
                            sourceMode === "local"
                              ? "border-accent3 bg-accent3 text-accent3-foreground"
                              : "border-border-color bg-transparent text-transparent",
                          )}
                        >
                          <Check className="size-3" strokeWidth={2.5} />
                        </span>
                      </button>

                      <button
                        type="button"
                        aria-pressed={sourceMode === "virtual"}
                        onClick={() => setSourceMode("virtual")}
                        className={cn(
                          "flex min-h-14 cursor-pointer items-center gap-2.5 rounded-xl border p-2.5 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 focus-visible:ring-offset-2 focus-visible:ring-offset-ring-offset sm:min-h-16 sm:gap-3.5 sm:p-4",
                          sourceMode === "virtual"
                            ? "border-accent3 bg-accent3/10 ring-1 ring-accent3/25"
                            : "border-border-color bg-bg-main hover:border-text-muted/50 hover:bg-card-hover-bg",
                        )}
                      >
                        <span
                          className={cn(
                            "flex size-9 shrink-0 items-center justify-center rounded-xl border transition-colors sm:size-10",
                            sourceMode === "virtual"
                              ? "border-accent3/30 bg-accent3 text-accent3-foreground"
                              : "border-border-color bg-card-bg-solid text-text-secondary",
                          )}
                        >
                          <Cpu
                            className="size-4.5 sm:size-5"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        </span>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-xs font-bold text-text-primary sm:text-[15px]">
                              <span className="sm:hidden">برد کمکی</span>
                              <span className="hidden sm:inline">برد کمکی بی‌سیم</span>
                            </span>
                            {auxNodes.length > 0 && (
                              <span className="rounded-md bg-accent3/15 px-1.5 py-0.5 font-mono text-[11px] leading-none font-semibold tabular-nums text-accent3">
                                {auxNodes.length}
                              </span>
                            )}
                          </div>
                          <span className="block truncate text-[11px] text-text-secondary sm:text-[13px]">
                            <span className="sm:hidden">ماژول بی‌سیم</span>
                            <span className="hidden sm:inline">ماژول جانبی متصل به هاب</span>
                          </span>
                        </div>
                        <span
                          aria-hidden="true"
                          className={cn(
                            "hidden size-5 shrink-0 items-center justify-center rounded-full border transition-colors sm:flex",
                            sourceMode === "virtual"
                              ? "border-accent3 bg-accent3 text-accent3-foreground"
                              : "border-border-color bg-transparent text-transparent",
                          )}
                        >
                          <Check className="size-3" strokeWidth={2.5} />
                        </span>
                      </button>
                    </fieldset>
                  </div>
                </m.div>
              )}

              {step === 1 && (
                <m.div
                  key="add-segment-step-1"
                  initial={reduceMotion ? false : { opacity: 0, x: slideOffset }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={
                    reduceMotion
                      ? { opacity: 0, transition: { duration: 0 } }
                      : {
                          opacity: 0,
                          x: -slideOffset,
                          transition: { duration: 0.14, ease: EASE_IN },
                        }
                  }
                  transition={reduceMotion ? { duration: 0 } : { duration: 0.2, ease: EASE_OUT }}
                  className="space-y-5 sm:space-y-7"
                >
                  <div className="space-y-1">
                    <h2 className="text-base font-bold leading-snug text-balance text-text-primary sm:text-xl">
                      اتصال و تنظیمات سخت‌افزاری
                    </h2>
                    <p className="text-xs leading-5 text-text-secondary sm:text-[13px]">
                      پایه‌ای آزاد برای {selectedTypeMeta.label} ({selectedTypeMeta.summary}) انتخاب
                      کنید. پایه‌های اشغال‌شده قابل انتخاب نیستند.
                    </p>
                  </div>

                  {sourceMode === "virtual" ? (
                    <VirtualPinSelector
                      auxNodes={auxNodes}
                      selectedNodeId={selectedNodeId}
                      onSelectNodeId={setSelectedNodeId}
                      remotePin={remotePin}
                      onChangeRemotePin={setRemotePin}
                      segments={segments}
                      onOpenAuxNodeModal={() => openAuxNodeModal()}
                      validationMessage={errorField === "remote-pin" ? errorText : undefined}
                      animationsEnabled={animationsEnabled}
                    />
                  ) : (
                    <PinSelector
                      customPin={targetPin}
                      setCustomPin={setTargetPin}
                      selectedType={selectedType}
                      usedPins={usedPins}
                      validationMessage={errorField === "local-pin" ? errorText : undefined}
                      animationsEnabled={animationsEnabled}
                    />
                  )}

                  {selectedType === "gpio_toggle" && (
                    <ButtonModeSelector
                      buttonMode={buttonMode}
                      setButtonMode={setButtonMode}
                      animationsEnabled={animationsEnabled}
                    />
                  )}

                  {isAnalogOutput && (
                    <div className="space-y-6">
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-text-primary">
                            مقدار اولیه خروجی
                          </span>
                          <span
                            className="font-mono text-sm font-semibold tabular-nums text-text-primary"
                            dir="ltr"
                          >
                            {initialPercent}% ({initialDuty}/{maxDuty})
                          </span>
                        </div>
                        <p className="text-xs leading-5 text-text-secondary">
                          این مقدار بلافاصله پس از ساخت قطعه اعمال می‌شود؛ ۰٪ یعنی خاموش و ۱۰۰٪ یعنی
                          بیشترین خروجی.
                        </p>
                        <DashboardSlider
                          defaultVariant="bubble"
                          min={0}
                          max={100}
                          step={1}
                          value={initialPercent}
                          onValueChange={setInitialPercent}
                          label="شدت اولیه"
                          format={(val) => `${val}%`}
                          unit="%"
                          aria-label="مقدار اولیه خروجی آنالوگ"
                          formatValueText={(val) => `${val} درصد`}
                        />
                      </div>

                      <div>
                        <button
                          type="button"
                          onClick={() => setShowPwmAdvanced((prev) => !prev)}
                          aria-expanded={showPwmAdvanced}
                          className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-border-color bg-bg-main px-3.5 py-2.5 text-sm font-semibold text-text-primary transition-colors hover:border-text-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
                        >
                          <span className="flex items-center gap-2">
                            <Settings2
                              className="size-4 text-accent3"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                            تنظیمات PWM
                          </span>
                          <ChevronDown
                            className={cn(
                              "size-4 text-text-secondary transition-transform duration-200 ease-[var(--ease-out)] motion-reduce:transition-none",
                              showPwmAdvanced && "rotate-180",
                            )}
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        </button>

                        <AutoHeight deps={[showPwmAdvanced]} className="-mx-1 px-1 py-0.5">
                          {showPwmAdvanced && (
                            <Effect
                              key="pwm-advanced"
                              fade
                              slide={{ direction: "down", offset: 6 }}
                              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                            >
                              <div className="grid grid-cols-1 gap-4 pt-4 sm:grid-cols-2">
                                <div className="space-y-2">
                                  <Label
                                    htmlFor="pwm-resolution-select"
                                    className="block text-sm font-bold text-text-primary"
                                  >
                                    دقت PWM (بیت)
                                  </Label>
                                  <Select
                                    id="pwm-resolution-select"
                                    aria-label="دقت PWM"
                                    value={pwmResolution}
                                    onChange={(e) =>
                                      setPwmResolution(Number.parseInt(e.target.value, 10))
                                    }
                                    className="h-11 rounded-xl font-sans text-base sm:text-sm"
                                  >
                                    <option value={8} className="bg-card-bg-solid">
                                      ۸ بیت (۰ تا ۲۵۵ — پیش‌فرض)
                                    </option>
                                    <option value={9} className="bg-card-bg-solid">
                                      ۹ بیت (۰ تا ۵۱۱)
                                    </option>
                                    <option value={10} className="bg-card-bg-solid">
                                      ۱۰ بیت (۰ تا ۱۰۲۳)
                                    </option>
                                    <option value={11} className="bg-card-bg-solid">
                                      ۱۱ بیت (۰ تا ۲۰۴۷)
                                    </option>
                                    <option value={12} className="bg-card-bg-solid">
                                      ۱۲ بیت (۰ تا ۴۰۹۵)
                                    </option>
                                  </Select>
                                  <p className="text-xs leading-5 text-text-secondary">
                                    تعداد بیت، تعداد سطح‌های قابل تنظیم شدت خروجی را تعیین می‌کند؛
                                    مقدار بیشتر، پله‌های ریزتری می‌دهد.
                                  </p>
                                </div>

                                <div className="space-y-2">
                                  <Label
                                    htmlFor="pwm-frequency-input"
                                    className="block text-sm font-bold text-text-primary"
                                  >
                                    فرکانس PWM (Hz)
                                  </Label>
                                  <Input
                                    id="pwm-frequency-input"
                                    aria-label="فرکانس PWM بر حسب هرتز"
                                    type="number"
                                    min={MIN_PWM_FREQUENCY}
                                    max={MAX_PWM_FREQUENCY}
                                    step={100}
                                    value={pwmFrequency}
                                    onChange={(e) => {
                                      const parsed = Number.parseInt(e.target.value, 10);
                                      if (!Number.isNaN(parsed)) setPwmFrequency(parsed);
                                    }}
                                    className="h-11 rounded-xl text-right font-mono text-base tabular-nums sm:text-sm"
                                    dir="ltr"
                                  />
                                  <p className="text-xs leading-5 text-text-secondary">
                                    فرکانس، تعداد چرخه‌های PWM در هر ثانیه است. مقدار مناسب به درایور
                                    و قطعه متصل‌شده بستگی دارد.
                                  </p>
                                  <div className="flex items-center gap-2" dir="ltr">
                                    {PWM_FREQUENCY_PRESETS.map((preset) => (
                                      <button
                                        key={preset}
                                        type="button"
                                        onClick={() => setPwmFrequency(preset)}
                                        className={cn(
                                          "min-h-11 cursor-pointer rounded-lg border px-3 py-2 font-mono text-xs font-medium tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3",
                                          pwmFrequency === preset
                                            ? "border-accent3 bg-accent3 font-semibold text-accent3-foreground"
                                            : "border-border-color bg-card-bg-solid text-text-secondary hover:text-text-primary",
                                        )}
                                      >
                                        {preset >= 1000 ? `${preset / 1000}kHz` : `${preset}Hz`}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              </div>
                            </Effect>
                          )}
                        </AutoHeight>
                      </div>
                    </div>
                  )}

                  {isAnalogInput && (
                    <AnalogInputSettingsPanel
                      adcResolution={adcResolution}
                      onResolutionChange={handleAdcResolutionChange}
                      adcSampleIntervalMs={adcSampleIntervalMs}
                      setAdcSampleIntervalMs={setAdcSampleIntervalMs}
                      adcDeltaThreshold={adcDeltaThreshold}
                      setAdcDeltaThreshold={setAdcDeltaThreshold}
                      adcHighThreshold={adcHighThreshold}
                      setAdcHighThreshold={setAdcHighThreshold}
                      adcLowThreshold={adcLowThreshold}
                      setAdcLowThreshold={setAdcLowThreshold}
                      onApplyPreset={applyAdcPreset}
                      animationsEnabled={animationsEnabled}
                    />
                  )}
                </m.div>
              )}

              {step === 2 && (
                <m.div
                  key="add-segment-step-2"
                  initial={reduceMotion ? false : { opacity: 0, x: slideOffset }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={
                    reduceMotion
                      ? { opacity: 0, transition: { duration: 0 } }
                      : {
                          opacity: 0,
                          x: -slideOffset,
                          transition: { duration: 0.14, ease: EASE_IN },
                        }
                  }
                  transition={reduceMotion ? { duration: 0 } : { duration: 0.2, ease: EASE_OUT }}
                  className="space-y-5 sm:space-y-6"
                >
                  <h2 className="text-base font-bold leading-snug text-balance text-text-primary sm:text-xl">
                    نام قطعه و گروه نمایش
                  </h2>

                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-color bg-secondary/40 px-4 py-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border-color bg-card-bg-solid text-accent3">
                        {isSegmentEmojiIcon ? (
                          <span className="text-lg leading-none" aria-hidden="true">{segmentIcon}</span>
                        ) : (
                          <SegmentPreviewIcon className="size-4.5" strokeWidth={1.75} aria-hidden="true" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <span className="block truncate text-sm font-bold text-text-primary">
                          {customTitle.trim() || selectedTypeMeta.label}
                        </span>
                        <span className="block truncate text-xs text-text-secondary">
                          {selectedTypeMeta.label}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-text-secondary sm:text-[13px]">
                      <span
                        className="font-mono font-medium tabular-nums text-text-primary"
                        dir="ltr"
                      >
                        {resolvedPinSummary}
                      </span>
                      <span aria-hidden="true">•</span>
                      <span className="inline-flex min-w-0 items-center gap-1.5">
                        {groupIcon && (isGroupEmojiIcon ? (
                          <span className="text-base leading-none" aria-hidden="true">{groupIcon}</span>
                        ) : GroupPreviewIcon ? (
                          <GroupPreviewIcon className="size-3.5 shrink-0 text-text-secondary" strokeWidth={1.75} aria-hidden="true" />
                        ) : null)}
                        <span>گروه: {resolvedGroupSummary}</span>
                      </span>
                    </div>
                  </div>

                  <FormDetailsInput
                    customTitle={customTitle}
                    setCustomTitle={setCustomTitle}
                    groupName={groupName}
                    setGroupName={setGroupName}
                    segmentIcon={segmentIcon}
                    setSegmentIcon={setSegmentIcon}
                    groupIcon={groupIcon}
                    setGroupIcon={setGroupIcon}
                    existingGroups={groupsOrder}
                    lockedGroupName={
                      sourceMode === "virtual" ? selectedAuxNode?.groupName : undefined
                    }
                  />
                </m.div>
              )}
            </AnimatePresence>
          </AutoHeight>

          <AnimatePresence mode="wait">
            {errorText && errorField === "form" && (
              <m.div
                key={errorText}
                role="alert"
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
                className="flex items-start gap-2.5 rounded-xl border border-destructive/35 bg-destructive/10 px-4 py-3 text-sm text-destructive"
              >
                <Info className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span className="font-sans leading-6">{errorText}</span>
              </m.div>
            )}
          </AnimatePresence>

          <div
            className={cn(
              "flex flex-col gap-2 border-t border-border-color/80 pt-4 sm:flex-row sm:items-center sm:gap-3 sm:pt-5",
              step > 0 ? "justify-between" : "justify-end",
            )}
          >
            {step > 0 && (
              <button
                type="button"
                onClick={handlePrev}
                className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border-color bg-bg-main px-4 text-sm font-semibold text-text-primary transition-colors hover:bg-card-hover-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 sm:w-auto"
              >
                <ChevronRight className="size-4" strokeWidth={1.75} aria-hidden="true" />
                <span>مرحله قبل</span>
              </button>
            )}

            {step < 2 ? (
              <m.button
                key="add-segment-next-btn"
                type="button"
                onClick={handleNext}
                whileTap={reduceMotion ? undefined : { scale: 0.98 }}
                transition={SPRING_PRESS}
                className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-accent3 px-5 font-sans text-sm font-bold text-accent3-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 focus-visible:ring-offset-2 focus-visible:ring-offset-ring-offset sm:w-auto"
              >
                <span>{step === 0 ? "ادامه: اتصال سخت‌افزاری" : "ادامه: نام‌گذاری"}</span>
                <ChevronLeft className="size-4" strokeWidth={2} aria-hidden="true" />
              </m.button>
            ) : (
              <m.button
                key="add-segment-submit-btn"
                type="submit"
                whileTap={reduceMotion ? undefined : { scale: 0.98 }}
                transition={SPRING_PRESS}
                className="group inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl bg-accent3 py-2 pr-5 pl-2.5 font-sans text-sm font-bold text-accent3-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 focus-visible:ring-offset-2 focus-visible:ring-offset-ring-offset sm:w-auto"
              >
                <span>ایجاد قطعه</span>
                <span className="flex size-7 items-center justify-center rounded-lg bg-accent3-foreground/15 transition-transform duration-200 ease-[var(--ease-out)] group-hover:scale-105 motion-reduce:transition-none">
                  <Plus strokeWidth={2.25} className="size-4" aria-hidden="true" />
                </span>
              </m.button>
            )}
          </div>
        </Card>
      </div>
      </form>
    </TooltipProvider>
  );
}
