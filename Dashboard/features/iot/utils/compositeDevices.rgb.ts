import {
  clampAnalogValue,
  clampPwmResolution,
  getAnalogMaxDuty,
} from "@/features/iot/utils/analogOutput";
import { DEFAULT_RGB_HEX } from "./compositeDevices.constants";
import { normalizeHexColor } from "./compositeDevices.normalize";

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
