"use client";

import { memo } from "react";
import { AutoHeight, Effect } from "@/components/animate-ui/primitives/effects";
import { DashboardSlider } from "@/components/motion/dashboard-slider";
import { Check } from "@/components/ui/hugeicons-groups/controls";
import { ChevronDown, Settings2 } from "@/components/ui/hugeicons-groups/shell";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { Segment } from "@/features/iot/hooks/store/types";
import type { AuxNodeConfig } from "@/features/iot/services/config/types";
import type { AnalogInputInterpretationConfig } from "@/features/iot/utils/analogInput";
import { isAnalogInputType } from "@/features/iot/utils/analogInput";
import {
  getAnalogMaxDuty,
  isAnalogOutputType,
  MAX_PWM_FREQUENCY,
  MIN_PWM_FREQUENCY,
  percentToAnalogDuty,
} from "@/features/iot/utils/analogOutput";
import type { DigitalInputSource, DigitalSensorModel } from "@/features/iot/utils/digitalInput";
import {
  isOutputSegmentType,
  type OutputDeviceCategoryDraft,
} from "@/features/iot/utils/outputDevice";
import { EASE_OUT } from "@/lib/ease";
import { cn } from "@/lib/utils";
import type { AddSegmentErrorField, SegmentSourceMode } from "../hooks/useAddSegmentForm";
import AnalogInputSettingsPanel from "./AnalogInputSettingsPanel";
import ButtonModeSelector from "./ButtonModeSelector";
import DigitalInputSettingsPanel from "./DigitalInputSettingsPanel";
import OutputDeviceSettingsPanel from "./OutputDeviceSettingsPanel";
import PinSelector from "./PinSelector";
import { formatPwmFrequency, getSegmentTypeMeta } from "./segmentWizardMeta";
import VirtualPinSelector from "./VirtualPinSelector";

// Slider updates do not change the GPIO options or selection.
const LocalPins = memo(PinSelector);
const RemotePins = memo(VirtualPinSelector);
const PWM_SLIDE = { direction: "down", offset: 6 } as const;
const PWM_TRANSITION = { duration: 0.22, ease: EASE_OUT } as const;
const formatPercent = (value: number) => `${value}%`;
const formatPercentText = (value: number) => `${value} درصد`;
const PWM_FREQUENCY_PRESETS = [1000, 5000, 20000] as const;
const PWM_INTENSITY_PRESETS = [0, 25, 50, 100] as const;

interface AddSegmentHardwareStepProps {
  selectedType: string;
  sourceMode: SegmentSourceMode;
  auxNodes: AuxNodeConfig[];
  selectedNodeId: number | null;
  onSelectNodeId: (nodeId: number) => void;
  remotePin: string;
  onChangeRemotePin: (val: string) => void;
  targetPin: string;
  setTargetPin: (val: string) => void;
  segments: Segment[];
  onOpenAuxNodeModal: () => void;
  buttonMode: "switch" | "push";
  digitalInputSource: DigitalInputSource;
  setDigitalInputSource: (value: DigitalInputSource) => void;
  digitalSensorModel: DigitalSensorModel;
  setDigitalSensorModel: (value: DigitalSensorModel) => void;
  setButtonMode: (mode: "switch" | "push") => void;
  invertOutput: boolean;
  setInvertOutput: (value: boolean) => void;
  outputCategory: OutputDeviceCategoryDraft;
  setOutputCategory: (val: OutputDeviceCategoryDraft) => void;
  pwmResolution: number;
  setPwmResolution: (val: number) => void;
  pwmFrequency: number;
  setPwmFrequency: (val: number) => void;
  initialPercent: number;
  setInitialPercent: (val: number) => void;
  showPwmAdvanced: boolean;
  onTogglePwmAdvanced: () => void;
  adcResolution: number;
  handleAdcResolutionChange: (val: number) => void;
  adcSampleIntervalMs: number;
  setAdcSampleIntervalMs: (val: number) => void;
  adcDeltaThreshold: number;
  setAdcDeltaThreshold: (val: number) => void;
  analogInputSource: "sensor" | "resistor";
  setAnalogInputSource: (val: "sensor" | "resistor") => void;
  analogInputInterpretation: AnalogInputInterpretationConfig;
  setAnalogInputInterpretation: (val: AnalogInputInterpretationConfig) => void;
  errorText?: string;
  errorField?: AddSegmentErrorField;
  animationsEnabled: boolean;
}

/**
 * Step 1 of AddSegmentForm: GPIO / virtual pin assignment and type-specific
 * hardware behavior (button mode, PWM output parameters, or ADC1 sensor config).
 */
export default function AddSegmentHardwareStep({
  selectedType,
  sourceMode,
  auxNodes,
  selectedNodeId,
  onSelectNodeId,
  remotePin,
  onChangeRemotePin,
  targetPin,
  setTargetPin,
  segments,
  onOpenAuxNodeModal,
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
  showPwmAdvanced,
  onTogglePwmAdvanced,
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
  errorText,
  errorField,
  animationsEnabled,
}: AddSegmentHardwareStepProps) {
  const typeMeta = getSegmentTypeMeta(selectedType);
  const isAnalogOutput = isAnalogOutputType(selectedType);
  const isAnalogInput = isAnalogInputType(selectedType);
  const isOutput = isOutputSegmentType(selectedType);
  const maxDuty = getAnalogMaxDuty(pwmResolution);
  const initialDuty = percentToAnalogDuty(initialPercent, pwmResolution);

  return (
    <div className="@container space-y-fluid-md">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="heading-panel">اتصال و تنظیمات سخت‌افزاری</h2>
        <span className="text-xs text-text-secondary">
          {typeMeta.label} · {sourceMode === "virtual" ? "برد کمکی" : "برد مرکزی"}
        </span>
      </div>

      {sourceMode === "virtual" ? (
        <RemotePins
          auxNodes={auxNodes}
          selectedNodeId={selectedNodeId}
          onSelectNodeId={onSelectNodeId}
          remotePin={remotePin}
          onChangeRemotePin={onChangeRemotePin}
          segments={segments}
          onOpenAuxNodeModal={onOpenAuxNodeModal}
          validationMessage={errorField === "remote-pin" ? errorText : undefined}
          animationsEnabled={animationsEnabled}
        />
      ) : (
        <LocalPins
          customPin={targetPin}
          setCustomPin={setTargetPin}
          selectedType={selectedType}
          segments={segments}
          validationMessage={errorField === "local-pin" ? errorText : undefined}
          animationsEnabled={animationsEnabled}
        />
      )}

      {isOutput && (
        <OutputDeviceSettingsPanel
          outputCategory={outputCategory}
          setOutputCategory={setOutputCategory}
          error={errorField === "output-category" ? errorText : undefined}
        />
      )}

      {isOutput && (
        <label className="flex min-h-11 items-center gap-2 text-sm text-text-primary">
          <input
            type="checkbox"
            checked={invertOutput}
            onChange={(event) => setInvertOutput(event.target.checked)}
          />
          وارونگی خروجی (روشن در داشبورد، سطح پایین روی پایه)
        </label>
      )}

      {selectedType === "input" && (
        <DigitalInputSettingsPanel
          source={digitalInputSource}
          onSourceChange={setDigitalInputSource}
          sensorModel={digitalSensorModel}
          onSensorModelChange={setDigitalSensorModel}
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
        <div className="space-y-4">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold text-text-primary">مقدار اولیه خروجی</span>
              <span
                className="font-mono text-sm font-semibold tabular-nums text-text-primary"
                dir="ltr"
              >
                {initialPercent}% ({initialDuty}/{maxDuty})
              </span>
            </div>

            <DashboardSlider
              defaultVariant="bubble"
              min={0}
              max={100}
              step={1}
              value={initialPercent}
              onValueChange={setInitialPercent}
              label="شدت اولیه"
              format={formatPercent}
              unit="%"
              aria-label="مقدار اولیه خروجی آنالوگ"
              formatValueText={formatPercentText}
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs leading-5 text-text-secondary">
                پس از ساخت قطعه فوراً روی ESP32 اعمال می‌شود.
              </p>
              <div className="flex items-center gap-1.5" dir="ltr">
                {PWM_INTENSITY_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    aria-pressed={initialPercent === preset}
                    onClick={() => setInitialPercent(preset)}
                    className={cn(
                      "relative min-h-11 cursor-pointer rounded-lg border px-2.5 font-mono text-xs font-medium tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                      animationsEnabled ? "transition-colors" : "transition-none",
                      "motion-reduce:transition-none",
                      initialPercent === preset
                        ? "border-accent3 bg-accent3 font-semibold text-accent3-foreground"
                        : "border-input bg-bg-main text-text-secondary pointer-fine:hover:border-accent3 hover:text-text-primary",
                    )}
                  >
                    {initialPercent === preset && (
                      <Check aria-hidden="true" className="absolute start-0.5 top-0.5 size-3" />
                    )}
                    {preset}%
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <button
              type="button"
              onClick={onTogglePwmAdvanced}
              aria-expanded={showPwmAdvanced}
              aria-controls="pwm-advanced-settings"
              className={cn(
                "flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-input bg-bg-main px-3.5 py-2.5 text-sm font-semibold text-text-primary pointer-fine:hover:border-accent3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                animationsEnabled ? "transition-colors" : "transition-none",
                "motion-reduce:transition-none",
              )}
            >
              <span className="flex items-center gap-2">
                <Settings2
                  className="size-4 shrink-0 text-accent3"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>تنظیمات پیشرفته PWM</span>
              </span>
              <span className="flex items-center gap-2.5">
                <span
                  className="font-mono text-xs font-medium tabular-nums text-text-secondary"
                  dir="ltr"
                >
                  {pwmResolution}-bit · {formatPwmFrequency(pwmFrequency)}
                </span>
                <ChevronDown
                  className={cn(
                    "size-4 text-text-secondary ease-[var(--ease-out)] motion-reduce:transition-none",
                    animationsEnabled ? "transition-transform duration-200" : "transition-none",
                    showPwmAdvanced && "rotate-180",
                  )}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              </span>
            </button>

            <AutoHeight id="pwm-advanced-settings" className="py-0.5">
              {showPwmAdvanced && (
                <Effect key="pwm-advanced" fade slide={PWM_SLIDE} transition={PWM_TRANSITION}>
                  <div className="grid grid-cols-1 gap-fluid-sm pt-fluid-sm @min-[520px]:grid-cols-2">
                    <div className="space-y-2">
                      <Label
                        htmlFor="pwm-resolution-select"
                        className="block text-sm font-semibold text-text-primary"
                      >
                        دقت PWM (بیت)
                      </Label>
                      <Select
                        id="pwm-resolution-select"
                        name="segment-pwm-resolution"
                        aria-label="دقت PWM"
                        value={pwmResolution}
                        onChange={(e) => setPwmResolution(Number.parseInt(e.target.value, 10))}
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
                        بیت بالاتر پله‌های نرم‌تری برای دیمر روی ESP32 ایجاد می‌کند.
                      </p>
                    </div>

                    <div className="space-y-2">
                      <Label
                        htmlFor="pwm-frequency-input"
                        className="block text-sm font-semibold text-text-primary"
                      >
                        فرکانس PWM (Hz)
                      </Label>
                      <Input
                        id="pwm-frequency-input"
                        name="segment-pwm-frequency"
                        autoComplete="off"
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
                        className="h-11 rounded-xl text-start font-mono text-base tabular-nums sm:text-sm"
                        dir="ltr"
                      />
                      <div className="flex items-center gap-2" dir="ltr">
                        {PWM_FREQUENCY_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            aria-pressed={pwmFrequency === preset}
                            onClick={() => setPwmFrequency(preset)}
                            className={cn(
                              "relative min-h-11 cursor-pointer rounded-lg border px-2.5 py-1 font-mono text-xs font-medium tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                              animationsEnabled ? "transition-colors" : "transition-none",
                              "motion-reduce:transition-none",
                              pwmFrequency === preset
                                ? "border-accent3 bg-accent3 font-semibold text-accent3-foreground"
                                : "border-input bg-card-bg-solid text-text-secondary hover:text-text-primary",
                            )}
                          >
                            {pwmFrequency === preset && (
                              <Check
                                aria-hidden="true"
                                className="absolute start-0.5 top-0.5 size-3"
                              />
                            )}
                            {formatPwmFrequency(preset)}
                          </button>
                        ))}
                      </div>
                      <p className="text-xs leading-5 text-text-secondary">
                        برای LED معمولاً 5kHz و برای فن بی‌صدا 20kHz مناسب است.
                      </p>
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
          analogInputSource={analogInputSource}
          setAnalogInputSource={setAnalogInputSource}
          interpretation={analogInputInterpretation}
          setInterpretation={setAnalogInputInterpretation}
        />
      )}
    </div>
  );
}
