/**
 * @file features/iot/components/styles/themeStyles/themeStaticRules.ts
 * @description Structural CSS rules for dark/light polarity, font scaling and
 * the pixel dashboard theme.
 */

import {
  DEFAULT_DASHBOARD_THEME,
  type DashboardThemeId,
} from "@/components/motion/dashboard-themes";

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
