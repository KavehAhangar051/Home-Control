"use client";

import { AnimatePresence, useReducedMotion } from "motion/react";
import { lazy, Suspense, useCallback, useEffect, useId, useMemo, useState } from "react";
import { AutoHeight } from "@/components/animate-ui/primitives/effects";
import { ProgressSteps } from "@/components/dissolve/progress-steps";
import { Card } from "@/components/ui/card";
import { Cpu } from "@/components/ui/hugeicons-groups/controls";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { useMediaQuery } from "@/features/iot/hooks/useMediaQuery";
import { cn } from "@/lib/utils";
import type { Segment } from "../core/types";
import { type OnAddSegmentFn, useAddSegmentForm } from "../hooks/useAddSegmentForm";
import AddSegmentFormActions from "./AddSegmentFormActions";
import AddSegmentPreviewPanel from "./AddSegmentPreviewPanel";
import AddSegmentTypeStep from "./AddSegmentTypeStep";
import AddSegmentWizardStepFrame from "./AddSegmentWizardStepFrame";
import { WIZARD_STEP_LABELS } from "./segmentWizardMeta";

const loadHardwareStep = () => import("./AddSegmentHardwareStep");
const loadDetailsStep = () => import("./AddSegmentDetailsStep");
const LazyHardwareStep = lazy(loadHardwareStep);
const LazyDetailsStep = lazy(loadDetailsStep);

function StepLoadingFallback({ label }: { label: string }) {
  return (
    <div
      role="status"
      className="flex min-h-48 items-center justify-center rounded-xl bg-bg-main px-4 py-8 text-sm text-text-secondary"
    >
      در حال آماده‌سازی {label}…
    </div>
  );
}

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
  const wizardId = useId();
  const stepStatusId = `add-segment-step-status-${wizardId}`;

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

  const handleNext = useCallback(() => {
    document.getElementById(stepStatusId)?.focus({ preventScroll: true });
    setStepDirection(1);
    goToNextStep();
  }, [goToNextStep, stepStatusId]);

  const handlePrev = useCallback(() => {
    document.getElementById(stepStatusId)?.focus({ preventScroll: true });
    setStepDirection(-1);
    goToPrevStep();
  }, [goToPrevStep, stepStatusId]);

  const handleStepClick = useCallback(
    (targetIndex: number) => {
      document.getElementById(stepStatusId)?.focus({ preventScroll: true });
      setStepDirection(targetIndex >= step ? 1 : -1);
      goToStep(targetIndex);
    },
    [goToStep, step, stepStatusId],
  );
  const maxNavigableStep = Math.max(step, maxUnlockedStep);
  const canNavigateToStep = useCallback(
    (index: number) => index <= maxNavigableStep,
    [maxNavigableStep],
  );
  const handleProgressStepPress = useCallback(
    (index: number) => {
      if (canNavigateToStep(index)) handleStepClick(index);
    },
    [canNavigateToStep, handleStepClick],
  );
  const preloadNextStep = useCallback(() => {
    if (step === 0) void loadHardwareStep().catch(() => undefined);
    else if (step === 1) void loadDetailsStep().catch(() => undefined);
  }, [step]);

  useEffect(() => {
    if (step === 1) preloadNextStep();
  }, [preloadNextStep, step]);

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
        autoComplete="off"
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
                ariaLabel="مراحل افزودن قطعه"
                onStepPress={handleProgressStepPress}
                canStepPress={canNavigateToStep}
                labelClassName="font-sans"
              />

              <div
                id={stepStatusId}
                role="status"
                tabIndex={-1}
                className="mt-3 space-y-1 outline-none"
                aria-live="polite"
                aria-atomic="true"
              >
                <p className="text-[11px] font-semibold tabular-nums text-text-secondary">
                  مرحله {step + 1} از {STEP_LABELS.length}
                </p>
                <p className="text-xs leading-5 text-text-secondary">{STEP_DESCRIPTIONS[step]}</p>
              </div>
            </header>

            <div className="grid min-w-0 grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(260px,320px)] lg:gap-0">
              <div className="min-w-0 space-y-4 lg:pe-6">
                <AutoHeight
                  deps={[step, selectedType, sourceMode, showPwmAdvanced]}
                  className="-mx-1 px-1 py-0.5"
                >
                  <AnimatePresence mode="wait" initial={false}>
                    {step === 0 && (
                      <AddSegmentWizardStepFrame
                        key="add-segment-step-0"
                        slideOffset={slideOffset}
                        reduceMotion={reduceMotion}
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
                      </AddSegmentWizardStepFrame>
                    )}

                    {step === 1 && (
                      <AddSegmentWizardStepFrame
                        key="add-segment-step-1"
                        slideOffset={slideOffset}
                        reduceMotion={reduceMotion}
                      >
                        <Suspense fallback={<StepLoadingFallback label="تنظیمات سخت‌افزاری" />}>
                          <LazyHardwareStep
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
                        </Suspense>
                      </AddSegmentWizardStepFrame>
                    )}

                    {step === 2 && (
                      <AddSegmentWizardStepFrame
                        key="add-segment-step-2"
                        slideOffset={slideOffset}
                        reduceMotion={reduceMotion}
                      >
                        <Suspense fallback={<StepLoadingFallback label="نام‌گذاری قطعه" />}>
                          <LazyDetailsStep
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
                        </Suspense>
                      </AddSegmentWizardStepFrame>
                    )}
                  </AnimatePresence>
                </AutoHeight>

                <AddSegmentFormActions
                  step={step}
                  errorText={errorText}
                  errorField={errorField}
                  reduceMotion={reduceMotion}
                  animationsEnabled={animationsEnabled}
                  onPrevious={handlePrev}
                  onNext={handleNext}
                  onNextIntent={preloadNextStep}
                />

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
