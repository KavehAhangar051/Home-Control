import {
  DEFAULT_DASHBOARD_THEME,
  type DashboardThemeId,
} from "@/components/motion/dashboard-themes";
import {
  type DashboardThemeOverrides,
  type DashboardThemePresetId,
  getDashboardThemePreset,
} from "@/components/motion/theme-presets";
import {
  type DashboardFontId,
  DEFAULT_DASHBOARD_BODY_SCALE,
  DEFAULT_DASHBOARD_HEADING_SCALE,
  getDashboardFontFamilyCss,
  resolveDashboardBodyScale,
  resolveDashboardHeadingScale,
} from "@/lib/fonts";
import {
  byteToHex,
  lookupDarkPalette,
  lookupLightPalette,
  lookupRelativeLuminance,
  type ThemeSurfacePalette,
} from "@/lib/gpuLut";
import { PIXEL_FONT_FAMILY } from "@/lib/pixelFont";

interface ThemeStylesParams {
  accent3: string;
  accent4: string;
  accent4Secondary?: string;
  isDark: boolean;
  darkBlackness?: number;
  lightWhiteness?: number;
  selectedFont?: DashboardFontId;
  headingScale?: number;
  bodyScale?: number;
  themePreset?: DashboardThemePresetId;
  themeOverrides?: DashboardThemeOverrides;
  /**
   * Structural dashboard theme ("normal" | "pixel"). Independent of the color
   * preset layer — it drives the type stack, shape language and canvas texture.
   */
  themeMode?: DashboardThemeId;
}

const HEX_6_OR_8_REGEX = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i;
const HEX_3_OR_4_REGEX = /^#([0-9a-f]{3})([0-9a-f])?$/i;

function normalizeHexColor(color: string): string | null {
  if (typeof color !== "string") return null;

  const trimmed = color.trim();

  if (trimmed.charCodeAt(0) !== 35) return null;

  const shortMatch = HEX_3_OR_4_REGEX.exec(trimmed);

  if (shortMatch) {
    const rgb = shortMatch[1];
    const alpha = shortMatch[2] ? `${shortMatch[2]}${shortMatch[2]}` : "";

    return `#${rgb[0]}${rgb[0]}${rgb[1]}${rgb[1]}${rgb[2]}${rgb[2]}${alpha}`;
  }

  const fullMatch = HEX_6_OR_8_REGEX.exec(trimmed);

  return fullMatch ? `#${fullMatch[1]}${fullMatch[2] ?? ""}` : null;
}

function toSixDigitHex(color: string, fallback: string): string {
  const normalized = normalizeHexColor(color);

  return normalized ? normalized.slice(0, 7) : fallback;
}

function parseTwoHexDigits(hex: string, offset: number): number {
  return Number.parseInt(hex.slice(offset, offset + 2), 16);
}

interface OklchColor {
  lightness: number;
  chroma: number;
  hue: number;
}

interface LinearRgb {
  red: number;
  green: number;
  blue: number;
}

const MAX_BACKGROUND_INTENSITY_SHIFT = 0.36;

function srgbToLinear(channel: number): number {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

function linearRgbToOklch(redByte: number, greenByte: number, blueByte: number): OklchColor {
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

function oklchToLinearRgb(lightness: number, chroma: number, hue: number): LinearRgb {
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
function getMaximumSrgbChroma(lightness: number, hue: number): number {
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

function linearChannelToHex(channel: number): string {
  const clamped = Math.min(1, Math.max(0, channel));
  const encoded = clamped <= 0.0031308 ? clamped * 12.92 : 1.055 * clamped ** (1 / 2.4) - 0.055;

  return byteToHex(encoded * 255);
}

/** Composite a possibly translucent hex color over an opaque hex surface. */
function compositeHexOver(foreground: string, background: string): string {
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
function applyBackgroundIntensity(color: string, isDark: boolean, intensity: number): string {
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
function withTokenAlpha(color: string, alphaHex: string, fallbackOpaqueHex: string): string {
  const normalized = normalizeHexColor(color);

  if (!normalized) return `${fallbackOpaqueHex}${alphaHex}`;

  const hex = normalized.slice(1);

  if (hex.length < 8) return `${normalized}${alphaHex}`;

  const authoredAlpha = parseTwoHexDigits(hex, 6) / 255;
  const tokenAlpha = parseTwoHexDigits(alphaHex, 0) / 255;

  return `#${hex.slice(0, 6)}${byteToHex(authoredAlpha * tokenAlpha * 255)}`;
}

function getContrastingForeground(hexColor: string, fallback: string): string {
  const match = HEX_6_OR_8_REGEX.exec(hexColor.trim());

  if (!match) return fallback;

  const hex = match[1];
  const r = parseTwoHexDigits(hex, 0);
  const g = parseTwoHexDigits(hex, 2);
  const b = parseTwoHexDigits(hex, 4);
  const luminance = lookupRelativeLuminance(r, g, b);

  const whiteContrast = 1.05 / (luminance + 0.05);
  const darkContrast = (luminance + 0.05) / (lookupRelativeLuminance(15, 15, 16) + 0.05);

  return darkContrast >= whiteContrast ? "#0f0f10" : "#ffffff";
}

function createTintedSurfacePalette(background: string, isDark: boolean): ThemeSurfacePalette {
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
function lightSurfaceAccent(hex: string): string {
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

function computeAccentHoverHex(
  opaqueHex: string,
  isDefaultAccent3: boolean,
  isDark: boolean,
  fallback: string,
): string {
  if (isDefaultAccent3) {
    return isDark ? "#d4d4d8" : "#27272a";
  }

  const match = HEX_6_OR_8_REGEX.exec(opaqueHex.trim());

  if (!match) return fallback;

  const hex = match[1];
  const r = parseTwoHexDigits(hex, 0);
  const g = parseTwoHexDigits(hex, 2);
  const b = parseTwoHexDigits(hex, 4);

  return `#${byteToHex(r * 0.84)}${byteToHex(g * 0.84)}${byteToHex(b * 0.84)}`;
}

/**
 * Computes all `:root` CSS custom properties for the active theme palette, accents, and font.
 * Returned as a flat key/value map so `DashboardStyles` can diff and apply only changed
 * properties instead of tearing down and re-parsing an entire `<style>` sheet on slider drag.
 */
export function computeThemeCssVariables({
  accent3,
  accent4,
  accent4Secondary = accent4,
  isDark,
  darkBlackness = 70,
  lightWhiteness = 70,
  selectedFont,
  headingScale = DEFAULT_DASHBOARD_HEADING_SCALE,
  bodyScale = DEFAULT_DASHBOARD_BODY_SCALE,
  themePreset = "classic",
  themeOverrides = {},
  themeMode = DEFAULT_DASHBOARD_THEME,
}: ThemeStylesParams) {
  const selectedFontFamily = getDashboardFontFamilyCss(selectedFont);
  const engineFontFamily =
    themeMode === "pixel" ? `"${PIXEL_FONT_FAMILY}", ${selectedFontFamily}` : selectedFontFamily;
  const resolvedHeadingScale = resolveDashboardHeadingScale(headingScale);
  const resolvedBodyScale = resolveDashboardBodyScale(bodyScale);

  const legacyPalette = isDark
    ? lookupDarkPalette(darkBlackness)
    : lookupLightPalette(lightWhiteness);
  const preset = getDashboardThemePreset(themePreset);
  const presetPalette = themePreset === "custom" ? legacyPalette : preset[isDark ? "dark" : "light"];
  const backgroundOverride = isDark ? themeOverrides.darkBackground : themeOverrides.lightBackground;
  const intensity = isDark ? darkBlackness : lightWhiteness;
  const baseBackground = backgroundOverride
    ? (normalizeHexColor(backgroundOverride) ?? presetPalette.bg)
    : presetPalette.bg;
  const adjustedBackground = applyBackgroundIntensity(baseBackground, isDark, intensity);
  const hasCustomSurface =
    Boolean(normalizeHexColor(backgroundOverride ?? "")) ||
    (themePreset !== "custom" && intensity !== 70);
  const palette = hasCustomSurface
    ? createTintedSurfacePalette(adjustedBackground, isDark)
    : presetPalette;

  const backgroundUnderlay = isDark ? "#141415" : "#ffffff";
  const opaquePaletteBackground = compositeHexOver(palette.bg, backgroundUnderlay);
  const paletteIsDark = getContrastingForeground(opaquePaletteBackground, "#ffffff") === "#ffffff";

  const baseAccent3 = themePreset === "custom" ? accent3 : preset.accent3;
  const baseAccent4 = themePreset === "custom" ? accent4 : preset.accent4;
  const primaryAccent = themeOverrides.primaryAccent ?? baseAccent3;
  const secondaryAccent = themeOverrides.secondaryAccent ?? baseAccent4;
  const isDefaultAccent3 =
    !themeOverrides.primaryAccent &&
    (baseAccent3.toUpperCase() === "#E5E7EB" || baseAccent3.toUpperCase() === "#EDEDED");

  let resolvedAccent3 = primaryAccent;

  if (!paletteIsDark && !themeOverrides.primaryAccent) {
    if (isDefaultAccent3) resolvedAccent3 = "#171717";
    else if (themePreset !== "custom") resolvedAccent3 = lightSurfaceAccent(baseAccent3);
  }

  const opaqueAccent3 = compositeHexOver(resolvedAccent3, opaquePaletteBackground);
  const resolvedAccent4Secondary =
    themePreset === "custom" && !themeOverrides.secondaryAccent ? accent4Secondary : secondaryAccent;
  const opaqueAccent4 = compositeHexOver(secondaryAccent, opaquePaletteBackground);
  const opaqueAccent4Secondary = compositeHexOver(
    resolvedAccent4Secondary,
    opaquePaletteBackground,
  );

  const resolvedAccent3Foreground = getContrastingForeground(
    opaqueAccent3,
    paletteIsDark ? "#0f0f10" : "#ffffff",
  );

  const resolvedAccent3Dark = computeAccentHoverHex(
    opaqueAccent3,
    isDefaultAccent3,
    paletteIsDark,
    resolvedAccent3Foreground,
  );

  // Each accent4 surface gets its own WCAG-AA foreground. A single shared
  // foreground can fail on one of the two colors used by the accent cycle.
  const resolvedAccent4Foreground = getContrastingForeground(opaqueAccent4, "#ffffff");

  const resolvedAccent4SecondaryForeground = getContrastingForeground(
    opaqueAccent4Secondary,
    "#ffffff",
  );

  // These raised surfaces are lighter than Graphite and need a lighter muted label.
  const raisedDarkSurface = themePreset === "ocean" || themePreset === "forest";
  const mutedTextColor = paletteIsDark ? (raisedDarkSurface ? "#a3a3aa" : "#96969d") : "#636369";
  const primaryTextColor = paletteIsDark ? "#ededed" : "#171717";
  const secondaryTextColor = paletteIsDark ? "#a1a1a6" : "#525252";

  return {
    "--font-vazir": "var(--font-dana), sans-serif",
    "--selected-font": engineFontFamily,
    "--heading-scale": String(resolvedHeadingScale),
    "--body-scale": String(resolvedBodyScale),
    "--accent3": resolvedAccent3,
    "--accent3-dark": resolvedAccent3Dark,
    "--accent3-foreground": resolvedAccent3Foreground,
    "--accent4": secondaryAccent,
    "--accent4-foreground": resolvedAccent4Foreground,
    "--accent4-cycle-primary": secondaryAccent,
    "--accent4-cycle-secondary": resolvedAccent4Secondary,
    "--accent4-foreground-primary": resolvedAccent4Foreground,
    "--accent4-foreground-secondary": resolvedAccent4SecondaryForeground,
    "--accent3-transparent":
      paletteIsDark || !isDefaultAccent3
        ? withTokenAlpha(resolvedAccent3, "14", opaqueAccent3)
        : "rgba(23, 23, 23, 0.06)",
    "--accent4-transparent": withTokenAlpha(secondaryAccent, "16", opaqueAccent4),
    "--accent4-transparent-primary": withTokenAlpha(secondaryAccent, "16", opaqueAccent4),
    "--accent4-transparent-secondary": withTokenAlpha(
      resolvedAccent4Secondary,
      "16",
      opaqueAccent4Secondary,
    ),
    "--accent3-medium":
      paletteIsDark || !isDefaultAccent3
        ? withTokenAlpha(resolvedAccent3, "2e", opaqueAccent3)
        : "rgba(23, 23, 23, 0.16)",
    "--accent4-medium": withTokenAlpha(secondaryAccent, "33", opaqueAccent4),
    "--accent4-medium-primary": withTokenAlpha(secondaryAccent, "33", opaqueAccent4),
    "--accent4-medium-secondary": withTokenAlpha(
      resolvedAccent4Secondary,
      "33",
      opaqueAccent4Secondary,
    ),
    "--accent3-heavy":
      paletteIsDark || !isDefaultAccent3
        ? withTokenAlpha(resolvedAccent3, "88", opaqueAccent3)
        : "rgba(23, 23, 23, 0.55)",
    "--accent4-heavy": withTokenAlpha(secondaryAccent, "88", opaqueAccent4),
    "--accent4-heavy-primary": withTokenAlpha(secondaryAccent, "88", opaqueAccent4),
    "--accent4-heavy-secondary": withTokenAlpha(
      resolvedAccent4Secondary,
      "88",
      opaqueAccent4Secondary,
    ),
    "--background-underlay": backgroundUnderlay,
    "--bg-main": palette.bg,
    "--bg-primary": palette.bg,
    "--bg-gradient-from": palette.bg,
    "--bg-gradient-via": palette.bg,
    "--bg-gradient-to": palette.bg,
    "--card-bg": palette.card,
    "--card-bg-solid": palette.cardSolid,
    "--card-hover-bg": palette.cardHover,
    "--text-primary": primaryTextColor,
    "--text-secondary": secondaryTextColor,
    "--text-tertiary": secondaryTextColor,
    "--text-muted": mutedTextColor,
    "--border-color": palette.border,
    "--drawer-gradient-from": palette.bg,
    "--drawer-gradient-to": palette.bg,
    "--sidebar-bg": palette.deepest,
    "--sidebar-border": palette.border,
    "--sidebar-text": primaryTextColor,
    "--sidebar-muted": mutedTextColor,
    "--sidebar-hover": palette.cardHover,
    "--sidebar-active": palette.cardHover,
    "--sidebar-control-bg": palette.cardSolid,
    "--sidebar": palette.deepest,
    "--sidebar-foreground": primaryTextColor,
    "--sidebar-primary": resolvedAccent3,
    "--sidebar-primary-foreground": resolvedAccent3Foreground,
    "--sidebar-accent": palette.cardHover,
    "--sidebar-accent-foreground": primaryTextColor,
    "--sidebar-ring": mutedTextColor,
    "--background": palette.bg,
    "--foreground": primaryTextColor,
    "--card": palette.cardSolid,
    "--card-foreground": primaryTextColor,
    "--popover": palette.cardSolid,
    "--popover-foreground": primaryTextColor,
    "--primary": resolvedAccent3,
    "--primary-foreground": resolvedAccent3Foreground,
    "--secondary": palette.cardHover,
    "--secondary-foreground": primaryTextColor,
    "--muted": palette.cardHover,
    "--muted-foreground": mutedTextColor,
    "--accent": palette.cardHover,
    "--accent-foreground": primaryTextColor,
    "--border": palette.border,
    // Status colors, their Dissolve aliases and control borders inherit the active CSS class.
    "--ring": mutedTextColor,
    "--ring-offset": palette.bg,
    "--radius": "0.5rem",
    "--invert": isDark ? "oklch(35% 0.01 264)" : "oklch(20.5% 0.01 264)",
    "--invert-foreground": "oklch(98.5% 0 0)",
    "--shadow-border": isDark
      ? "0 0 0 1px rgba(255, 255, 255, 0.08)"
      : "0 0 0 1px rgba(0, 0, 0, 0.07)",
    "--dissolve-background": palette.cardSolid,
    "--dissolve-surface": palette.cardHover,
    "--dissolve-surface-2": palette.bg,
    "--dissolve-foreground": primaryTextColor,
    "--dissolve-muted": mutedTextColor,
    "--dissolve-primary": resolvedAccent3,
    "--dissolve-primary-foreground": resolvedAccent3Foreground,
    "--dissolve-accent": resolvedAccent3,
    "--dissolve-border": palette.border,
  };
}

/**
 * Returns only the structural CSS rules that depend on dark/light polarity (not dynamic sliders).
 */
export function getStaticThemeRules(
  isDark: boolean,
  themeMode: DashboardThemeId = DEFAULT_DASHBOARD_THEME,
): string {
  return `
    html {
      background-color: var(--background-underlay, #ffffff);
      color-scheme: ${isDark ? "dark" : "light"};
    }

    body {
      background-color: var(--bg-main, #ffffff);
    }

    html, body, button:not([data-font-preview]):not(.font-mono), h1:not([data-font-preview]):not(.font-mono), h2:not([data-font-preview]):not(.font-mono), h3:not([data-font-preview]):not(.font-mono), h4:not([data-font-preview]):not(.font-mono), h5:not([data-font-preview]):not(.font-mono), h6:not([data-font-preview]):not(.font-mono), select:not(.font-mono), span:not([data-font-preview]):not(.font-mono), input:not(.font-mono), textarea:not(.font-mono), .font-sans:not([data-font-preview]):not(.font-mono) {
      font-family: var(--selected-font) !important;
    }
${getFontScaleRules()}
${themeMode === "pixel" ? getPixelThemeRules(isDark) : ""}
  `;
}

/**
 * Applies independent user-configured heading and body text scales without
 * distorting layout spacing, sidebar widths, or the 16px mobile input floor.
 */
function getFontScaleRules(): string {
  return `
    :root {
      --safe-heading-scale: var(--heading-scale, 1);
      --safe-body-scale: var(--body-scale, 1);
      --text-xs: calc(0.75rem * var(--safe-body-scale, 1));
      --text-sm: calc(0.875rem * var(--safe-body-scale, 1));
      --text-base: calc(1rem * var(--safe-body-scale, 1));
      --text-lg: calc(1.125rem * var(--safe-body-scale, 1));
    }

    @media (max-width: 359px) {
      :root {
        --safe-heading-scale: min(var(--heading-scale, 1), 1.06);
        --safe-body-scale: min(var(--body-scale, 1), 1.06);
      }
    }

    body {
      font-size: calc(1rem * var(--safe-body-scale, 1));
    }

    @media (max-width: 639px) {
      input,
      textarea,
      select {
        font-size: max(1rem, calc(1rem * var(--safe-body-scale, 1)));
      }
    }

    .heading-page {
      font-size: calc(clamp(1.25rem, 0.75rem + 2.6vw, 2rem) * var(--safe-heading-scale, 1));
    }

    .heading-hero {
      font-size: calc(clamp(1.125rem, 0.82rem + 1.4vw, 1.5rem) * var(--safe-heading-scale, 1));
    }

    .heading-panel {
      font-size: calc(clamp(0.95rem, 0.75rem + 0.9vw, 1.25rem) * var(--safe-heading-scale, 1));
    }

    .heading-item {
      font-size: calc(clamp(0.875rem, 0.8rem + 0.35vw, 1rem) * var(--safe-heading-scale, 1));
    }

    .heading-group {
      font-size: calc(clamp(0.8125rem, 0.76rem + 0.25vw, 0.9375rem) * var(--safe-heading-scale, 1));
    }

    .heading-subgroup {
      font-size: calc(clamp(0.78125rem, 0.75rem + 0.15vw, 0.84375rem) * var(--safe-heading-scale, 1));
    }
  `;
}

/**
 * Structural rules for the gaming/pixel dashboard theme. Kept separate from the
 * palette layer so color presets, accents and background intensities keep
 * working untouched. Scoped to `html[data-theme="pixel"]` so switching back to
 * the normal theme restores the original shape/texture immediately.
 */
function getPixelThemeRules(isDark: boolean): string {
  const ditherCell = isDark ? "255, 255, 255" : "0, 0, 0";
  const ditherSvg =
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='4' height='4'%3E" +
    `%3Crect width='2' height='2' fill='rgba(${ditherCell}, 0.055)'/%3E` +
    `%3Crect x='2' y='2' width='2' height='2' fill='rgba(${ditherCell}, 0.055)'/%3E` +
    "%3C/svg%3E";
  const hardShadow = isDark ? "3px 3px 0 0 rgba(0, 0, 0, 0.55)" : "3px 3px 0 0 rgba(0, 0, 0, 0.3)";

  return `
    /* Shape language: every corner is square, no softening anywhere. */
    html[data-theme="pixel"] {
      --radius: 0px;
    }

    html[data-theme="pixel"] *,
    html[data-theme="pixel"] *::before,
    html[data-theme="pixel"] *::after {
      border-radius: 0 !important;
    }

    /* Canvas texture: faint 4px checkerboard over the page backdrop. */
    html[data-theme="pixel"] body {
      background-image: url("${ditherSvg}");
      background-size: 4px 4px;
    }

    /* Crisp nearest-neighbor rendering for raster assets. */
    html[data-theme="pixel"] img {
      image-rendering: pixelated;
    }

    /* Surface-level treatment: thicker hard borders plus the classic offset
       hard shadow used by retro game UI panels. */
    html[data-theme="pixel"] :is(.surface-panel, .surface-card-interactive, .bezel-shell, .bezel-core, .bg-card-bg-solid, .bg-card-hover-bg) {
      border-width: 2px;
      box-shadow: ${hardShadow};
    }
  `;
}
