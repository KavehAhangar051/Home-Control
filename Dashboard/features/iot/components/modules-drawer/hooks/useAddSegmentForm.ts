import { useCallback, useState } from "react";
import type { VirtualSegmentAddOptions } from "@/features/iot/hooks/achaemenidState/useSegmentManagement";
import type { Segment, SegmentStateLabels } from "@/features/iot/hooks/store/types";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import {
  type AnalogInputInterpretationConfig,
  type AnalogInputSegmentOptions,
  analogInputDisplayDeltaToRawValue,
  analogInputRawDeltaToDisplayValue,
  clampAdcDeltaThreshold,
  clampAdcResolution,
  DEFAULT_ADC_DELTA_THRESHOLD,
  DEFAULT_ADC_RESOLUTION,
  DEFAULT_ADC_SAMPLE_INTERVAL_MS,
  getDefaultAnalogInputInterpretation,
  isAnalogInputType,
  normalizeAnalogInputConfig,
  normalizeAnalogInputInterpretation,
  rescaleAnalogInputInterpretation,
} from "@/features/iot/utils/analogInput";
import {
  type AnalogSegmentOptions,
  clampPwmFrequency,
  clampPwmResolution,
  DEFAULT_PWM_FREQUENCY,
  DEFAULT_PWM_RESOLUTION,
  isAnalogOutputType,
  percentToAnalogDuty,
} from "@/features/iot/utils/analogOutput";
import {
  AUX_CHIP_META,
  getAuxNodeActiveSegmentCount,
  getOccupiedRemotePins,
  isValidRemotePin,
  MAX_TOTAL_SEGMENTS,
} from "@/features/iot/utils/auxNodeUtils";
import type {
  DigitalInputSegmentOptions,
  DigitalInputSource,
  DigitalSensorModel,
} from "@/features/iot/utils/digitalInput";
import {
  isOutputSegmentType,
  type OutputDeviceCategory,
  type OutputDeviceCategoryDraft,
} from "@/features/iot/utils/outputDevice";
import { validateEsp32Pin } from "@/features/iot/utils/pinValidation";

export type SegmentSourceMode = "local" | "virtual";

export type AddSegmentWizardStep = 0 | 1 | 2;

export type AddSegmentErrorField = "form" | "local-pin" | "remote-pin" | "output-category";

export type OnAddSegmentFn = (
  type: string,
  pin: string,
  title?: string,
  group?: string,
  mode?: "switch" | "push",
  auto_off?: number,
  icon?: string,
  groupIcon?: string,
  analogConfig?: AnalogSegmentOptions,
  analogInputConfig?: AnalogInputSegmentOptions,
  virtualOptions?: VirtualSegmentAddOptions,
  stateLabels?: SegmentStateLabels,
  outputCategory?: OutputDeviceCategory,
  digitalInputConfig?: DigitalInputSegmentOptions,
  invertOutput?: boolean,
) => void;

export function useAddSegmentForm(
  segments: Segment[],
  onAddSegment: OnAddSegmentFn,
  onClose: () => void,
  targetPlaceholder?: Segment,
) {
  const showToast = useIoTStore((s) => s.showToast);
  const groupsOrder = useIoTStore((s) => s.groupsOrder);
  const auxNodes = useIoTStore((s) => s.auxNodes);

  const [step, setStep] = useState<AddSegmentWizardStep>(0);
  const [maxUnlockedStep, setMaxUnlockedStep] = useState<AddSegmentWizardStep>(0);

  const [sourceMode, setSourceModeState] = useState<SegmentSourceMode>(() =>
    targetPlaceholder?.isVirtual && targetPlaceholder.nodeId ? "virtual" : "local",
  );

  const [selectedNodeId, setSelectedNodeIdState] = useState<number | null>(
    () => targetPlaceholder?.nodeId ?? auxNodes[0]?.nodeId ?? null,
  );

  const [remotePin, setRemotePinState] = useState("");
  const [selectedType, setSelectedTypeState] = useState("gpio_toggle");
  const [targetPin, setTargetPinState] = useState("");
  const [customTitle, setCustomTitle] = useState("");
  const [activeStateLabel, setActiveStateLabel] = useState("");
  const [inactiveStateLabel, setInactiveStateLabel] = useState("");

  const [groupName, setGroupName] = useState(
    () => targetPlaceholder?.group || groupsOrder[0] || "Test",
  );

  const [segmentIcon, setSegmentIcon] = useState("");
  const [groupIcon, setGroupIcon] = useState("");
  const [errorText, setErrorText] = useState("");
  const [errorField, setErrorField] = useState<AddSegmentErrorField>("form");

  const clearValidationError = useCallback(() => {
    setErrorText("");
    setErrorField("form");
  }, []);

  const clearFieldValidationError = useCallback(
    (field: AddSegmentErrorField) => {
      if (errorField !== field) return;
      setErrorText("");
      setErrorField("form");
    },
    [errorField],
  );

  const setValidationError = (message: string, field: AddSegmentErrorField = "form") => {
    setErrorText(message);
    setErrorField(field);
  };

  const [buttonMode, setButtonMode] = useState<"switch" | "push">("switch");
  const [digitalInputSource, setDigitalInputSource] = useState<DigitalInputSource>("switch");
  const [digitalSensorModel, setDigitalSensorModel] = useState<DigitalSensorModel>("generic");
  const [invertOutput, setInvertOutput] = useState(false);
  const [outputCategory, setOutputCategoryState] = useState<OutputDeviceCategoryDraft>("");
  const [pwmResolution, setPwmResolution] = useState<number>(DEFAULT_PWM_RESOLUTION);
  const [pwmFrequency, setPwmFrequency] = useState<number>(DEFAULT_PWM_FREQUENCY);
  const [initialPercent, setInitialPercent] = useState<number>(0);
  const [adcResolution, setAdcResolution] = useState<number>(DEFAULT_ADC_RESOLUTION);

  const [adcSampleIntervalMs, setAdcSampleIntervalMs] = useState<number>(
    DEFAULT_ADC_SAMPLE_INTERVAL_MS,
  );

  const [adcDeltaThreshold, setAdcDeltaThreshold] = useState<number>(DEFAULT_ADC_DELTA_THRESHOLD);
  const [analogInputSource, setAnalogInputSourceState] = useState<"sensor" | "resistor">("sensor");

  const [analogInputInterpretation, setAnalogInputInterpretation] =
    useState<AnalogInputInterpretationConfig>(() =>
      getDefaultAnalogInputInterpretation(DEFAULT_ADC_RESOLUTION),
    );

  const setAnalogInputSource = (nextSource: "sensor" | "resistor") => {
    setAnalogInputSourceState(nextSource);

    if (nextSource === "resistor") {
      setAnalogInputInterpretation((current) => ({ ...current, model: "raw" }));
    }
  };

  const setSourceMode = (next: SegmentSourceMode) => {
    setSourceModeState(next);
    clearValidationError();
  };

  const setSelectedNodeId = useCallback(
    (next: number | null) => {
      setSelectedNodeIdState(next);
      clearValidationError();
    },
    [clearValidationError],
  );

  const setRemotePin = useCallback(
    (next: string) => {
      setRemotePinState(next);
      clearFieldValidationError("remote-pin");
    },
    [clearFieldValidationError],
  );

  const setSelectedType = (next: string) => {
    setSelectedTypeState(next);
    setOutputCategoryState("");
    setInvertOutput(false);
    setActiveStateLabel("");
    setInactiveStateLabel("");
    clearValidationError();
  };

  const setOutputCategory = (next: OutputDeviceCategoryDraft) => {
    setOutputCategoryState(next);
    clearFieldValidationError("output-category");
  };

  const setTargetPin = useCallback(
    (next: string) => {
      setTargetPinState(next);
      clearFieldValidationError("local-pin");
    },
    [clearFieldValidationError],
  );

  const effectiveNodeId =
    selectedNodeId !== null && auxNodes.some((n) => n.nodeId === selectedNodeId)
      ? selectedNodeId
      : (auxNodes[0]?.nodeId ?? null);

  const selectedAuxNode =
    effectiveNodeId !== null ? (auxNodes.find((n) => n.nodeId === effectiveNodeId) ?? null) : null;

  const handleAdcResolutionChange = (nextRes: number) => {
    const clampedRes = clampAdcResolution(nextRes);

    const nextInterpretation = rescaleAnalogInputInterpretation(
      analogInputInterpretation,
      analogInputSource,
      adcResolution,
      clampedRes,
    );

    const temperatureDelta =
      analogInputSource === "sensor" && analogInputInterpretation.model === "lm35"
        ? analogInputRawDeltaToDisplayValue(
            adcDeltaThreshold,
            analogInputInterpretation,
            adcResolution,
          )
        : null;

    setAnalogInputInterpretation(nextInterpretation);
    setAdcResolution(clampedRes);
    setAdcDeltaThreshold(
      temperatureDelta === null
        ? clampAdcDeltaThreshold(adcDeltaThreshold, clampedRes)
        : analogInputDisplayDeltaToRawValue(temperatureDelta, nextInterpretation, clampedRes),
    );
  };

  /**
   * Validates the hardware connection & type-specific configuration step (Step 1)
   * before allowing progression to the naming/grouping step or final submission.
   */
  const validateHardwareStep = (notifyWarning = false): boolean => {
    clearValidationError();

    const activeTotal = segments.filter((s) => s.type !== "placeholder").length;

    if (activeTotal >= MAX_TOTAL_SEGMENTS) {
      setValidationError(
        `حداکثر ظرفیت کل هاب مرکزی (${MAX_TOTAL_SEGMENTS} قطعه فعال) تکمیل شده است.`,
      );

      return false;
    }

    if (sourceMode === "virtual") {
      if (!selectedAuxNode) {
        setValidationError("ابتدا یک برد کمکی (ESP) انتخاب یا ثبت کن.");

        return false;
      }

      const usedOnNode = getAuxNodeActiveSegmentCount(segments, selectedAuxNode.nodeId);

      if (usedOnNode >= selectedAuxNode.pinCapacity) {
        setValidationError(
          `ظرفیت برد کمکی «${selectedAuxNode.name}» (${selectedAuxNode.pinCapacity} پایه) تکمیل شده است.`,
        );

        return false;
      }

      const trimmedRemote = remotePin.trim();

      if (!trimmedRemote) {
        setValidationError(
          "شماره پایه روی برد کمکی را وارد یا از پایه‌های پیشنهادی انتخاب کن.",
          "remote-pin",
        );

        return false;
      }

      const parsedRemote = Number(trimmedRemote);

      if (!isValidRemotePin(parsedRemote)) {
        setValidationError(
          "شماره پایه روی برد کمکی باید عددی صحیح بین 0 تا 39 باشد.",
          "remote-pin",
        );

        return false;
      }

      const chipMeta = AUX_CHIP_META[selectedAuxNode.chipType];

      if (
        chipMeta?.supportedSegmentTypes &&
        !chipMeta.supportedSegmentTypes.includes(selectedType)
      ) {
        setValidationError(
          `برد ${chipMeta.shortLabel} در حال حاضر فقط از «خروجی دیجیتال» پشتیبانی می‌کند.`,
        );

        return false;
      }

      if (chipMeta?.validRemotePins && !chipMeta.validRemotePins.includes(parsedRemote)) {
        setValidationError(
          `روی برد ${chipMeta.shortLabel} فقط پایه‌های GPIO ${chipMeta.validRemotePins.join("، ")} مجاز هستند.`,
          "remote-pin",
        );

        return false;
      }

      const occupied = getOccupiedRemotePins(segments, selectedAuxNode.nodeId);

      if (occupied.has(parsedRemote)) {
        setValidationError(
          `پایه GPIO ${parsedRemote} روی برد «${selectedAuxNode.name}» قبلاً استفاده شده است.`,
          "remote-pin",
        );

        return false;
      }

      if (isOutputSegmentType(selectedType) && outputCategory === "") {
        setValidationError(
          "نوع دستگاه متصل به این خروجی را انتخاب کن (تجهیزات روشنایی یا سایر تجهیزات).",
          "output-category",
        );

        return false;
      }

      return true;
    }

    const finalPin = targetPin.trim();

    if (!finalPin) {
      setValidationError(
        "شماره پایه (GPIO) را وارد یا از پایه‌های پیشنهادی انتخاب کن.",
        "local-pin",
      );

      return false;
    }

    const validation = validateEsp32Pin(finalPin, selectedType);

    if (!validation.isValid) {
      setValidationError(validation.message, "local-pin");

      return false;
    }

    if (notifyWarning && validation.isWarning) {
      showToast(validation.message, "success");
    }

    const normalizedLocalPin = Number(finalPin);

    const occupiedLocalSegment = segments.find(
      (segment) =>
        segment.type !== "placeholder" &&
        !segment.isVirtual &&
        segment.pin.trim() !== "" &&
        Number(segment.pin.trim()) === normalizedLocalPin,
    );

    if (occupiedLocalSegment) {
      setValidationError(
        `پایه GPIO ${normalizedLocalPin} قبلاً به «${occupiedLocalSegment.title || "قطعه دیگری"}» اختصاص یافته است.`,
        "local-pin",
      );

      return false;
    }

    if (isOutputSegmentType(selectedType) && outputCategory === "") {
      setValidationError(
        "نوع دستگاه متصل به این خروجی را انتخاب کن (تجهیزات روشنایی یا سایر تجهیزات).",
        "output-category",
      );

      return false;
    }

    return true;
  };

  const goToNextStep = () => {
    clearValidationError();

    if (step === 0) {
      setStep(1);
      setMaxUnlockedStep((prev) => (prev === 0 ? 1 : prev));

      return;
    }

    if (step === 1) {
      // Hardware validation belongs to final submission, not wizard navigation.
      // Let users complete naming/group details even when a pin still needs correction.
      setStep(2);
      setMaxUnlockedStep(2);
    }
  };

  const goToPrevStep = () => {
    clearValidationError();
    setStep((prev) => (prev === 2 ? 1 : prev === 1 ? 0 : 0));
  };

  const goToStep = (nextIndex: number) => {
    if (!Number.isInteger(nextIndex) || nextIndex < 0 || nextIndex > 2) return;
    const clamped: AddSegmentWizardStep = nextIndex === 2 ? 2 : nextIndex === 1 ? 1 : 0;

    if (clamped <= step) {
      clearValidationError();
      setStep(clamped);

      return;
    }

    if (clamped === 1 && maxUnlockedStep >= 1) {
      clearValidationError();
      setStep(1);

      return;
    }

    if (clamped === 2 && maxUnlockedStep >= 2) {
      clearValidationError();
      setStep(2);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (step < 2) {
      goToNextStep();

      return;
    }

    if (!validateHardwareStep(true)) {
      setStep(1);

      return;
    }

    const isAnalogOutput = isAnalogOutputType(selectedType);
    const isAnalogInput = isAnalogInputType(selectedType);
    const resolvedResolution = clampPwmResolution(pwmResolution);
    const resolvedFrequency = clampPwmFrequency(pwmFrequency);

    const analogConfig: AnalogSegmentOptions | undefined = isAnalogOutput
      ? {
          pwmResolution: resolvedResolution,
          pwmFrequency: resolvedFrequency,
          initialValue: percentToAnalogDuty(initialPercent, resolvedResolution),
        }
      : undefined;

    const analogInputConfig: AnalogInputSegmentOptions | undefined = isAnalogInput
      ? {
          source: analogInputSource,
          ...normalizeAnalogInputConfig({
            source: analogInputSource,
            adcResolution,
            adcSampleIntervalMs,
            adcDeltaThreshold,
          }),
          interpretation: normalizeAnalogInputInterpretation(
            analogInputInterpretation,
            analogInputSource,
            adcResolution,
          ),
        }
      : undefined;

    const digitalInputConfig: DigitalInputSegmentOptions | undefined =
      selectedType === "input"
        ? {
            source: digitalInputSource,
            ...(digitalInputSource === "sensor" ? { sensorModel: digitalSensorModel } : {}),
          }
        : undefined;

    const stateLabels: SegmentStateLabels | undefined =
      (selectedType === "gpio_toggle" || selectedType === "input") &&
      (activeStateLabel.trim() || inactiveStateLabel.trim())
        ? {
            ...(activeStateLabel.trim() ? { active: activeStateLabel.trim() } : {}),
            ...(inactiveStateLabel.trim() ? { inactive: inactiveStateLabel.trim() } : {}),
          }
        : undefined;

    const resolvedOutputCategory: OutputDeviceCategory | undefined =
      isOutputSegmentType(selectedType) &&
      (outputCategory === "lighting" || outputCategory === "other")
        ? outputCategory
        : undefined;

    if (sourceMode === "virtual" && selectedAuxNode) {
      const parsedRemote = Number(remotePin.trim());

      const defaultTitle =
        selectedType === "input"
          ? `ورودی دیجیتال (GPIO ${parsedRemote})`
          : isAnalogOutput
            ? `خروجی آنالوگ (GPIO ${parsedRemote})`
            : isAnalogInput
              ? `ورودی آنالوگ (GPIO ${parsedRemote})`
              : `کلید کنترل (GPIO ${parsedRemote})`;

      onAddSegment(
        selectedType,
        "",
        customTitle.trim() || defaultTitle,
        selectedAuxNode.groupName,
        isAnalogOutput || isAnalogInput ? undefined : buttonMode,
        undefined,
        segmentIcon || undefined,
        undefined,
        analogConfig,
        analogInputConfig,
        {
          isVirtual: true,
          nodeId: selectedAuxNode.nodeId,
          remotePin: parsedRemote,
        },
        stateLabels,
        resolvedOutputCategory,
        digitalInputConfig,
        invertOutput,
      );
    } else {
      const finalPin = targetPin.trim();

      const defaultTitle =
        selectedType === "input"
          ? `ورودی دیجیتال (GPIO ${finalPin})`
          : isAnalogOutput
            ? `خروجی آنالوگ (GPIO ${finalPin})`
            : isAnalogInput
              ? `ورودی آنالوگ (GPIO ${finalPin})`
              : `کلید کنترل (GPIO ${finalPin})`;

      onAddSegment(
        selectedType,
        finalPin,
        customTitle.trim() || defaultTitle,
        groupName.trim() || "Test",
        isAnalogOutput || isAnalogInput ? undefined : buttonMode,
        undefined,
        segmentIcon || undefined,
        groupIcon || undefined,
        analogConfig,
        analogInputConfig,
        undefined,
        stateLabels,
        resolvedOutputCategory,
        digitalInputConfig,
        invertOutput,
      );
    }

    setCustomTitle("");
    setActiveStateLabel("");
    setInactiveStateLabel("");
    setOutputCategoryState("");
    setInvertOutput(false);
    setGroupName(groupsOrder[0] ?? "Test");
    setTargetPinState("");
    setRemotePinState("");
    setSegmentIcon("");
    setGroupIcon("");
    setButtonMode("switch");
    setDigitalInputSource("switch");
    setDigitalSensorModel("generic");
    setPwmResolution(DEFAULT_PWM_RESOLUTION);
    setPwmFrequency(DEFAULT_PWM_FREQUENCY);
    setInitialPercent(0);
    setAdcResolution(DEFAULT_ADC_RESOLUTION);
    setAdcSampleIntervalMs(DEFAULT_ADC_SAMPLE_INTERVAL_MS);
    setAdcDeltaThreshold(DEFAULT_ADC_DELTA_THRESHOLD);
    setAnalogInputSourceState("sensor");
    setAnalogInputInterpretation(getDefaultAnalogInputInterpretation(DEFAULT_ADC_RESOLUTION));
    clearValidationError();
    setStep(0);
    setMaxUnlockedStep(0);
    onClose();
  };

  return {
    step,
    maxUnlockedStep,
    goToNextStep,
    goToPrevStep,
    goToStep,
    sourceMode,
    setSourceMode,
    auxNodes,
    selectedNodeId: effectiveNodeId,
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
  };
}
