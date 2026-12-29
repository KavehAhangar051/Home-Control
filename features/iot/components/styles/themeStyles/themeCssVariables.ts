/**
 * @file features/iot/components/styles/themeStyles/themeCssVariables.ts
 * @description Computes the flat map of `:root` CSS custom properties for the
 * active theme palette, accents and font.
 */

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
import { lookupDarkPalette, lookupLightPalette } from "@/lib/gpuLut";
import { PIXEL_FONT_FAMILY } from "@/lib/pixelFont";
import {
  applyBackgroundIntensity,
  compositeHexOver,
  getContrastingForeground,
  normalizeHexColor,
  withTokenAlpha,
} from "./themeColorUtils";
import {
  computeAccentHoverHex,
  createTintedSurfacePalette,
  lightSurfaceAccent,
} from "./themeSurface";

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

  const presetPalette =
    themePreset === "custom" ? legacyPalette : preset[isDark ? "dark" : "light"];

  const backgroundOverride = isDark
    ? themeOverrides.darkBackground
    : themeOverrides.lightBackground;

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
  const secondaryAccent =
    themeOverrides.secondaryAccent ??
    (themePreset === "classic" ? (paletteIsDark ? "#60a5fa" : "#2563eb") : baseAccent4);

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
