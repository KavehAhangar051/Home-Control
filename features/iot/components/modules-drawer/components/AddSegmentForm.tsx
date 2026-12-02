"use client";

import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { AutoHeight } from "@/components/animate-ui/primitives/effects";
import { ProgressSteps } from "@/components/dissolve/progress-steps";
import { Card } from "@/components/ui/card";
import { Cpu } from "@/components/ui/hugeicons-groups/controls";
import { ChevronLeft, ChevronRight, Plus } from "@/components/ui/hugeicons-groups/shell";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { useMediaQuery } from "@/features/iot/hooks/useMediaQuery";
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
import { cn } from "@/lib/utils";
import type { Segment } from "../core/types";
import { type OnAddSegmentFn, useAddSegmentForm } from "../hooks/useAddSegmentForm";
import AddSegmentDetailsStep from "./AddSegmentDetailsStep";
import AddSegmentHardwareStep from "./AddSegmentHardwareStep";
import AddSegmentPreviewPanel from "./AddSegmentPreviewPanel";
import AddSegmentTypeStep from "./AddSegmentTypeStep";
import { WIZARD_STEP_LABELS } from "./segmentWizardMeta";

const STEP_LABELS = [...WIZARD_STEP_LABELS];
const STEP_DESCRIPTIONS = [
  "نوع قطعه و بردی را که روی آن نصب شده انتخاب کنید.",
  "یک پایه آزاد انتخاب کنید و رفتار یا تنظیمات سخت‌افزاری آن را مشخص کنید.",
  "نام و گروه نمایش را نهایی کنید؛ تنظیمات قبلی در دسترس می‌مانند.",
] as const;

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
  const openAuxNodeModal = useIoTStore((state) => state.openAuxNodeModal);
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
    showAdvanced,
    setShowAdvanced,
    groupsOrder,
    handleSubmit,
  } = useAddSegmentForm(segments, onAddSegment, onClose, targetPlaceholder);

  const usedPins = useMemo(
    () =>
      new Set(
        segments
          .filter((segment) => segment.type !== "placeholder" && segment.pin.trim().length > 0)
          .map((segment) => segment.pin.trim()),
      ),
    [segments],
  );
  const activeSegmentCount = useMemo(
    () => segments.filter((segment) => segment.type !== "placeholder").length,
    [segments],
  );

  const resolvedGroup =
    sourceMode === "virtual"
      ? selectedAuxNode?.groupName || "—"
      : groupName.trim() || groupsOrder[0] || "Test";

  const handleNext = () => {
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

  const previewProps = {
    step,
    maxUnlockedStep,
    onJumpToStep: handleStepClick,
    selectedType,
    sourceMode,
    selectedAuxNode,
    targetPin,
    remotePin,
    customTitle,
    segmentIcon,
    resolvedGroup,
    buttonMode,
    pwmResolution,
    pwmFrequency,
    initialPercent,
    adcResolution,
    adcSampleIntervalMs,
    adcDeltaThreshold,
    adcHighThreshold,
    adcLowThreshold,
    activeSegmentCount,
    animationsEnabled,
  };

  return (
    <TooltipProvider delay={350}>
      <form
        onSubmit={handleSubmit}
        aria-label="افزودن قطعه جدید"
        className="w-full min-w-0 space-y-4"
      >
        <div className="min-w-0 sm:bezel-shell">
          <Card className="bezel-core w-full min-w-0 !gap-4 !p-3.5 sm:!gap-6 sm:!p-6 lg:!p-7">
            <header className="border-b border-border-color/80 pb-3.5 pt-0.5 sm:pb-5 sm:pt-1">
              <div className="mb-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-text-primary">افزودن قطعه جدید</p>
                  <p className="mt-0.5 text-[11px] text-text-muted">
                    انتخاب نوع، اتصال و تنظیمات قطعه
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openAuxNodeModal()}
                  className={cn(
                    "inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border-color bg-card-bg-solid px-3 text-xs font-semibold text-text-primary hover:border-accent3 hover:bg-card-hover-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3",
                    animationsEnabled ? "transition-colors" : "transition-none",
                    "motion-reduce:transition-none",
                  )}
                >
                  <Cpu className="size-3.5 shrink-0 text-accent3" strokeWidth={1.75} aria-hidden="true" />
                  <span>افزودن برد کمکی</span>
                </button>
              </div>

              <ProgressSteps
                steps={STEP_LABELS}
                current={step}
                size={isSmUp ? "lg" : "md"}
                reducedMotion={reduceMotion}
                haptics={false}
                onStepPress={(index) => {
                  if (index <= Math.max(step, maxUnlockedStep)) handleStepClick(index);
                }}
                labelClassName="font-sans"
              />

              <div className="mt-3 space-y-1" aria-live="polite" aria-atomic="true">
                <p className="text-[11px] font-semibold tabular-nums text-text-secondary">
                  مرحله {step + 1} از {STEP_LABELS.length}
                </p>
                <p className="text-xs leading-5 text-text-secondary">{STEP_DESCRIPTIONS[step]}</p>
              </div>
            </header>

            <div className="grid min-w-0 grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(260px,320px)] lg:gap-0">
              <div className="min-w-0 space-y-4 lg:pe-6">
                <AutoHeight
                  deps={[step, selectedType, sourceMode, showPwmAdvanced, showAdvanced]}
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
                      >
                        <AddSegmentTypeStep
                          selectedType={selectedType}
                          setSelectedType={setSelectedType}
                          sourceMode={sourceMode}
                          setSourceMode={setSourceMode}
                          auxNodes={auxNodes}
                          onOpenAuxNodeModal={openAuxNodeModal}
                          animationsEnabled={animationsEnabled}
                        />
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
                      >
                        <AddSegmentHardwareStep
                          selectedType={selectedType}
                          sourceMode={sourceMode}
                          auxNodes={auxNodes}
                          selectedNodeId={selectedNodeId}
                          onSelectNodeId={setSelectedNodeId}
                          remotePin={remotePin}
                          onChangeRemotePin={setRemotePin}
                          targetPin={targetPin}
                          setTargetPin={setTargetPin}
                          usedPins={usedPins}
                          segments={segments}
                          onOpenAuxNodeModal={openAuxNodeModal}
                          buttonMode={buttonMode}
                          setButtonMode={setButtonMode}
                          pwmResolution={pwmResolution}
                          setPwmResolution={setPwmResolution}
                          pwmFrequency={pwmFrequency}
                          setPwmFrequency={setPwmFrequency}
                          initialPercent={initialPercent}
                          setInitialPercent={setInitialPercent}
                          showPwmAdvanced={showPwmAdvanced}
                          onTogglePwmAdvanced={() => setShowPwmAdvanced((value) => !value)}
                          adcResolution={adcResolution}
                          handleAdcResolutionChange={handleAdcResolutionChange}
                          adcSampleIntervalMs={adcSampleIntervalMs}
                          setAdcSampleIntervalMs={setAdcSampleIntervalMs}
                          adcDeltaThreshold={adcDeltaThreshold}
                          setAdcDeltaThreshold={setAdcDeltaThreshold}
                          adcHighThreshold={adcHighThreshold}
                          setAdcHighThreshold={setAdcHighThreshold}
                          adcLowThreshold={adcLowThreshold}
                          setAdcLowThreshold={setAdcLowThreshold}
                          applyAdcPreset={applyAdcPreset}
                          errorText={errorText}
                          errorField={errorField}
                          animationsEnabled={animationsEnabled}
                        />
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
                      >
                        <AddSegmentDetailsStep
                          selectedType={selectedType}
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
                          mobilePreview={<AddSegmentPreviewPanel {...previewProps} compact />}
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
                      <span className="mt-0.5 shrink-0" aria-hidden="true">!</span>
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
                      className={cn(
                        "inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border-color bg-bg-main px-4 text-sm font-semibold text-text-primary hover:bg-card-hover-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 sm:w-auto",
                        animationsEnabled ? "transition-colors" : "transition-none",
                        "motion-reduce:transition-none",
                      )}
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
                      className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-accent3 px-5 font-sans text-sm font-bold text-accent3-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 focus-visible:ring-offset-2 focus-visible:ring-offset-ring-offset motion-reduce:transition-none sm:w-auto"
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
                      className="group inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl bg-accent3 py-2 pr-5 pl-2.5 font-sans text-sm font-bold text-accent3-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 focus-visible:ring-offset-2 focus-visible:ring-offset-ring-offset motion-reduce:transition-none sm:w-auto"
                    >
                      <span>ایجاد قطعه</span>
                      <span className="flex size-7 items-center justify-center rounded-lg bg-accent3-foreground/15 transition-transform duration-200 ease-[var(--ease-out)] group-hover:scale-105 motion-reduce:transition-none">
                        <Plus strokeWidth={2.25} className="size-4" aria-hidden="true" />
                      </span>
                    </m.button>
                  )}
                </div>
              </div>

              <div className="hidden min-w-0 lg:block">
                <AddSegmentPreviewPanel {...previewProps} />
              </div>
            </div>
          </Card>
        </div>
      </form>
    </TooltipProvider>
  );
}
