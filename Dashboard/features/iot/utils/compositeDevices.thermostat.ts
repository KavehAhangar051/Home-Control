import type {
  AnalogRangeAction,
  AnalogRangeRule,
  Segment,
  SegmentRule,
} from "@/features/iot/hooks/store/types";
import type { ThermostatCompositeDevice } from "@/features/iot/services/config/types";
import {
  analogInputDisplayDeltaToRawValue,
  analogInputDisplayToRawValue,
  analogInputRawToDisplayValue,
  clampAdcResolution,
  getAdcMaxValue,
  getDefaultAnalogInputInterpretation,
} from "@/features/iot/utils/analogInput";
import { getAnalogMaxDuty, isAnalogOutputSegment } from "@/features/iot/utils/analogOutput";

export type ThermostatLiveStatus = "heating" | "cooling" | "idle" | "off";

export interface ThermostatOutputCommand {
  segmentId: string;
  pin: string;
  role: "heating" | "cooling";
  desiredOn: boolean;
  isAnalogOutput: boolean;
  pwmResolution?: number;
}

export interface ThermostatEvaluation {
  currentTempC: number;
  targetTempC: number;
  hysteresisC: number;
  isCalibratedLm35: boolean;
  status: ThermostatLiveStatus;
  statusLabel: string;
  commands: ThermostatOutputCommand[];
}

/**
 * Reads temperature in °C from an analog input segment.
 * If the segment is configured as `lm35`, uses its exact calibration curve;
 * otherwise applies the standard LM35 (10mV/°C) default interpretation so the
 * thermostat always shows a readable Celsius temperature.
 */
interface ThermostatTemperatureReading {
  temperatureC: number;
  isCalibratedLm35: boolean;
}

function readThermostatTemperatureC(
  sensorSegment: Segment | undefined,
  rawAdcValue: number | undefined,
): ThermostatTemperatureReading {
  const resolution = clampAdcResolution(sensorSegment?.adcResolution);
  const raw = rawAdcValue ?? sensorSegment?.analogValue ?? 0;

  if (sensorSegment?.analogInterpretation?.model === "lm35") {
    const temp = analogInputRawToDisplayValue(raw, sensorSegment.analogInterpretation, resolution);

    return { temperatureC: Math.round(temp * 10) / 10, isCalibratedLm35: true };
  }

  const fallbackInterpretation = {
    ...getDefaultAnalogInputInterpretation(resolution),
    model: "lm35" as const,
  };

  const temp = analogInputRawToDisplayValue(raw, fallbackInterpretation, resolution);

  return { temperatureC: Math.round(temp * 10) / 10, isCalibratedLm35: false };
}

/**
 * Evaluates live thermostat state and desired output states with symmetric deadband
 * hysteresis (`target ± hysteresis`) to prevent relay chattering.
 */
function evaluateThermostatOutputState(params: {
  role: "heating" | "cooling";
  mode: ThermostatCompositeDevice["thermostat"]["mode"];
  temperatureC: number;
  lowerBound: number;
  upperBound: number;
  currentOn: boolean;
}): boolean {
  const { role, mode, temperatureC, lowerBound, upperBound, currentOn } = params;

  if (mode === "off") return false;

  const isHeatingEnabled = role === "heating" && (mode === "heat" || mode === "auto");
  const isCoolingEnabled = role === "cooling" && (mode === "cool" || mode === "auto");

  if (!isHeatingEnabled && !isCoolingEnabled) return false;

  if (temperatureC < lowerBound || temperatureC > upperBound) {
    return isHeatingEnabled ? temperatureC < lowerBound : temperatureC > upperBound;
  }

  if (temperatureC === lowerBound) return isHeatingEnabled;

  if (temperatureC === upperBound) return isCoolingEnabled;

  return currentOn;
}

export function evaluateThermostatState(params: {
  device: ThermostatCompositeDevice;
  sensorSegment: Segment | undefined;
  segmentsById: ReadonlyMap<string, Segment>;
  pinsState: Readonly<Record<string, boolean>>;
  pinsAnalogValue: Readonly<Record<string, number>>;
}): ThermostatEvaluation {
  const { device, sensorSegment, segmentsById, pinsState, pinsAnalogValue } = params;
  const { targetTempC, hysteresisC, mode, outputs } = device.thermostat;
  const rawAdc = sensorSegment ? pinsAnalogValue[sensorSegment.pin] : undefined;
  const { temperatureC, isCalibratedLm35 } = readThermostatTemperatureC(sensorSegment, rawAdc);

  const lowerBound = targetTempC - hysteresisC;
  const upperBound = targetTempC + hysteresisC;

  const commands: ThermostatOutputCommand[] = [];
  let anyHeatingOn = false;
  let anyCoolingOn = false;

  for (let i = 0; i < outputs.length; i++) {
    const binding = outputs[i];
    if (!binding) continue;
    const targetSeg = segmentsById.get(binding.segmentId);

    if (!targetSeg?.pin) continue;

    const currentOn = Boolean(pinsState[targetSeg.pin]);

    const desiredOn = evaluateThermostatOutputState({
      role: binding.role,
      mode,
      temperatureC,
      lowerBound,
      upperBound,
      currentOn,
    });

    if (desiredOn) {
      if (binding.role === "heating") anyHeatingOn = true;
      else anyCoolingOn = true;
    }

    commands.push({
      segmentId: targetSeg.id,
      pin: targetSeg.pin,
      role: binding.role,
      desiredOn,
      isAnalogOutput: isAnalogOutputSegment(targetSeg),
      ...(targetSeg.pwmResolution !== undefined ? { pwmResolution: targetSeg.pwmResolution } : {}),
    });
  }

  let status: ThermostatLiveStatus = "idle";
  let statusLabel = "دمای مطلوب";

  if (mode === "off") {
    status = "off";
    statusLabel = "خاموش";
  } else if (anyHeatingOn) {
    status = "heating";
    statusLabel = "در حال گرمایش";
  } else if (anyCoolingOn) {
    status = "cooling";
    statusLabel = "در حال سرمایش";
  }

  return {
    currentTempC: temperatureC,
    targetTempC,
    hysteresisC,
    isCalibratedLm35,
    status,
    statusLabel,
    commands,
  };
}

/**
 * Compiles a thermostat configuration into native ESP32 `AnalogRangeRule[]` so the
 * microcontroller enforces the temperature setpoint autonomously even when offline.
 */
export function buildThermostatHardwareRule(params: {
  device: ThermostatCompositeDevice;
  sensorSegment: Segment;
  segmentsById: ReadonlyMap<string, Segment>;
}): SegmentRule {
  const { device, sensorSegment, segmentsById } = params;
  const { targetTempC, hysteresisC, mode, outputs } = device.thermostat;
  const resolution = clampAdcResolution(sensorSegment.adcResolution);
  const maxAdc = getAdcMaxValue(resolution);

  const interpretation =
    sensorSegment.analogInterpretation?.model === "lm35"
      ? sensorSegment.analogInterpretation
      : {
          ...getDefaultAnalogInputInterpretation(resolution),
          model: "lm35" as const,
        };

  const targetRaw = analogInputDisplayToRawValue(targetTempC, interpretation, resolution);

  const hysteresisRaw = Math.max(
    1,
    Math.min(
      Math.floor(maxAdc / 4),
      analogInputDisplayDeltaToRawValue(hysteresisC, interpretation, resolution),
    ),
  );

  const heatingEnter: AnalogRangeAction[] = [];
  const heatingExit: AnalogRangeAction[] = [];
  const coolingEnter: AnalogRangeAction[] = [];
  const coolingExit: AnalogRangeAction[] = [];

  for (let i = 0; i < outputs.length; i++) {
    const binding = outputs[i];
    if (!binding) continue;
    const targetSeg = segmentsById.get(binding.segmentId);

    if (!targetSeg?.pin) continue;

    const isAnalog = isAnalogOutputSegment(targetSeg);
    const maxDuty = isAnalog ? getAnalogMaxDuty(targetSeg.pwmResolution) : null;

    const onAction: AnalogRangeAction = {
      targetPin: targetSeg.pin,
      actionState: true,
      targetValue: isAnalog ? maxDuty : null,
      analogMode: "set",
      actionType: 0,
      delay: 0,
    };

    const offAction: AnalogRangeAction = {
      targetPin: targetSeg.pin,
      actionState: false,
      targetValue: isAnalog ? 0 : null,
      analogMode: "set",
      actionType: 0,
      delay: 0,
    };

    if (binding.role === "heating" && (mode === "heat" || mode === "auto")) {
      heatingEnter.push(onAction);
      heatingExit.push(offAction);
    } else if (binding.role === "cooling" && (mode === "cool" || mode === "auto")) {
      coolingEnter.push(onAction);
      coolingExit.push(offAction);
    }
  }

  const analogRanges: AnalogRangeRule[] = [];

  if (mode !== "off" && heatingEnter.length > 0) {
    analogRanges.push({
      minValue: 0,
      maxValue: Math.max(1, targetRaw),
      hysteresis: hysteresisRaw,
      gaugeTone: "warning",
      enabled: true,
      onEnterActions: heatingEnter,
      onExitActions: heatingExit,
    });
  }

  if (mode !== "off" && coolingEnter.length > 0) {
    analogRanges.push({
      minValue: Math.min(maxAdc - 1, targetRaw),
      maxValue: maxAdc,
      hysteresis: hysteresisRaw,
      gaugeTone: "accent",
      enabled: true,
      onEnterActions: coolingEnter,
      onExitActions: coolingExit,
    });
  }

  return {
    active: analogRanges.length > 0,
    highActions: sensorSegment.rule?.highActions ?? [],
    lowActions: sensorSegment.rule?.lowActions ?? [],
    analogRanges,
  };
}
