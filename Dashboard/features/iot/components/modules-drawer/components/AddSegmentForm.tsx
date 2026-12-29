"use client";

import { AnimatePresence } from "motion/react";
import type { MouseEvent } from "react";
import { lazy, Suspense, useCallback, useState } from "react";
import { AutoHeight } from "@/components/animate-ui/primitives/effects";
import { ProgressSteps } from "@/components/dissolve/progress-steps";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { Card } from "@/components/ui/card";
import { Cpu } from "@/components/ui/hugeicons-groups/controls";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { Segment } from "@/features/iot/hooks/store/types";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { useMediaQuery } from "@/features/iot/hooks/useMediaQuery";
import { cn } from "@/lib/utils";
import { type OnAddSegmentFn, useAddSegmentForm } from "../hooks/useAddSegmentForm";
import AddSegmentFormActions from "./AddSegmentFormActions";
import AddSegmentTypeStep from "./AddSegmentTypeStep";
import AddSegmentWizardStepFrame from "./AddSegmentWizardStepFrame";
import { WIZARD_STEP_LABELS } from "./segmentWizardMeta";

const loadHardwareStep = () => import("./AddSegmentHardwareStep");
const LazyHardwareStep = lazy(loadHardwareStep);
const loadDetailsStep = () => import("./AddSegmentDetailsStep");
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

interface AddSegmentFormProps {
  onAddSegment: OnAddSegmentFn;
  onClose: () => void;
  segments: Segment[];
  animationsEnabled: boolean;
  targetPlaceholder?: Segment;
  embeddedInModal?: boolean;
}

export default function AddSegmentForm({
  onAddSegment,
  onClose,
  segments,
  animationsEnabled,
  targetPlaceholder,
  embeddedInModal = false,
}: AddSegmentFormProps) {
  const openAuxNodeModal = useIoTStore((state) => state.openAuxNodeModal);
  const dashboardReduced = useDashboardReducedMotion();
  const reduceMotion = !animationsEnabled || dashboardReduced;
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
    activeStateLabel,
    setActiveStateLabel,
    inactiveStateLabel,
    setInactiveStateLabel,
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
    digitalInputSource,
    setDigitalInputSource,
    digitalSensorModel,
    setDigitalSensorModel,
    invertOutput,
    setInvertOutput,
    outputCategory,
    setOutputCategory,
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
    analogInputSource,
    setAnalogInputSource,
    analogInputInterpretation,
    setAnalogInputInterpretation,
    groupsOrder,
    handleSubmit,
  } = useAddSegmentForm(segments, onAddSegment, onClose, targetPlaceholder);

  const handleNext = useCallback(
    (event: MouseEvent<HTMLButtonElement>) => {
      event.preventDefault();
      setStepDirection(1);
      goToNextStep();
    },
    [goToNextStep],
  );

  const handlePrev = useCallback(() => {
    setStepDirection(-1);
    goToPrevStep();
  }, [goToPrevStep]);

  const handleStepClick = useCallback(
    (targetIndex: number) => {
      setStepDirection(targetIndex >= step ? 1 : -1);
      goToStep(targetIndex);
    },
    [goToStep, step],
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

    if (step === 1) void loadDetailsStep().catch(() => undefined);
  }, [step]);

  const slideOffset = stepDirection * -14;

  const focusTargetId =
    errorText && errorField !== "form"
      ? (
          {
            "local-pin": "esp32-hardware-pin",
            "remote-pin": "virtual-remote-pin-input",
            "output-category": "output-device-category",
          } as const
        )[errorField]
      : undefined;

  return (
    <form
      onSubmit={handleSubmit}
      autoComplete="off"
      aria-label="افزودن قطعه جدید"
      data-wizard-root
      className="flex w-full min-w-0 scroll-mt-24 flex-col"
    >
      <div className={cn("min-w-0", !embeddedInModal && "sm:bezel-shell")}>
        <Card
          className={cn(
            "flex w-full min-w-0 flex-col overflow-hidden !gap-0",
            embeddedInModal ? "border-0 bg-transparent !p-0 shadow-none" : "bezel-core !p-fluid-md",
          )}
        >
          <header className="flex flex-col gap-fluid-xs pb-fluid-sm">
            {!embeddedInModal && (
              <div className="flex flex-wrap items-center justify-between gap-fluid-xs">
                <button
                  type="button"
                  onClick={() => openAuxNodeModal()}
                  className={cn(
                    "inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold text-text-secondary hover:bg-card-hover-bg hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                    animationsEnabled ? "transition-colors" : "transition-none",
                    "motion-reduce:transition-none",
                  )}
                >
                  <Cpu
                    className="size-3.5 shrink-0 text-accent3"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>افزودن برد کمکی</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="بستن فرم افزودن قطعه"
                  className={cn(
                    "inline-flex shrink-0 cursor-pointer items-center rounded-lg px-2 py-1.5 text-xs font-medium text-text-secondary hover:bg-card-hover-bg hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                    animationsEnabled ? "transition-colors" : "transition-none",
                    "motion-reduce:transition-none",
                  )}
                >
                  بستن
                </button>
              </div>
            )}

            <ProgressSteps
              steps={STEP_LABELS}
              current={step}
              variant="bars"
              size={isSmUp ? "md" : "sm"}
              reducedMotion={reduceMotion}
              ariaLabel="مراحل افزودن قطعه"
              onStepPress={handleProgressStepPress}
              canStepPress={canNavigateToStep}
              labelClassName="font-sans"
            />

            <p role="status" className="sr-only" aria-atomic="true">
              مرحله {step + 1} از {STEP_LABELS.length}: {STEP_LABELS[step]}
            </p>
          </header>

          <div className="flex min-w-0 flex-col gap-fluid-sm">
            <div className="min-w-0">
              {/* ResizeObserver tracks swaps and nested panels without measuring every slider text update. */}
              <AutoHeight
                observeContentMutations={typeof ResizeObserver === "undefined"}
                className="py-0.5"
              >
                <AnimatePresence mode="wait" initial={false}>
                  {step === 0 && (
                    <AddSegmentWizardStepFrame
                      key="add-segment-step-0"
                      slideOffset={slideOffset}
                      reduceMotion={reduceMotion}
                      label={STEP_LABELS[0] ?? ""}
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
                      label={STEP_LABELS[1] ?? ""}
                      {...(focusTargetId !== undefined ? { focusTargetId } : {})}
                    >
                      <Suspense fallback={<StepLoadingFallback label="تنظیمات سخت‌افزاری" />}>
                        <TooltipProvider delay={110}>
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
                            segments={segments}
                            onOpenAuxNodeModal={openAuxNodeModal}
                            buttonMode={buttonMode}
                            setButtonMode={setButtonMode}
                            digitalInputSource={digitalInputSource}
                            setDigitalInputSource={setDigitalInputSource}
                            digitalSensorModel={digitalSensorModel}
                            setDigitalSensorModel={setDigitalSensorModel}
                            invertOutput={invertOutput}
                            setInvertOutput={setInvertOutput}
                            outputCategory={outputCategory}
                            setOutputCategory={setOutputCategory}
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
                            analogInputSource={analogInputSource}
                            setAnalogInputSource={setAnalogInputSource}
                            analogInputInterpretation={analogInputInterpretation}
                            setAnalogInputInterpretation={setAnalogInputInterpretation}
                            errorText={errorText}
                            errorField={errorField}
                            animationsEnabled={animationsEnabled}
                          />
                        </TooltipProvider>
                      </Suspense>
                    </AddSegmentWizardStepFrame>
                  )}

                  {step === 2 && (
                    <AddSegmentWizardStepFrame
                      key="add-segment-step-2"
                      slideOffset={slideOffset}
                      reduceMotion={reduceMotion}
                      label={STEP_LABELS[2] ?? ""}
                    >
                      <Suspense fallback={<StepLoadingFallback label={STEP_LABELS[2] ?? ""} />}>
                        <TooltipProvider delay={110}>
                          <LazyDetailsStep
                            selectedType={selectedType}
                            customTitle={customTitle}
                            setCustomTitle={setCustomTitle}
                            activeStateLabel={activeStateLabel}
                            setActiveStateLabel={setActiveStateLabel}
                            inactiveStateLabel={inactiveStateLabel}
                            setInactiveStateLabel={setInactiveStateLabel}
                            groupName={groupName ?? ""}
                            setGroupName={setGroupName}
                            segmentIcon={segmentIcon}
                            setSegmentIcon={setSegmentIcon}
                            groupIcon={groupIcon}
                            setGroupIcon={setGroupIcon}
                            existingGroups={groupsOrder}
                            {...(sourceMode === "virtual" && selectedAuxNode?.groupName !== undefined
                              ? { lockedGroupName: selectedAuxNode.groupName }
                              : {})}
                          />
                        </TooltipProvider>
                      </Suspense>
                    </AddSegmentWizardStepFrame>
                  )}
                </AnimatePresence>
              </AutoHeight>
            </div>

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
        </Card>
      </div>
    </form>
  );
}
