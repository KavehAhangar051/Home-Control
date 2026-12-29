/**
 * @file features/iot/components/styles/themeStyles/themeColorUtils.ts
 * @description Color parsing, OKLCH gamut mapping, alpha compositing, luminance
 * contrast and background intensity helpers. Not re-exported from the barrel.
 */

import { byteToHex, lookupRelativeLuminance } from "@/lib/gpuLut";

export const HEX_6_OR_8_REGEX = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i;
const HEX_3_OR_4_REGEX = /^#([0-9a-f]{3})([0-9a-f])?$/i;

export function normalizeHexColor(color: string): string | null {
  const trimmed = color.trim();

  if (trimmed.charCodeAt(0) !== 35) return null;

  const shortMatch = HEX_3_OR_4_REGEX.exec(trimmed);

  if (shortMatch) {
    const rgb = shortMatch[1];
    if (!rgb) return null;
    const alpha = shortMatch[2] ? `${shortMatch[2]}${shortMatch[2]}` : "";

    return `#${rgb.charAt(0)}${rgb.charAt(0)}${rgb.charAt(1)}${rgb.charAt(1)}${rgb.charAt(2)}${rgb.charAt(2)}${alpha}`;
  }

  const fullMatch = HEX_6_OR_8_REGEX.exec(trimmed);

  return fullMatch ? `#${fullMatch[1]}${fullMatch[2] ?? ""}` : null;
}

export function parseTwoHexDigits(hex: string, offset: number): number {
  return Number.parseInt(hex.slice(offset, offset + 2), 16);
}

export interface OklchColor {
  lightness: number;
  chroma: number;
  hue: number;
}

export interface LinearRgb {
  red: number;
  green: number;
  blue: number;
}

const MAX_BACKGROUND_INTENSITY_SHIFT = 0.36;

function srgbToLinear(channel: number): number {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

export function linearRgbToOklch(redByte: number, greenByte: number, blueByte: number): OklchColor {
  const red = srgbToLinear(redByte / 255);
  const green = srgbToLinear(greenByte / 255);
  const blue = srgbToLinear(blueByte / 255);
  const l = Math.cbrt(0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue);
  const m = Math.cbrt(0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue);
  const s = Math.cbrt(0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue);
  const lightness = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const axisA = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const axisB = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;

  return {
    lightness,
    chroma: Math.hypot(axisA, axisB),
    hue: Math.atan2(axisB, axisA),
  };
}

export function oklchToLinearRgb(lightness: number, chroma: number, hue: number): LinearRgb {
  const axisA = chroma * Math.cos(hue);
  const axisB = chroma * Math.sin(hue);
  const lRoot = lightness + 0.3963377774 * axisA + 0.2158037573 * axisB;
  const mRoot = lightness - 0.1055613458 * axisA - 0.0638541728 * axisB;
  const sRoot = lightness - 0.0894841775 * axisA - 1.291485548 * axisB;
  const l = lRoot * lRoot * lRoot;
  const m = mRoot * mRoot * mRoot;
  const s = sRoot * sRoot * sRoot;

  return {
    red: 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    green: -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    blue: -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  };
}

function isInSrgbGamut(color: LinearRgb): boolean {
  const epsilon = 1e-7;

  return (
    color.red >= -epsilon &&
    color.red <= 1 + epsilon &&
    color.green >= -epsilon &&
    color.green <= 1 + epsilon &&
    color.blue >= -epsilon &&
    color.blue <= 1 + epsilon
  );
}

/** Finds the available sRGB chroma for one OKLCH lightness/hue pair. */
export function getMaximumSrgbChroma(lightness: number, hue: number): number {
  let lower = 0;
  let upper = 0.5;

  for (let iteration = 0; iteration < 18; iteration++) {
    const candidate = (lower + upper) / 2;

    if (isInSrgbGamut(oklchToLinearRgb(lightness, candidate, hue))) {
      lower = candidate;
    } else {
      upper = candidate;
    }
  }

  return lower;
}

export function linearChannelToHex(channel: number): string {
  const clamped = Math.min(1, Math.max(0, channel));
  const encoded = clamped <= 0.0031308 ? clamped * 12.92 : 1.055 * clamped ** (1 / 2.4) - 0.055;

  return byteToHex(encoded * 255);
}

/** Composite a possibly translucent hex color over an opaque hex surface. */
export function compositeHexOver(foreground: string, background: string): string {
  const normalizedForeground = normalizeHexColor(foreground);
  const normalizedBackground = normalizeHexColor(background);

  if (!normalizedForeground) return normalizedBackground?.slice(0, 7) ?? "#141415";

  const fgHex = normalizedForeground.slice(1);

  if (fgHex.length < 8) return `#${fgHex.slice(0, 6)}`;

  const alpha = parseTwoHexDigits(fgHex, 6) / 255;

  if (alpha >= 1) return `#${fgHex.slice(0, 6)}`;

  const bgHex = (normalizedBackground ?? "#141415").slice(1);
  const fgR = parseTwoHexDigits(fgHex, 0);
  const fgG = parseTwoHexDigits(fgHex, 2);
  const fgB = parseTwoHexDigits(fgHex, 4);
  const bgR = parseTwoHexDigits(bgHex, 0);
  const bgG = parseTwoHexDigits(bgHex, 2);
  const bgB = parseTwoHexDigits(bgHex, 4);

  return `#${byteToHex(fgR * alpha + bgR * (1 - alpha))}${byteToHex(
    fgG * alpha + bgG * (1 - alpha),
  )}${byteToHex(fgB * alpha + bgB * (1 - alpha))}`;
}

/**
 * Value 70 leaves the selected color untouched. Other values adjust only its
 * OKLCH lightness, retaining hue, relative in-gamut chroma and authored alpha.
 * The bounded shift prevents either slider endpoint from neutralizing the color.
 */
export function applyBackgroundIntensity(color: string, isDark: boolean, intensity: number): string {
  const normalized = normalizeHexColor(color);

  if (!normalized) return color;

  const value = Number.isFinite(intensity) ? Math.min(100, Math.max(0, intensity)) : 70;

  if (value === 70) return color;

  const hex = normalized.slice(1);

  const source = linearRgbToOklch(
    parseTwoHexDigits(hex, 0),
    parseTwoHexDigits(hex, 2),
    parseTwoHexDigits(hex, 4),
  );

  const movingTowardBlack = isDark ? value > 70 : value < 70;
  const range = value > 70 ? 30 : 70;

  const shift = (Math.abs(value - 70) / range) * MAX_BACKGROUND_INTENSITY_SHIFT;
  const targetLightness = movingTowardBlack ? 0 : 1;
  const lightness = source.lightness + (targetLightness - source.lightness) * shift;
  const sourceMaximumChroma = getMaximumSrgbChroma(source.lightness, source.hue);

  const chromaShare =
    sourceMaximumChroma > 0.000001
      ? Math.min(1, Math.max(0, source.chroma / sourceMaximumChroma))
      : 0;

  const chroma = getMaximumSrgbChroma(lightness, source.hue) * chromaShare;
  const adjusted = oklchToLinearRgb(lightness, chroma, source.hue);
  const alpha = hex.length === 8 ? hex.slice(6, 8) : "";

  return `#${linearChannelToHex(adjusted.red)}${linearChannelToHex(adjusted.green)}${linearChannelToHex(adjusted.blue)}${alpha}`;
}

/** Multiplies an authored alpha channel by a token's secondary opacity. */
export function withTokenAlpha(color: string, alphaHex: string, fallbackOpaqueHex: string): string {
  const normalized = normalizeHexColor(color);

  if (!normalized) return `${fallbackOpaqueHex}${alphaHex}`;

  const hex = normalized.slice(1);

  if (hex.length < 8) return `${normalized}${alphaHex}`;

  const authoredAlpha = parseTwoHexDigits(hex, 6) / 255;
  const tokenAlpha = parseTwoHexDigits(alphaHex, 0) / 255;

  return `#${hex.slice(0, 6)}${byteToHex(authoredAlpha * tokenAlpha * 255)}`;
}

export function getContrastingForeground(hexColor: string, fallback: string): string {
  const match = HEX_6_OR_8_REGEX.exec(hexColor.trim());

  const hex = match?.[1];
  if (!hex) return fallback;

  const r = parseTwoHexDigits(hex, 0);
  const g = parseTwoHexDigits(hex, 2);
  const b = parseTwoHexDigits(hex, 4);
  const luminance = lookupRelativeLuminance(r, g, b);

  const whiteContrast = 1.05 / (luminance + 0.05);
  const darkContrast = (luminance + 0.05) / (lookupRelativeLuminance(15, 15, 16) + 0.05);

  return darkContrast >= whiteContrast ? "#0f0f10" : "#ffffff";
}
