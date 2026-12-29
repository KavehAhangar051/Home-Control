/**
 * @file features/iot/hooks/achaemenidState/core/segmentOperations/segmentPlanAdd.ts
 * @description Builds the plan for adding a segment to the dashboard.
 */

import type {
  AuxNodeConfig,
  HwModuleConfig,
  Segment,
} from "@/features/iot/hooks/store/types";
import {
  resolveSegmentGroup,
} from "@/features/iot/services/cloudflare/mappers";
import {
  ANALOG_INPUT_TYPE,
  isAnalogInputType,
  normalizeAnalogInputConfig,
  normalizeAnalogInputInterpretation,
} from "@/features/iot/utils/analogInput";
import {
  ANALOG_OUTPUT_TYPE,
  clampAnalogValue,
  clampPwmFrequency,
  clampPwmResolution,
  getAnalogMaxDuty,
  isAnalogOutputType,
} from "@/features/iot/utils/analogOutput";
import {
  allocateNextVirtualPin,
  getAuxNodeActiveSegmentCount,
  isValidRemotePin,
  isVirtualPin,
  MAX_AUX_NODES,
  MAX_TOTAL_SEGMENTS,
} from "@/features/iot/utils/auxNodeUtils";
import {
  normalizeDigitalInputConfig,
} from "@/features/iot/utils/digitalInput";
import {
  isOutputSegmentType,
  normalizeOutputDeviceCategory,
} from "@/features/iot/utils/outputDevice";
import { validateEsp32Pin } from "@/features/iot/utils/pinValidation";
import type {
  AddSegmentDecision,
  AddSegmentInput,
} from "./segmentOperationTypes";
import {
  createHardwareSegmentId,
  createSegmentId,
} from "./segmentPlanHelpers";

export function planAddSegment(params: {
  input: AddSegmentInput;
  segments: readonly Segment[];
  targetPlaceholderId: string | null;
  auxNodes?: readonly AuxNodeConfig[];
  hwModules?: readonly HwModuleConfig[];
  createId?: () => string;
}): AddSegmentDecision {
  const { input, segments, targetPlaceholderId, auxNodes, hwModules, createId } = params;

  let targetPlaceholderIndex = -1;

  if (targetPlaceholderId) {
    for (let i = 0; i < segments.length; i++) {
      if (segments[i]?.id === targetPlaceholderId) {
        targetPlaceholderIndex = i;
        break;
      }
    }
  }

  const targetPlaceholder =
    targetPlaceholderIndex !== -1 ? segments[targetPlaceholderIndex] : undefined;

  const isVirtual = Boolean(input.isVirtual || targetPlaceholder?.isVirtual);
  const resolvedNodeId = input.nodeId ?? targetPlaceholder?.nodeId;

  if (input.type !== "placeholder") {
    let activeCount = 0;

    for (let i = 0; i < segments.length; i++) {
      if (segments[i]?.type !== "placeholder") activeCount++;
    }

    if (activeCount >= MAX_TOTAL_SEGMENTS) {
      return {
        ok: false,
        errorMessage: `حداکثر ${MAX_TOTAL_SEGMENTS} قطعه فعال (محلی + مجازی) در برد مرکزی پشتیبانی می‌شود.`,
      };
    }
  }

  let finalPin = input.pin.trim();
  let resolvedRemotePin: number | undefined;
  let ownerNode: AuxNodeConfig | undefined;

  if (isVirtual && input.type !== "placeholder") {
    if (
      resolvedNodeId === undefined ||
      !Number.isInteger(resolvedNodeId) ||
      resolvedNodeId < 1 ||
      resolvedNodeId > MAX_AUX_NODES
    ) {
      return { ok: false, errorMessage: "برد کمکی معتبر انتخاب نشده است." };
    }

    if (auxNodes) {
      for (let i = 0; i < auxNodes.length; i++) {
        const candidate = auxNodes[i];
        if (candidate && candidate.nodeId === resolvedNodeId) {
          ownerNode = candidate;
          break;
        }
      }

      if (!ownerNode) {
        return { ok: false, errorMessage: "برد کمکی انتخاب‌شده در لیست بردها پیدا نشد." };
      }

      const nodeActiveCount = getAuxNodeActiveSegmentCount(segments, ownerNode.nodeId);

      if (nodeActiveCount >= ownerNode.pinCapacity) {
        return {
          ok: false,
          errorMessage: `ظرفیت پایه‌های برد «${ownerNode.name}» (${ownerNode.pinCapacity} پایه) تکمیل شده است.`,
        };
      }
    }

    const parsedRemotePin =
      input.remotePin !== undefined
        ? Number(input.remotePin)
        : finalPin !== ""
          ? Number(finalPin)
          : Number.NaN;

    if (!isValidRemotePin(parsedRemotePin)) {
      return {
        ok: false,
        errorMessage: "شماره پایه روی برد کمکی (Remote GPIO) باید عددی صحیح بین 0 تا 39 باشد.",
      };
    }

    resolvedRemotePin = parsedRemotePin;

    const explicitVirtualPin = finalPin !== "" ? Number(finalPin) : Number.NaN;
    const checkExplicitVirtualPin = isVirtualPin(explicitVirtualPin);
    let explicitVirtualPinTaken = false;

    for (let i = 0; i < segments.length; i++) {
      const s = segments[i];

      if (!s || s.type === "placeholder") continue;

      if (s.isVirtual && s.nodeId === resolvedNodeId && s.remotePin === resolvedRemotePin) {
        return {
          ok: false,
          errorMessage: `پایه GPIO ${resolvedRemotePin} روی این برد کمکی قبلاً تخصیص داده شده است.`,
        };
      }

      if (
        checkExplicitVirtualPin &&
        !explicitVirtualPinTaken &&
        Number(s.pin) === explicitVirtualPin
      ) {
        explicitVirtualPinTaken = true;
      }
    }

    const allocatedVirtualPin =
      checkExplicitVirtualPin && !explicitVirtualPinTaken
        ? explicitVirtualPin
        : allocateNextVirtualPin(segments);

    if (allocatedVirtualPin === null) {
      return {
        ok: false,
        errorMessage: "ظرفیت پایه‌های مجازی (vPin 40 تا 127) تکمیل شده است.",
      };
    }

    finalPin = String(allocatedVirtualPin);
  } else if (finalPin && input.type !== "placeholder") {
    const validation = validateEsp32Pin(finalPin, input.type);

    if (!validation.isValid) {
      return { ok: false, errorMessage: validation.message };
    }

    const numericPin = Number(finalPin);

    if (hwModules && Number.isInteger(numericPin)) {
      const ownerMod = hwModules.find(
        (m) =>
          m.pins.data === numericPin || m.pins.clock === numericPin || m.pins.latch === numericPin,
      );

      if (ownerMod) {
        return {
          ok: false,
          errorMessage: `پایه GPIO ${numericPin} توسط ماژول آماده «${ownerMod.title}» اشغال شده است.`,
        };
      }
    }
  }

  const finalGroup = ownerNode?.groupName || resolveSegmentGroup(input.group);
  const isAnalogOutput = isAnalogOutputType(input.type);
  const isAnalogInput = isAnalogInputType(input.type);

  const analogResolution = isAnalogOutput
    ? clampPwmResolution(input.analogConfig?.pwmResolution)
    : undefined;

  const analogFrequency = isAnalogOutput
    ? clampPwmFrequency(input.analogConfig?.pwmFrequency)
    : undefined;

  const analogInitialValue = isAnalogOutput
    ? clampAnalogValue(input.analogConfig?.initialValue ?? 0, analogResolution)
    : undefined;

  const adcConfig = isAnalogInput ? normalizeAnalogInputConfig(input.analogInputConfig) : undefined;

  const resolvedId = createId
    ? createId()
    : input.type === "placeholder"
      ? createSegmentId()
      : createHardwareSegmentId(finalPin);

  const displayPinForTitle =
    isVirtual && resolvedRemotePin !== undefined
      ? `Remote GPIO ${resolvedRemotePin}`
      : `GPIO ${finalPin}`;

  const newSegment: Segment = {
    id: resolvedId,
    type: isAnalogOutput ? ANALOG_OUTPUT_TYPE : isAnalogInput ? ANALOG_INPUT_TYPE : input.type,
    pin: finalPin,
    title:
      input.title ||
      (isAnalogOutput
        ? `خروجی آنالوگ (${displayPinForTitle})`
        : isAnalogInput
          ? `ورودی آنالوگ (${displayPinForTitle})`
          : input.type === "input"
            ? `ورودی دیجیتال (${displayPinForTitle})`
            : `کنترل پایه دیجیتال (${displayPinForTitle})`),
    group: finalGroup,
    mode: isAnalogOutput || isAnalogInput ? "switch" : input.mode || "switch",
    auto_off: isAnalogInput ? 0 : input.auto_off || 0,
    ...(input.icon !== undefined ? { icon: input.icon } : {}),
  };

  const activeLabel = input.stateLabels?.active?.trim().slice(0, 24);
  const inactiveLabel = input.stateLabels?.inactive?.trim().slice(0, 24);

  if (activeLabel || inactiveLabel) {
    newSegment.stateLabels = {
      ...(activeLabel ? { active: activeLabel } : {}),
      ...(inactiveLabel ? { inactive: inactiveLabel } : {}),
    };
  }

  if (isVirtual && resolvedNodeId !== undefined) {
    newSegment.isVirtual = true;
    newSegment.nodeId = resolvedNodeId;

    if (resolvedRemotePin !== undefined) {
      newSegment.remotePin = resolvedRemotePin;
    }
  }

  if (isAnalogOutput && analogResolution !== undefined && analogFrequency !== undefined) {
    newSegment.pwmResolution = analogResolution;
    newSegment.pwmFrequency = analogFrequency;
    newSegment.analogValue = analogInitialValue ?? 0;
    newSegment.lastNonZeroValue =
      analogInitialValue && analogInitialValue > 0
        ? analogInitialValue
        : getAnalogMaxDuty(analogResolution);
    newSegment.state = Boolean(analogInitialValue && analogInitialValue > 0);
  }

  if (input.type === "input") {
    const digitalConfig = normalizeDigitalInputConfig(
      input.digitalInputConfig?.source,
      input.digitalInputConfig?.sensorModel,
    );

    newSegment.digitalInputSource = digitalConfig.source;

    if (digitalConfig.sensorModel) newSegment.digitalSensorModel = digitalConfig.sensorModel;
  }

  if (isAnalogInput && adcConfig) {
    newSegment.analogInputSource = input.analogInputConfig?.source ?? "sensor";
    newSegment.adcResolution = adcConfig.adcResolution;
    newSegment.adcSampleIntervalMs = adcConfig.adcSampleIntervalMs;
    newSegment.adcDeltaThreshold = adcConfig.adcDeltaThreshold;
    newSegment.adcHighThreshold = adcConfig.adcHighThreshold;
    newSegment.adcLowThreshold = adcConfig.adcLowThreshold;
    newSegment.analogInterpretation = normalizeAnalogInputInterpretation(
      input.analogInputConfig?.interpretation,
      input.analogInputConfig?.source ?? "sensor",
      adcConfig.adcResolution,
    );
    newSegment.analogValue = 0;
    newSegment.state = false;
  }

  if (input.invertOutput === true && isOutputSegmentType(input.type)) {
    newSegment.invertOutput = true;
  }

  const resolvedCategory = isOutputSegmentType(input.type)
    ? normalizeOutputDeviceCategory(input.outputCategory)
    : undefined;

  if (resolvedCategory !== undefined) {
    newSegment.outputCategory = resolvedCategory;
  }

  const nextSegments = segments.slice();
  let replacedPlaceholder = false;

  if (targetPlaceholderIndex !== -1 && nextSegments[targetPlaceholderIndex]) {
    newSegment.group =
      ownerNode?.groupName || resolveSegmentGroup(nextSegments[targetPlaceholderIndex]!.group);
    nextSegments[targetPlaceholderIndex] = newSegment;
    replacedPlaceholder = true;
  } else {
    nextSegments.push(newSegment);
  }

  return {
    ok: true,
    newSegment,
    finalGroup: newSegment.group,
    nextSegments,
    replacedPlaceholder,
  };
}
