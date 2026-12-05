interface UtilityStylesParams {
  isDark: boolean;
  animationsEnabled: boolean;
  accent4CycleEnabled: boolean;
}

const PAGE_VISIBILITY_STYLES = `
  :root[data-page-hidden="true"],
  :root[data-page-hidden="true"] *,
  :root[data-page-hidden="true"] *::before,
  :root[data-page-hidden="true"] *::after {
    animation-play-state: paused !important;
  }
`;

const ACCENT4_CYCLE_STYLES = `
  @property --accent4 {
    syntax: "<color>";
    inherits: true;
    initial-value: #3b82f6;
  }

  /*
   * Keep alpha variants derived from the single animated color. This avoids
   * running five inherited registered-property animations on the document root.
   * The inline theme values remain the fallback for browsers without color-mix().
   */
  @supports (color: color-mix(in srgb, red 10%, transparent)) {
    :root {
      --accent4-transparent: color-mix(in srgb, var(--accent4) 8.6%, transparent) !important;
      --accent4-medium: color-mix(in srgb, var(--accent4) 20%, transparent) !important;
      --accent4-heavy: color-mix(in srgb, var(--accent4) 53%, transparent) !important;
    }
  }

  /*
   * Interpolate only the solid accent token. Two 250ms fades in a 30s cycle
   * limit color-driven style/paint work to about 1.67% of the cycle.
   */
  @keyframes accent4-color-cycle {
    0%, 49.1667% {
      --accent4: var(--accent4-cycle-primary);
    }

    50%, 99.1667% {
      --accent4: var(--accent4-cycle-secondary);
    }

    100% {
      --accent4: var(--accent4-cycle-primary);
    }
  }
`;

export function getUtilityStyles({
  animationsEnabled,
  accent4CycleEnabled,
}: UtilityStylesParams): string {
  return `
    ${PAGE_VISIBILITY_STYLES}
    ${accent4CycleEnabled ? ACCENT4_CYCLE_STYLES : ""}
    ${
      accent4CycleEnabled && animationsEnabled
        ? `
      @media (prefers-reduced-motion: no-preference) {
        :root[data-accent4-cycle-supported="true"] {
          animation: accent4-color-cycle 30s linear infinite;
        }
      }
    `
        : ""
    }

    /* Active Performance Settings - Disabling CSS animations on demand */
    ${
      !animationsEnabled
        ? `
      *, *::before, *::after {
        animation-delay: 0s !important;
        animation-duration: 0s !important;
        animation-iteration-count: 1 !important;
        transition-delay: 0s !important;
        transition-duration: 0s !important;
        animation: none !important;
        transition: none !important;
      }
    `
        : ""
    }
  `;
}
