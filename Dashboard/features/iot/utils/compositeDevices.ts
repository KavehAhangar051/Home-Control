import type {
  AnalogRangeAction,
  AnalogRangeRule,
  Segment,
  SegmentRule,
} from "@/features/iot/hooks/store/types";
import type {
  CompositeDevice,
  CompositeDeviceKind,
  RgbControllerCompositeDevice,
  SmartDoorCompositeDevice,
  ThermostatCompositeDevice,
  ThermostatMode,
  ThermostatOutputBinding,
} from "@/features/iot/services/config/types";
import {
  analogInputDisplayDeltaToRawValue,
  analogInputDisplayToRawValue,
  analogInputRawToDisplayValue,
  clampAdcResolution,
  getAdcMaxValue,
  getDefaultAnalogInputInterpretation,
  isAnalogInputSegment,
  isDigitalInputSegment,
} from "@/features/iot/utils/analogInput";
import {
  clampAnalogValue,
  clampPwmResolution,
  getAnalogMaxDuty,
  isAnalogOutputSegment,
} from "@/features/iot/utils/analogOutput";
import { isOutputSegmentType } from "@/features/iot/utils/outputDevice";
import {
  isJsonBoolean,
  isJsonNumber,
  isJsonObject,
  isJsonString,
  type JsonValue,
} from "@/lib/json";

const MAX_COMPOSITE_DEVICES = 48;
const MAX_COMPOSITE_TITLE_LENGTH = 48;
const MAX_THERMOSTAT_OUTPUTS = 6;
const MAX_CUSTOM_BUNDLE_MEMBERS = 12;

export const MIN_THERMOSTAT_TARGET_C = 5;
export const MAX_THERMOSTAT_TARGET_C = 45;
export const DEFAULT_THERMOSTAT_TARGET_C = 23;
const MIN_THERMOSTAT_HYSTERESIS_C = 0.5;
const MAX_THERMOSTAT_HYSTERESIS_C = 5;
export const DEFAULT_THERMOSTAT_HYSTERESIS_C = 1;

export const DEFAULT_RGB_HEX = "#FF9B42";

export interface CompositeDeviceKindMeta {
  kind: CompositeDeviceKind;
  label: string;
  shortLabel: string;
  summary: string;
  defaultIcon: string;
  defaultTitle: string;
}

export const COMPOSITE_DEVICE_KINDS: readonly CompositeDeviceKindMeta[] = [
  {
    kind: "thermostat",
    label: "ترموستات هوشمند",
    shortLabel: "ترموستات",
    summary: "سنسور دمای آنالوگ (LM35) همراه با یک یا چند خروجی گرمایش/سرمایش",
    defaultIcon: "Thermometer",
    defaultTitle: "ترموستات",
  },
  {
    kind: "smart_door",
    label: "در هوشمند",
    shortLabel: "در هوشمند",
    summary: "سنسور ورودی باز/بسته بودن در همراه با خروجی فرمان باز و بسته کردن",
    defaultIcon: "DoorOpen",
    defaultTitle: "در هوشمند",
  },
  {
    kind: "rgb_controller",
    label: "کنترلر RGB",
    shortLabel: "کنترلر RGB",
    summary: "ترکیب ۳ خروجی آنالوگ (قرمز، سبز، آبی) برای کنترل یکپارچه رنگ و نور",
    defaultIcon: "Sparkles",
    defaultTitle: "کنترلر RGB",
  },
  {
    kind: "custom_bundle",
    label: "تجهیز ترکیبی سفارشی",
    shortLabel: "تجهیز سفارشی",
    summary: "تجمیع ۲ یا چند قطعه مرتبط در قالب یک کارت کنترلی یکپارچه",
    defaultIcon: "Layers",
    defaultTitle: "تجهیز ترکیبی",
  },
] as const;

export interface RgbPresetColor {
  id: string;
  label: string;
  hex: string;
}

export const RGB_PRESET_COLORS: readonly RgbPresetColor[] = [
  { id: "warm", label: "آفتابی", hex: "#FFB257" },
  { id: "daylight", label: "مهتابی", hex: "#F4F8FF" },
  { id: "red", label: "قرمز", hex: "#FF3B30" },
  { id: "amber", label: "نارنجی", hex: "#FF8A00" },
  { id: "emerald", label: "سبز", hex: "#22C55E" },
  { id: "cyan", label: "فیروزه‌ای", hex: "#06B6D4" },
  { id: "blue", label: "آبی", hex: "#2563EB" },
  { id: "violet", label: "بنفش", hex: "#A855F7" },
] as const;

const HEX_COLOR_RE = /^#?[0-9a-fA-F]{6}$/;

/** Returns metadata for a composite device kind. */
export function getCompositeDeviceKindMeta(kind: CompositeDeviceKind): CompositeDeviceKindMeta {
  for (let i = 0; i < COMPOSITE_DEVICE_KINDS.length; i++) {
    if (COMPOSITE_DEVICE_KINDS[i].kind === kind) {
      return COMPOSITE_DEVICE_KINDS[i];
    }
  }

  return COMPOSITE_DEVICE_KINDS[0];
}

/** Creates a unique composite device identifier. */
export function createCompositeDeviceId(): string {
  const randomPart = Math.random().toString(36).slice(2, 8);

  return `comp_${Date.now().toString(36)}_${randomPart}`;
}

/** Clamps thermostat setpoint to `5..45°C` rounded to the nearest `0.5°C`. */
export function clampThermostatTargetC(value?: number | null): number {
  if (value === undefined || value === null || !Number.isFinite(value)) {
    return DEFAULT_THERMOSTAT_TARGET_C;
  }

  const clamped = Math.min(MAX_THERMOSTAT_TARGET_C, Math.max(MIN_THERMOSTAT_TARGET_C, value));

  return Math.round(clamped * 2) / 2;
}

/** Clamps thermostat hysteresis deadband to `0.5..5°C` rounded to the nearest `0.5°C`. */
function clampThermostatHysteresisC(value?: number | null): number {
  if (value === undefined || value === null || !Number.isFinite(value)) {
    return DEFAULT_THERMOSTAT_HYSTERESIS_C;
  }

  const clamped = Math.min(
    MAX_THERMOSTAT_HYSTERESIS_C,
    Math.max(MIN_THERMOSTAT_HYSTERESIS_C, value),
  );

  return Math.round(clamped * 2) / 2;
}

/** Normalizes a `#RRGGBB` color string into uppercase `#RRGGBB`, or returns `fallback`. */
export function normalizeHexColor(raw?: string | null, fallback = DEFAULT_RGB_HEX): string {
  if (!isJsonString(raw)) return fallback;

  const trimmed = raw.trim();

  if (!HEX_COLOR_RE.test(trimmed)) return fallback;

  const bare = trimmed.startsWith("#") ? trimmed.slice(1) : trimmed;

  return `#${bare.toUpperCase()}`;
}

function resolveCompositeGroupName(raw?: string | null): string {
  const trimmed = isJsonString(raw) ? raw.trim() : "";

  return trimmed.length > 0 ? trimmed : "Test";
}

function normalizeThermostatMode(raw?: string | null): ThermostatMode {
  if (raw === "heat" || raw === "cool" || raw === "off" || raw === "auto") {
    return raw;
  }

  return "auto";
}

function normalizeThermostatOutputs(
  rawOutputs: JsonValue | readonly ThermostatOutputBinding[] | undefined,
): ThermostatOutputBinding[] {
  if (!Array.isArray(rawOutputs)) return [];

  const seen = new Set<string>();
  const out: ThermostatOutputBinding[] = [];

  for (let i = 0; i < rawOutputs.length && out.length < MAX_THERMOSTAT_OUTPUTS; i++) {
    const item = rawOutputs[i];

    if (!isJsonObject(item) || !isJsonString(item.segmentId)) continue;

    const segmentId = item.segmentId.trim();

    if (!segmentId || seen.has(segmentId)) continue;

    seen.add(segmentId);
    out.push({
      segmentId,
      role: item.role === "cooling" ? "cooling" : "heating",
    });
  }

  return out;
}

function normalizeStringIdList(
  raw: JsonValue | readonly string[] | undefined,
  maxCount: number,
): string[] {
  if (!Array.isArray(raw)) return [];

  const seen = new Set<string>();
  const out: string[] = [];

  for (let i = 0; i < raw.length && out.length < maxCount; i++) {
    const item = raw[i];

    if (!isJsonString(item)) continue;

    const id = item.trim();

    if (!id || seen.has(id)) continue;

    seen.add(id);
    out.push(id);
  }

  return out;
}

/**
 * Validates and normalizes an untrusted composite device record from Cloudflare KV,
 * local cache, or backup JSON into a canonical `CompositeDevice`, or returns `null`.
 */
export function normalizeCompositeDevice(
  raw: CompositeDevice | JsonValue | undefined,
): CompositeDevice | null {
  if (!isJsonObject(raw)) return null;

  const id = isJsonString(raw.id) ? raw.id.trim() : "";
  const kind = raw.kind;

  if (
    !id ||
    (kind !== "thermostat" &&
      kind !== "smart_door" &&
      kind !== "rgb_controller" &&
      kind !== "custom_bundle")
  ) {
    return null;
  }

  const meta = getCompositeDeviceKindMeta(kind);
  const rawTitle = isJsonString(raw.title) ? raw.title.trim() : "";
  const title = (rawTitle || meta.defaultTitle).slice(0, MAX_COMPOSITE_TITLE_LENGTH);
  const group = resolveCompositeGroupName(isJsonString(raw.group) ? raw.group : undefined);
  const icon = isJsonString(raw.icon) && raw.icon.trim() ? raw.icon.trim() : undefined;

  const hideMemberSegments = isJsonBoolean(raw.hideMemberSegments) ? raw.hideMemberSegments : true;

  if (kind === "thermostat") {
    if (!isJsonObject(raw.thermostat)) return null;

    const sensorSegmentId = isJsonString(raw.thermostat.sensorSegmentId)
      ? raw.thermostat.sensorSegmentId.trim()
      : "";

    const outputs = normalizeThermostatOutputs(raw.thermostat.outputs);

    if (!sensorSegmentId || outputs.length === 0) return null;

    const device: ThermostatCompositeDevice = {
      id,
      kind: "thermostat",
      title,
      group,
      hideMemberSegments,
      thermostat: {
        sensorSegmentId,
        outputs,
        targetTempC: clampThermostatTargetC(
          isJsonNumber(raw.thermostat.targetTempC) ? raw.thermostat.targetTempC : undefined,
        ),
        hysteresisC: clampThermostatHysteresisC(
          isJsonNumber(raw.thermostat.hysteresisC) ? raw.thermostat.hysteresisC : undefined,
        ),
        mode: normalizeThermostatMode(
          isJsonString(raw.thermostat.mode) ? raw.thermostat.mode : undefined,
        ),
        syncHardwareRules: isJsonBoolean(raw.thermostat.syncHardwareRules)
          ? raw.thermostat.syncHardwareRules
          : true,
      },
    };

    if (icon) device.icon = icon;

    return device;
  }

  if (kind === "smart_door") {
    if (!isJsonObject(raw.smartDoor)) return null;

    const sensorSegmentId = isJsonString(raw.smartDoor.sensorSegmentId)
      ? raw.smartDoor.sensorSegmentId.trim()
      : "";

    const controlSegmentId = isJsonString(raw.smartDoor.controlSegmentId)
      ? raw.smartDoor.controlSegmentId.trim()
      : "";

    if (!sensorSegmentId || !controlSegmentId) return null;

    const lockSegmentId =
      isJsonString(raw.smartDoor.lockSegmentId) && raw.smartDoor.lockSegmentId.trim()
        ? raw.smartDoor.lockSegmentId.trim()
        : undefined;

    const device: SmartDoorCompositeDevice = {
      id,
      kind: "smart_door",
      title,
      group,
      hideMemberSegments,
      smartDoor: {
        sensorSegmentId,
        controlSegmentId,
        activeMeansOpen: isJsonBoolean(raw.smartDoor.activeMeansOpen)
          ? raw.smartDoor.activeMeansOpen
          : true,
        actionMode: raw.smartDoor.actionMode === "toggle" ? "toggle" : "pulse",
      },
    };

    if (lockSegmentId && lockSegmentId !== controlSegmentId) {
      device.smartDoor.lockSegmentId = lockSegmentId;
    }

    if (icon) device.icon = icon;

    return device;
  }

  if (kind === "rgb_controller") {
    if (!isJsonObject(raw.rgbController)) return null;

    const redSegmentId = isJsonString(raw.rgbController.redSegmentId)
      ? raw.rgbController.redSegmentId.trim()
      : "";

    const greenSegmentId = isJsonString(raw.rgbController.greenSegmentId)
      ? raw.rgbController.greenSegmentId.trim()
      : "";

    const blueSegmentId = isJsonString(raw.rgbController.blueSegmentId)
      ? raw.rgbController.blueSegmentId.trim()
      : "";

    if (!redSegmentId || !greenSegmentId || !blueSegmentId) return null;

    if (
      redSegmentId === greenSegmentId ||
      redSegmentId === blueSegmentId ||
      greenSegmentId === blueSegmentId
    ) {
      return null;
    }

    const whiteSegmentId =
      isJsonString(raw.rgbController.whiteSegmentId) && raw.rgbController.whiteSegmentId.trim()
        ? raw.rgbController.whiteSegmentId.trim()
        : undefined;

    const device: RgbControllerCompositeDevice = {
      id,
      kind: "rgb_controller",
      title,
      group,
      hideMemberSegments,
      rgbController: {
        redSegmentId,
        greenSegmentId,
        blueSegmentId,
        lastNonZeroHex: normalizeHexColor(
          isJsonString(raw.rgbController.lastNonZeroHex)
            ? raw.rgbController.lastNonZeroHex
            : undefined,
          DEFAULT_RGB_HEX,
        ),
      },
    };

    if (
      whiteSegmentId &&
      whiteSegmentId !== redSegmentId &&
      whiteSegmentId !== greenSegmentId &&
      whiteSegmentId !== blueSegmentId
    ) {
      device.rgbController.whiteSegmentId = whiteSegmentId;
    }

    if (icon) device.icon = icon;

    return device;
  }

  if (!isJsonObject(raw.customBundle)) return null;

  const memberSegmentIds = normalizeStringIdList(
    raw.customBundle.memberSegmentIds,
    MAX_CUSTOM_BUNDLE_MEMBERS,
  );

  if (memberSegmentIds.length < 2) return null;

  const device: CompositeDevice = {
    id,
    kind: "custom_bundle",
    title,
    group,
    hideMemberSegments,
    customBundle: {
      memberSegmentIds,
    },
  };

  if (icon) device.icon = icon;

  return device;
}

/** Normalizes and deduplicates an array of composite devices. */
export function normalizeCompositeDeviceList(
  rawList?: ReadonlyArray<CompositeDevice | JsonValue> | null,
): CompositeDevice[] {
  if (!Array.isArray(rawList) || rawList.length === 0) return [];

  const seenIds = new Set<string>();
  const normalized: CompositeDevice[] = [];

  for (let i = 0; i < rawList.length && normalized.length < MAX_COMPOSITE_DEVICES; i++) {
    const clean = normalizeCompositeDevice(rawList[i]);

    if (!clean || seenIds.has(clean.id)) continue;

    seenIds.add(clean.id);
    normalized.push(clean);
  }

  return normalized;
}

/** Returns all unique base segment IDs referenced by a composite device. */
export function getCompositeDeviceMemberIds(device: CompositeDevice): string[] {
  if (device.kind === "thermostat") {
    const ids: string[] = [device.thermostat.sensorSegmentId];

    for (let i = 0; i < device.thermostat.outputs.length; i++) {
      const id = device.thermostat.outputs[i].segmentId;

      if (!ids.includes(id)) ids.push(id);
    }

    return ids;
  }

  if (device.kind === "smart_door") {
    const ids: string[] = [device.smartDoor.sensorSegmentId, device.smartDoor.controlSegmentId];

    if (device.smartDoor.lockSegmentId && !ids.includes(device.smartDoor.lockSegmentId)) {
      ids.push(device.smartDoor.lockSegmentId);
    }

    return ids;
  }

  if (device.kind === "rgb_controller") {
    const ids: string[] = [
      device.rgbController.redSegmentId,
      device.rgbController.greenSegmentId,
      device.rgbController.blueSegmentId,
    ];

    if (device.rgbController.whiteSegmentId && !ids.includes(device.rgbController.whiteSegmentId)) {
      ids.push(device.rgbController.whiteSegmentId);
    }

    return ids;
  }

  return [...device.customBundle.memberSegmentIds];
}

/**
 * Collects the set of base segment IDs that should be hidden on the Home dashboard
 * because they are encapsulated inside at least one composite device with
 * `hideMemberSegments !== false`.
 */
export function collectHiddenCompositeSegmentIds(
  devices: readonly CompositeDevice[],
): ReadonlySet<string> {
  const hidden = new Set<string>();

  for (let i = 0; i < devices.length; i++) {
    const device = devices[i];

    if (!device.hideMemberSegments) continue;

    const memberIds = getCompositeDeviceMemberIds(device);

    for (let j = 0; j < memberIds.length; j++) {
      hidden.add(memberIds[j]);
    }
  }

  return hidden;
}

/** Returns all composite devices assigned to a given group name. */
export function getCompositeDevicesForGroup(
  devices: readonly CompositeDevice[],
  groupName: string,
): CompositeDevice[] {
  const result: CompositeDevice[] = [];

  for (let i = 0; i < devices.length; i++) {
    if (resolveCompositeGroupName(devices[i].group) === groupName) {
      result.push(devices[i]);
    }
  }

  return result;
}

/** Maps each base segment ID to the titles of composite devices referencing it. */
export function buildSegmentCompositeUsageMap(
  devices: readonly CompositeDevice[],
): ReadonlyMap<string, string[]> {
  const usage = new Map<string, string[]>();

  for (let i = 0; i < devices.length; i++) {
    const device = devices[i];
    const memberIds = getCompositeDeviceMemberIds(device);

    for (let j = 0; j < memberIds.length; j++) {
      const segId = memberIds[j];
      const list = usage.get(segId);

      if (list) {
        list.push(device.title);
      } else {
        usage.set(segId, [device.title]);
      }
    }
  }

  return usage;
}

export interface CompositeValidationResult {
  valid: boolean;
  errorMessage?: string;
}

/** Validates a composite device against the currently registered hardware segments. */
export function validateCompositeDeviceDraft(
  device: CompositeDevice,
  segments: readonly Segment[],
): CompositeValidationResult {
  if (!device.title.trim()) {
    return { valid: false, errorMessage: "نام تجهیز ترکیبی را وارد کنید." };
  }

  if (!device.group.trim()) {
    return { valid: false, errorMessage: "گروه نمایش این تجهیز را مشخص کنید." };
  }

  const byId = new Map<string, Segment>();

  for (let i = 0; i < segments.length; i++) {
    byId.set(segments[i].id, segments[i]);
  }

  if (device.kind === "thermostat") {
    const sensor = byId.get(device.thermostat.sensorSegmentId);

    if (!sensor || !isAnalogInputSegment(sensor)) {
      return {
        valid: false,
        errorMessage: "برای ترموستات، یک قطعه ورودی آنالوگ (سنسور دما) انتخاب کنید.",
      };
    }

    if (device.thermostat.outputs.length === 0) {
      return {
        valid: false,
        errorMessage: "حداقل یک خروجی گرمایش یا سرمایش برای ترموستات انتخاب کنید.",
      };
    }

    for (let i = 0; i < device.thermostat.outputs.length; i++) {
      const target = byId.get(device.thermostat.outputs[i].segmentId);

      if (!target || !isOutputSegmentType(target.type)) {
        return {
          valid: false,
          errorMessage: "یکی از خروجی‌های انتخاب‌شده برای ترموستات معتبر نیست.",
        };
      }
    }

    return { valid: true };
  }

  if (device.kind === "smart_door") {
    const sensor = byId.get(device.smartDoor.sensorSegmentId);
    const control = byId.get(device.smartDoor.controlSegmentId);

    if (!sensor || !isDigitalInputSegment(sensor)) {
      return {
        valid: false,
        errorMessage: "برای در هوشمند، یک ورودی دیجیتال (سنسور باز/بسته بودن در) انتخاب کنید.",
      };
    }

    if (!control || control.type !== "gpio_toggle") {
      return {
        valid: false,
        errorMessage: "برای در هوشمند، یک خروجی دیجیتال (فرمان باز/بسته کردن) انتخاب کنید.",
      };
    }

    if (device.smartDoor.lockSegmentId) {
      const lockSeg = byId.get(device.smartDoor.lockSegmentId);

      if (!lockSeg || lockSeg.type !== "gpio_toggle" || lockSeg.id === control.id) {
        return {
          valid: false,
          errorMessage: "خروجی قفل در باید یک خروجی دیجیتال مجزا از فرمان اصلی در باشد.",
        };
      }
    }

    return { valid: true };
  }

  if (device.kind === "rgb_controller") {
    const { redSegmentId, greenSegmentId, blueSegmentId, whiteSegmentId } = device.rgbController;

    if (
      redSegmentId === greenSegmentId ||
      redSegmentId === blueSegmentId ||
      greenSegmentId === blueSegmentId
    ) {
      return {
        valid: false,
        errorMessage: "کانال‌های قرمز، سبز و آبی باید سه خروجی آنالوگ متفاوت باشند.",
      };
    }

    const r = byId.get(redSegmentId);
    const g = byId.get(greenSegmentId);
    const b = byId.get(blueSegmentId);

    if (
      !r ||
      !isAnalogOutputSegment(r) ||
      !g ||
      !isAnalogOutputSegment(g) ||
      !b ||
      !isAnalogOutputSegment(b)
    ) {
      return {
        valid: false,
        errorMessage: "هر سه کانال RGB باید از نوع خروجی آنالوگ (PWM) باشند.",
      };
    }

    if (whiteSegmentId) {
      const w = byId.get(whiteSegmentId);

      if (
        !w ||
        !isAnalogOutputSegment(w) ||
        whiteSegmentId === redSegmentId ||
        whiteSegmentId === greenSegmentId ||
        whiteSegmentId === blueSegmentId
      ) {
        return {
          valid: false,
          errorMessage: "کانال سفید (W) باید یک خروجی آنالوگ مجزا باشد.",
        };
      }
    }

    return { valid: true };
  }

  if (device.customBundle.memberSegmentIds.length < 2) {
    return {
      valid: false,
      errorMessage: "برای تجهیز ترکیبی سفارشی حداقل ۲ قطعه انتخاب کنید.",
    };
  }

  for (let i = 0; i < device.customBundle.memberSegmentIds.length; i++) {
    const member = byId.get(device.customBundle.memberSegmentIds[i]);

    if (!member || member.type === "placeholder") {
      return {
        valid: false,
        errorMessage: "همه قطعات انتخاب‌شده باید فعال و معتبر باشند.",
      };
    }
  }

  return { valid: true };
}

/* -------------------------------------------------------------------------- */
/* Thermostat Thermal Evaluation & Hardware AnalogRangeRule Compilation        */
/* -------------------------------------------------------------------------- */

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
    const targetSeg = segmentsById.get(binding.segmentId);

    if (!targetSeg || !targetSeg.pin) continue;

    const currentOn = Boolean(pinsState[targetSeg.pin]);
    let desiredOn = false;

    if (mode === "off") {
      desiredOn = false;
    } else if (binding.role === "heating") {
      if (mode === "heat" || mode === "auto") {
        if (temperatureC <= lowerBound) {
          desiredOn = true;
        } else if (temperatureC >= upperBound) {
          desiredOn = false;
        } else {
          desiredOn = currentOn;
        }
      }
    } else if (mode === "cool" || mode === "auto") {
      if (temperatureC >= upperBound) {
        desiredOn = true;
      } else if (temperatureC <= lowerBound) {
        desiredOn = false;
      } else {
        desiredOn = currentOn;
      }
    }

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
      pwmResolution: targetSeg.pwmResolution,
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
    const targetSeg = segmentsById.get(binding.segmentId);

    if (!targetSeg || !targetSeg.pin) continue;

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

/* -------------------------------------------------------------------------- */
/* Smart Door State Evaluation                                                */
/* -------------------------------------------------------------------------- */

export interface SmartDoorEvaluation {
  isOpen: boolean;
  isControlActive: boolean;
  hasLock: boolean;
  isLocked: boolean;
  statusLabel: string;
  primaryActionLabel: string;
}

/** Evaluates live open/closed and lock status for a Smart Door composite device. */
export function evaluateSmartDoorState(params: {
  device: SmartDoorCompositeDevice;
  sensorSegment: Segment | undefined;
  controlSegment: Segment | undefined;
  lockSegment: Segment | undefined;
  pinsState: Readonly<Record<string, boolean>>;
}): SmartDoorEvaluation {
  const { device, sensorSegment, controlSegment, lockSegment, pinsState } = params;
  const rawSensorHigh = sensorSegment ? Boolean(pinsState[sensorSegment.pin]) : false;
  const isOpen = device.smartDoor.activeMeansOpen ? rawSensorHigh : !rawSensorHigh;
  const isControlActive = controlSegment ? Boolean(pinsState[controlSegment.pin]) : false;
  const hasLock = Boolean(lockSegment && lockSegment.pin);
  const isLocked = lockSegment && lockSegment.pin ? Boolean(pinsState[lockSegment.pin]) : false;

  const primaryActionLabel =
    device.smartDoor.actionMode === "pulse"
      ? isOpen
        ? "فرمان بستن در"
        : "فرمان باز کردن در"
      : isOpen
        ? "بستن در"
        : "باز کردن در";

  return {
    isOpen,
    isControlActive,
    hasLock,
    isLocked,
    statusLabel: isOpen ? "باز است" : "بسته است",
    primaryActionLabel,
  };
}

/* -------------------------------------------------------------------------- */
/* RGB Controller PWM <-> Hex / Brightness Conversions                        */
/* -------------------------------------------------------------------------- */

export interface RgbChannelValues {
  r: number;
  g: number;
  b: number;
}

function channelToHexByte(value: number): string {
  const clamped = Math.min(255, Math.max(0, Math.round(value)));

  return clamped.toString(16).padStart(2, "0").toUpperCase();
}

/** Parses `#RRGGBB` into `0..255` RGB channels. */
function hexToRgb8(hex: string): RgbChannelValues {
  const normalized = normalizeHexColor(hex, DEFAULT_RGB_HEX);
  const r = Number.parseInt(normalized.slice(1, 3), 16);
  const g = Number.parseInt(normalized.slice(3, 5), 16);
  const b = Number.parseInt(normalized.slice(5, 7), 16);

  return {
    r: Number.isFinite(r) ? r : 255,
    g: Number.isFinite(g) ? g : 155,
    b: Number.isFinite(b) ? b : 66,
  };
}

/** Formats `0..255` RGB channels as `#RRGGBB`. */
function rgb8ToHex(rgb: RgbChannelValues): string {
  return `#${channelToHexByte(rgb.r)}${channelToHexByte(rgb.g)}${channelToHexByte(rgb.b)}`;
}

export interface RgbLiveColor {
  hex: string;
  rgb: RgbChannelValues;
  brightnessPercent: number;
  isOn: boolean;
}

export interface RgbDutyTargets {
  redDuty: number;
  greenDuty: number;
  blueDuty: number;
}

/** Converts resolution-aware raw PWM duties for R/G/B into `#RRGGBB` and 0..255 values. */
export function rgbDutiesToColor(params: {
  redDuty: number;
  greenDuty: number;
  blueDuty: number;
  redResolution?: number | null;
  greenResolution?: number | null;
  blueResolution?: number | null;
}): RgbLiveColor {
  const rMax = getAnalogMaxDuty(clampPwmResolution(params.redResolution));
  const gMax = getAnalogMaxDuty(clampPwmResolution(params.greenResolution));
  const bMax = getAnalogMaxDuty(clampPwmResolution(params.blueResolution));

  const rDuty = clampAnalogValue(params.redDuty, params.redResolution);
  const gDuty = clampAnalogValue(params.greenDuty, params.greenResolution);
  const bDuty = clampAnalogValue(params.blueDuty, params.blueResolution);

  const r = Math.round((rDuty / rMax) * 255);
  const g = Math.round((gDuty / gMax) * 255);
  const b = Math.round((bDuty / bMax) * 255);

  const peak = Math.max(r, g, b);
  const brightnessPercent = Math.round((peak / 255) * 100);
  const isOn = rDuty > 0 || gDuty > 0 || bDuty > 0;

  return {
    hex: rgb8ToHex({ r, g, b }),
    rgb: { r, g, b },
    brightnessPercent,
    isOn,
  };
}

/** Converts a `#RRGGBB` hex color and optional brightness percentage (`0..100`) to resolution-aware PWM duties. */
export function hexToRgbDuties(params: {
  hex: string;
  brightnessPercent?: number;
  redResolution?: number | null;
  greenResolution?: number | null;
  blueResolution?: number | null;
}): RgbDutyTargets {
  const { r, g, b } = hexToRgb8(params.hex);
  const peak = Math.max(r, g, b);

  let scale = 1;

  if (params.brightnessPercent !== undefined && Number.isFinite(params.brightnessPercent)) {
    const targetPct = Math.min(100, Math.max(0, params.brightnessPercent));

    if (targetPct <= 0 || peak <= 0) {
      scale = 0;
    } else {
      scale = ((targetPct / 100) * 255) / peak;
    }
  }

  const scaledR = Math.min(255, Math.max(0, r * scale));
  const scaledG = Math.min(255, Math.max(0, g * scale));
  const scaledB = Math.min(255, Math.max(0, b * scale));

  const rMax = getAnalogMaxDuty(clampPwmResolution(params.redResolution));
  const gMax = getAnalogMaxDuty(clampPwmResolution(params.greenResolution));
  const bMax = getAnalogMaxDuty(clampPwmResolution(params.blueResolution));

  return {
    redDuty: Math.round((scaledR / 255) * rMax),
    greenDuty: Math.round((scaledG / 255) * gMax),
    blueDuty: Math.round((scaledB / 255) * bMax),
  };
}
