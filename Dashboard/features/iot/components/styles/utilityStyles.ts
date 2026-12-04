interface UtilityStylesParams {
  isDark: boolean;
  animationsEnabled: boolean;
  accent4CycleEnabled: boolean;
}

const ACCENT4_CYCLE_STYLES = `
  @property --accent4 {
    syntax: "<color>";
    inherits: true;
    initial-value: #3b82f6;
  }

  @property --accent4-foreground {
    syntax: "<color>";
    inherits: true;
    initial-value: #ffffff;
  }

  @property --accent4-transparent {
    syntax: "<color>";
    inherits: true;
    initial-value: #3b82f61a;
  }

  @property --accent4-medium {
    syntax: "<color>";
    inherits: true;
    initial-value: #3b82f633;
  }

  @property --accent4-heavy {
    syntax: "<color>";
    inherits: true;
    initial-value: #3b82f688;
  }

  /*
   * Keep the inherited theme tokens stable for 95% of each cycle.
   * Only interpolate colors during two short 500ms windows, rather than
   * repainting accent consumers continuously throughout the animation.
   */
  @keyframes accent4-color-cycle {
    0%, 47.5% {
      --accent4: var(--accent4-cycle-primary);
      --accent4-foreground: var(--accent4-foreground-primary);
      --accent4-transparent: var(--accent4-transparent-primary);
      --accent4-medium: var(--accent4-medium-primary);
      --accent4-heavy: var(--accent4-heavy-primary);
    }

    50%, 97.5% {
      --accent4: var(--accent4-cycle-secondary);
      --accent4-foreground: var(--accent4-foreground-secondary);
      --accent4-transparent: var(--accent4-transparent-secondary);
      --accent4-medium: var(--accent4-medium-secondary);
      --accent4-heavy: var(--accent4-heavy-secondary);
    }

    100% {
      --accent4: var(--accent4-cycle-primary);
      --accent4-foreground: var(--accent4-foreground-primary);
      --accent4-transparent: var(--accent4-transparent-primary);
      --accent4-medium: var(--accent4-medium-primary);
      --accent4-heavy: var(--accent4-heavy-primary);
    }
  }
`;

export function getUtilityStyles({
  animationsEnabled,
  accent4CycleEnabled,
}: UtilityStylesParams): string {
  return `
    ${accent4CycleEnabled ? ACCENT4_CYCLE_STYLES : ""}
    ${
      accent4CycleEnabled && animationsEnabled
        ? `
      @media (prefers-reduced-motion: no-preference) {
        :root[data-accent4-cycle-supported="true"] {
          animation: accent4-color-cycle 20s linear infinite;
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
