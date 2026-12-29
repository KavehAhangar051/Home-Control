/**
 * @file features/iot/components/styles/themeStyles/themeSurface.ts
 * @description Tinted surface palette, light accent clamping and accent hover
 * color helpers. Not re-exported from the barrel.
 */

import { byteToHex, type ThemeSurfacePalette } from "@/lib/gpuLut";
import {
  getMaximumSrgbChroma,
  HEX_6_OR_8_REGEX,
  linearChannelToHex,
  linearRgbToOklch,
  oklchToLinearRgb,
  parseTwoHexDigits,
} from "./themeColorUtils";

export function createTintedSurfacePalette(background: string, isDark: boolean): ThemeSurfacePalette {
  const mix = (backgroundWeight: number, opposite: string, oppositeWeight: number) =>
    "color-mix(in srgb, " +
    background +
    " " +
    backgroundWeight +
    "%, " +
    opposite +
    " " +
    oppositeWeight +
    "%)";

  if (isDark) {
    return {
      deepest: mix(82, "#000000", 18),
      bg: background,
      card: mix(94, "#ffffff", 6),
      cardSolid: mix(92, "#ffffff", 8),
      cardHover: mix(84, "#ffffff", 16),
      border: mix(70, "#ffffff", 30),
    };
  }

  return {
    deepest: mix(94, "#000000", 6),
    bg: background,
    card: mix(98, "#ffffff", 2),
    cardSolid: mix(96, "#ffffff", 4),
    cardHover: mix(91, "#000000", 9),
    border: mix(82, "#000000", 18),
  };
}

/**
 * Built-in saturated accents also label controls on light cards. Preserve hue and
 * limit only the chroma that no longer fits sRGB at the darker lightness.
 */
export function lightSurfaceAccent(hex: string): string {
  const { hue, chroma, lightness } = linearRgbToOklch(
    parseTwoHexDigits(hex, 1),
    parseTwoHexDigits(hex, 3),
    parseTwoHexDigits(hex, 5),
  );

  const target = Math.min(lightness, 0.48);

  const adjusted = oklchToLinearRgb(
    target,
    Math.min(chroma, getMaximumSrgbChroma(target, hue)),
    hue,
  );

  return `#${linearChannelToHex(adjusted.red)}${linearChannelToHex(adjusted.green)}${linearChannelToHex(adjusted.blue)}`;
}

export function computeAccentHoverHex(
  opaqueHex: string,
  isDefaultAccent3: boolean,
  isDark: boolean,
  fallback: string,
): string {
  if (isDefaultAccent3) {
    return isDark ? "#d4d4d8" : "#27272a";
  }

  const match = HEX_6_OR_8_REGEX.exec(opaqueHex.trim());

  const hex = match?.[1];
  if (!hex) return fallback;

  const r = parseTwoHexDigits(hex, 0);
  const g = parseTwoHexDigits(hex, 2);
  const b = parseTwoHexDigits(hex, 4);

  return `#${byteToHex(r * 0.84)}${byteToHex(g * 0.84)}${byteToHex(b * 0.84)}`;
}
