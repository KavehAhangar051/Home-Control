import {
  getDashboardThemePreset,
  type DashboardThemeOverrides,
  type DashboardThemePresetId,
} from "@/components/motion/theme-presets";
import {
  DEFAULT_DASHBOARD_THEME,
  type DashboardThemeId,
} from "@/components/motion/dashboard-themes";
import { type DashboardFontId, getDashboardFontFamilyCss } from "@/lib/fonts";
import { PIXEL_FONT_FAMILY } from "@/lib/pixelFont";
import {
  byteToHex,
  lookupDarkPalette,
  lookupLightPalette,
  lookupRelativeLuminance,
  type ThemeSurfacePalette,
} from "@/lib/gpuLut";

interface ThemeStylesParams {
  accent3: string;
  accent4: string;
  accent4Secondary?: string;
  isDark: boolean;
  darkBlackness?: number;
  lightWhiteness?: number;
  selectedFont?: DashboardFontId;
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
  const trimmed = color.trim();

  if (trimmed.charCodeAt(0) !== 35) return null;

  const short = HEX_3_OR_4_REGEX.exec(trimmed);

  if (short) {
    const hex = short[1];
    const alpha = short[2];

    return `#${hex[0]}${hex[0]}${hex[1]}${hex[1]}${hex[2]}${hex[2]}${alpha ? alpha + alpha : ""}`;
  }

  const full = HEX_6_OR_8_REGEX.exec(trimmed);

  return full ? `#${full[1]}${full[2] ?? ""}` : null;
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
function compositeHexOver(color: string, backdrop: string): string {
  const foreground = normalizeHexColor(color);
  const background = normalizeHexColor(backdrop);

  if (!foreground || !background) return toOpaqueFallback(color, backdrop);

  const foregroundHex = foreground.slice(1);
  const backgroundHex = background.slice(1);

  const foregroundAlpha =
    foregroundHex.length === 8 ? parseTwoHexDigits(foregroundHex, 6) / 255 : 1;

  const backgroundAlpha =
    backgroundHex.length === 8 ? parseTwoHexDigits(backgroundHex, 6) / 255 : 1;

  const outputAlpha = foregroundAlpha + backgroundAlpha * (1 - foregroundAlpha);

  if (outputAlpha <= 0) return "#000000";

  const mixChannel = (offset: number) => {
    const front = parseTwoHexDigits(foregroundHex, offset);
    const back = parseTwoHexDigits(backgroundHex, offset);

    return (front * foregroundAlpha + back * backgroundAlpha * (1 - foregroundAlpha)) / outputAlpha;
  };

  return `#${byteToHex(mixChannel(0))}${byteToHex(mixChannel(2))}${byteToHex(mixChannel(4))}`;
}

function toOpaqueFallback(color: string, fallback: string): string {
  const normalized = normalizeHexColor(color);

  if (normalized) return `#${normalized.slice(1, 7)}`;

  const normalizedFallback = normalizeHexColor(fallback);

  return normalizedFallback ? `#${normalizedFallback.slice(1, 7)}` : "#000000";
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
function multiplyHexAlpha(color: string, opacityHex: string): string {
  const normalized = normalizeHexColor(color);

  if (!normalized) return color;

  const hex = normalized.slice(1);
  const sourceAlpha = hex.length === 8 ? parseTwoHexDigits(hex, 6) : 255;
  const opacity = parseTwoHexDigits(opacityHex, 0) / 255;

  return `#${hex.slice(0, 6)}${byteToHex(sourceAlpha * opacity)}`;
}

function parseTwoHexDigits(str: string, offset: number): number {
  const c0 = str.charCodeAt(offset);
  const c1 = str.charCodeAt(offset + 1);
  const d0 = c0 <= 57 ? c0 - 48 : (c0 | 32) - 87;
  const d1 = c1 <= 57 ? c1 - 48 : (c1 | 32) - 87;

  return (d0 << 4) | d1;
}

/**
 * Picks `#0f0f10` or `#ffffff` against a 6-digit hex background using the precomputed
 * WCAG 2.1 sRGB-to-linear LUT (`SRGB_TO_LINEAR_LUT`) with zero runtime `Math.pow`.
 */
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
  const backdrop = isDark ? "#141415" : "#ffffff";
  const opaqueBackground = compositeHexOver(background, backdrop);
  const isDarkSurface = getContrastingForeground(opaqueBackground, "#ffffff") === "#ffffff";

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

  if (isDarkSurface) {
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

/** Built-in saturated accents also label controls on light cards. Preserve hue and
 * limit only the chroma that no longer fits sRGB at the darker lightness. */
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
  foregroundHex: string,
): string {
  if (isDefaultAccent3) {
    return isDark ? "#d4d4d8" : "#262626";
  }

  const match = HEX_6_OR_8_REGEX.exec(opaqueHex.trim());

  if (!match) return isDark ? "#d4d4d8" : "#262626";

  const hex = match[1];
  const r = parseTwoHexDigits(hex, 0);
  const g = parseTwoHexDigits(hex, 2);
  const b = parseTwoHexDigits(hex, 4);

  // Darken bright accents slightly (keeps #0f0f10 text crisp); lift very dark accents toward white.
  if (foregroundHex === "#0f0f10") {
    return `#${byteToHex(r * 0.88)}${byteToHex(g * 0.88)}${byteToHex(b * 0.88)}`;
  }

  const maxChannel = Math.max(r, g, b);

  if (maxChannel < 64) {
    return `#${byteToHex(r + (255 - r) * 0.14)}${byteToHex(g + (255 - g) * 0.14)}${byteToHex(b + (255 - b) * 0.14)}`;
  }

  return `#${byteToHex(r * 0.84)}${byteToHex(g * 0.84)}${byteToHex(b * 0.84)}`;
}

/**
 * Computes all `:root` CSS custom properties for the active theme palette, accents, and font.
 * Returned as a flat key/value map so `DashboardStyles` can diff and apply only changed
 * properties via `document.documentElement.style.setProperty` inside a single `rAF` frame.
 */
export function computeThemeCssVariables({
  accent3,
  accent4,
  accent4Secondary = accent4,
  isDark,
  darkBlackness = 70,
  lightWhiteness = 70,
  selectedFont,
  themePreset = "classic",
  themeOverrides = {},
  themeMode = DEFAULT_DASHBOARD_THEME,
}: ThemeStylesParams) {
  const selectedFontFamily = getDashboardFontFamilyCss(selectedFont);

  const engineFontFamily =
    themeMode === "pixel" ? `"${PIXEL_FONT_FAMILY}", ${selectedFontFamily}` : selectedFontFamily;

  const legacyPalette = isDark
    ? lookupDarkPalette(darkBlackness)
    : lookupLightPalette(lightWhiteness);

  const preset = getDashboardThemePreset(themePreset);

  const presetPalette =
    themePreset === "custom" ? legacyPalette : preset[isDark ? "dark" : "light"];

  const backgroundOverride = isDark
    ? themeOverrides.darkBackground
    : themeOverrides.lightBackground;

  const backgroundIntensity = isDark ? darkBlackness : lightWhiteness;

  const shouldTintBackground =
    Boolean(backgroundOverride) || (themePreset !== "custom" && backgroundIntensity !== 70);

  const baseBackground = backgroundOverride ?? presetPalette.bg;

  const resolvedBackground = shouldTintBackground
    ? applyBackgroundIntensity(baseBackground, isDark, backgroundIntensity)
    : presetPalette.bg;

  const palette = shouldTintBackground
    ? createTintedSurfacePalette(resolvedBackground, isDark)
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
    themePreset === "custom" && !themeOverrides.secondaryAccent
      ? accent4Secondary
      : secondaryAccent;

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
        ? multiplyHexAlpha(resolvedAccent3, "14")
        : "rgba(23, 23, 23, 0.06)",
    "--accent4-transparent": multiplyHexAlpha(secondaryAccent, "16"),
    "--accent4-transparent-primary": multiplyHexAlpha(secondaryAccent, "16"),
    "--accent4-transparent-secondary": multiplyHexAlpha(resolvedAccent4Secondary, "16"),
    "--accent3-medium":
      paletteIsDark || !isDefaultAccent3
        ? multiplyHexAlpha(resolvedAccent3, "2e")
        : "rgba(23, 23, 23, 0.16)",
    "--accent4-medium": multiplyHexAlpha(secondaryAccent, "33"),
    "--accent4-medium-primary": multiplyHexAlpha(secondaryAccent, "33"),
    "--accent4-medium-secondary": multiplyHexAlpha(resolvedAccent4Secondary, "33"),
    "--accent3-heavy":
      paletteIsDark || !isDefaultAccent3
        ? multiplyHexAlpha(resolvedAccent3, "88")
        : "rgba(23, 23, 23, 0.55)",
    "--accent4-heavy": multiplyHexAlpha(secondaryAccent, "88"),
    "--accent4-heavy-primary": multiplyHexAlpha(secondaryAccent, "88"),
    "--accent4-heavy-secondary": multiplyHexAlpha(resolvedAccent4Secondary, "88"),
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
    "--background-underlay": backgroundUnderlay,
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
      ? "0 0 0 1px oklch(1 0 0 / 0.08)"
      : "0px 0px 0px 1px oklch(0 0 0 / 0.06), 0px 1px 2px -1px oklch(0 0 0 / 0.05)",
    "--shadow-border-hover": isDark
      ? "0 0 0 1px oklch(1 0 0 / 0.13)"
      : "0px 0px 0px 1px oklch(0 0 0 / 0.08), 0px 1px 2px -1px oklch(0 0 0 / 0.06)",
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
    }

    img {
      outline: 1px solid ${isDark ? "oklch(1 0 0 / 0.1)" : "oklch(0 0 0 / 0.1)"};
      outline-offset: -1px;
    }

    html, body, button:not([data-font-preview]):not(.font-mono), h1:not([data-font-preview]):not(.font-mono), h2:not([data-font-preview]):not(.font-mono), h3:not([data-font-preview]):not(.font-mono), h4:not([data-font-preview]):not(.font-mono), h5:not([data-font-preview]):not(.font-mono), h6:not([data-font-preview]):not(.font-mono), select:not(.font-mono), span:not([data-font-preview]):not(.font-mono), input:not(.font-mono), textarea:not(.font-mono), .font-sans:not([data-font-preview]):not(.font-mono) {
      font-family: var(--selected-font) !important;
    }
${themeMode === "pixel" ? getPixelThemeRules(isDark) : ""}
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
