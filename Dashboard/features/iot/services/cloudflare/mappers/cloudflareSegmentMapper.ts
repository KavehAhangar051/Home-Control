/**
 * @file features/iot/services/cloudflare/mappers/cloudflareSegmentMapper.ts
 * @description Normalizes persisted segment records.
 */

import type {
  Segment,
} from "@/features/iot/hooks/store/types";
import {
  ANALOG_INPUT_TYPE,
  clampAdcResolution,
  clampAdcValue,
  isAnalogInputType,
  normalizeAnalogInputConfig,
  normalizeAnalogInputInterpretation,
} from "@/features/iot/utils/analogInput";
import {
  ANALOG_OUTPUT_TYPE,
  clampAnalogValue,
  clampPwmFrequency,
  clampPwmResolution,
  isAnalogOutputType,
} from "@/features/iot/utils/analogOutput";
import {
  isValidRemotePin,
  isVirtualPin,
  MAX_AUX_NODES,
} from "@/features/iot/utils/auxNodeUtils";
import {
  normalizeDigitalInputConfig,
} from "@/features/iot/utils/digitalInput";
import {
  isOutputSegmentType,
  normalizeOutputDeviceCategory,
} from "@/features/iot/utils/outputDevice";
import {
  isJsonString,
} from "@/lib/json";
import {
  normalizeSegmentRule,
} from "../segmentRules";
import {
  resolveSegmentGroup,
} from "./cloudflareMapperHelpers";

export function normalizeSegmentRecord(segment: Segment): Segment {
  const segType = segment.type;
  const isAnalogInput = isAnalogInputType(segType);
  const normalizedAdcRes = isAnalogInput ? clampAdcResolution(segment.adcResolution) : undefined;

  const normalizedRule = segment.rule
    ? normalizeSegmentRule(segment.rule, normalizedAdcRes)
    : undefined;

  const normalized: Segment = {
    ...segment,
    group: resolveSegmentGroup(segment.group),
  };

  if (Array.isArray(segment.extraGroups)) {
    const cleanExtra: string[] = [];

    for (let i = 0; i < segment.extraGroups.length; i++) {
      const rawExtra = segment.extraGroups[i];
      const candidate = isJsonString(rawExtra) ? rawExtra.trim() : "";

      if (candidate && candidate !== normalized.group && !cleanExtra.includes(candidate)) {
        cleanExtra.push(candidate);
      }
    }

    if (cleanExtra.length > 0) {
      normalized.extraGroups = cleanExtra;
    } else {
      delete normalized.extraGroups;
    }
  } else if ("extraGroups" in normalized) {
    delete normalized.extraGroups;
  }

  if (segment.stateLabels !== undefined) {
    const activeLabel = segment.stateLabels.active?.trim().slice(0, 24);
    const inactiveLabel = segment.stateLabels.inactive?.trim().slice(0, 24);

    if (activeLabel || inactiveLabel) {
      normalized.stateLabels = {
        ...(activeLabel ? { active: activeLabel } : {}),
        ...(inactiveLabel ? { inactive: inactiveLabel } : {}),
      };
    } else {
      delete normalized.stateLabels;
    }
  }

  if (segType === "input") {
    const digitalSource = segment.digitalInputSource === "sensor" ? "sensor" : "switch";
    const digitalModel = segment.digitalSensorModel === "pir" ? "pir" : "generic";
    const digitalConfig = normalizeDigitalInputConfig(digitalSource, digitalModel);

    normalized.digitalInputSource = digitalConfig.source;

    if (digitalConfig.sensorModel) {
      normalized.digitalSensorModel = digitalConfig.sensorModel;
    } else if ("digitalSensorModel" in normalized) {
      delete normalized.digitalSensorModel;
    }
  } else {
    if ("digitalInputSource" in normalized) delete normalized.digitalInputSource;

    if ("digitalSensorModel" in normalized) delete normalized.digitalSensorModel;
  }

  if (isAnalogOutputType(segType)) {
    const pwmResolution = clampPwmResolution(segment.pwmResolution);
    const pwmFrequency = clampPwmFrequency(segment.pwmFrequency);
    normalized.type = ANALOG_OUTPUT_TYPE;
    normalized.pwmResolution = pwmResolution;
    normalized.pwmFrequency = pwmFrequency;

    if (segment.analogValue !== undefined) {
      normalized.analogValue = clampAnalogValue(segment.analogValue, pwmResolution);
      normalized.state = normalized.analogValue > 0;
    }

    if (segment.lastNonZeroValue !== undefined && segment.lastNonZeroValue > 0) {
      normalized.lastNonZeroValue = Math.max(
        1,
        clampAnalogValue(segment.lastNonZeroValue, pwmResolution),
      );
    }
  } else if (isAnalogInput) {
    const adcConfig = normalizeAnalogInputConfig({
      ...(segment.adcResolution !== undefined ? { adcResolution: segment.adcResolution } : {}),
      ...(segment.adcSampleIntervalMs !== undefined
        ? { adcSampleIntervalMs: segment.adcSampleIntervalMs }
        : {}),
      ...(segment.adcDeltaThreshold !== undefined
        ? { adcDeltaThreshold: segment.adcDeltaThreshold }
        : {}),
      ...(segment.adcHighThreshold !== undefined
        ? { adcHighThreshold: segment.adcHighThreshold }
        : {}),
      ...(segment.adcLowThreshold !== undefined
        ? { adcLowThreshold: segment.adcLowThreshold }
        : {}),
    });

    normalized.type = ANALOG_INPUT_TYPE;
    normalized.adcResolution = adcConfig.adcResolution;
    normalized.adcSampleIntervalMs = adcConfig.adcSampleIntervalMs;
    normalized.adcDeltaThreshold = adcConfig.adcDeltaThreshold;
    normalized.adcHighThreshold = adcConfig.adcHighThreshold;
    normalized.adcLowThreshold = adcConfig.adcLowThreshold;
    normalized.analogInputSource = segment.analogInputSource === "resistor" ? "resistor" : "sensor";
    normalized.analogInterpretation = normalizeAnalogInputInterpretation(
      segment.analogInterpretation,
      normalized.analogInputSource,
      adcConfig.adcResolution,
    );

    if (segment.analogValue !== undefined) {
      normalized.analogValue = clampAdcValue(segment.analogValue, adcConfig.adcResolution);
    }
  }

  if (normalizedRule !== undefined) {
    normalized.rule = normalizedRule;
  }

  if (normalized.invertOutput !== true || !isOutputSegmentType(normalized.type)) {
    delete normalized.invertOutput;
  }

  if (segment.outputCategory !== undefined) {
    const normalizedCategory = normalizeOutputDeviceCategory(segment.outputCategory);

    if (isOutputSegmentType(normalized.type) && normalizedCategory !== undefined) {
      normalized.outputCategory = normalizedCategory;
    } else {
      delete normalized.outputCategory;
    }
  }

  const parsedPin = segment.pin !== "" ? Number(segment.pin) : Number.NaN;
  const parsedModId = Number(segment.moduleId);
  const parsedModChannel = Number(segment.moduleChannel);

  const isModuleChannel =
    Number.isInteger(parsedModId) &&
    parsedModId >= 1 &&
    parsedModId <= 8 &&
    Number.isInteger(parsedModChannel) &&
    parsedModChannel >= 0 &&
    parsedModChannel < 32;

  if (isModuleChannel) {
    normalized.moduleId = parsedModId;
    normalized.moduleChannel = parsedModChannel;

    if ("isVirtual" in normalized) delete normalized.isVirtual;

    if ("nodeId" in normalized) delete normalized.nodeId;

    if ("remotePin" in normalized) delete normalized.remotePin;
  } else {
    if ("moduleId" in normalized) delete normalized.moduleId;

    if ("moduleChannel" in normalized) delete normalized.moduleChannel;

    const inferredVirtual = segment.isVirtual === true || isVirtualPin(parsedPin);

    if (inferredVirtual) {
      normalized.isVirtual = true;

      const parsedNodeId = Number(segment.nodeId);

      if (Number.isInteger(parsedNodeId) && parsedNodeId >= 1 && parsedNodeId <= MAX_AUX_NODES) {
        normalized.nodeId = parsedNodeId;
      } else if ("nodeId" in normalized) {
        delete normalized.nodeId;
      }

      const parsedRemotePin = Number(segment.remotePin);

      if (
        segment.remotePin !== undefined &&
        Number.isInteger(parsedRemotePin) &&
        isValidRemotePin(parsedRemotePin)
      ) {
        normalized.remotePin = parsedRemotePin;
      } else if ("remotePin" in normalized) {
        delete normalized.remotePin;
      }
    } else {
      if ("isVirtual" in normalized) delete normalized.isVirtual;

      if ("nodeId" in normalized) delete normalized.nodeId;

      if ("remotePin" in normalized) delete normalized.remotePin;
    }
  }

  return normalized;
}
