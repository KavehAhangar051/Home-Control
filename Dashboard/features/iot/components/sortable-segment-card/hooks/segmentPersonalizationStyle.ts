import type { CSSProperties } from "react";
import type {
  GroupPersonalization,
  SegmentPersonalization,
} from "@/features/iot/hooks/usePreferencesStore";

const PATTERN_INK = "color-mix(in srgb, var(--text-primary) 13%, transparent)";

const GROUP_PATTERN_STYLES: Record<
  NonNullable<GroupPersonalization["backgroundPattern"]>,
  Pick<CSSProperties, "backgroundImage" | "backgroundSize">
> = {
  dots: {
    backgroundImage: `radial-gradient(circle, ${PATTERN_INK} 1px, transparent 1.4px)`,
    backgroundSize: "14px 14px",
  },
  grid: {
    backgroundImage: `linear-gradient(${PATTERN_INK} 1px, transparent 1px), linear-gradient(90deg, ${PATTERN_INK} 1px, transparent 1px)`,
    backgroundSize: "16px 16px",
  },
  diagonal: {
    backgroundImage: `repeating-linear-gradient(135deg, transparent 0 8px, ${PATTERN_INK} 8px 9px)`,
    backgroundSize: "auto",
  },
  stripes: {
    backgroundImage: `repeating-linear-gradient(45deg, ${PATTERN_INK} 0 5px, transparent 5px 11px)`,
    backgroundSize: "16px 16px",
  },
  crosshatch: {
    backgroundImage: `repeating-linear-gradient(45deg, transparent 0 7px, ${PATTERN_INK} 7px 8px), repeating-linear-gradient(-45deg, transparent 0 7px, ${PATTERN_INK} 7px 8px)`,
    backgroundSize: "16px 16px",
  },
};

const NO_PERSONALIZATION = Object.freeze({});
const styleCache = new WeakMap<object, WeakMap<object, CSSProperties>>();

export const EMPTY_PERSONALIZATION_STYLE: CSSProperties = Object.freeze({});

/**
 * Combines group defaults with explicit segment overrides at the visual layer.
 * A segment's own color wins, while the group's decorative pattern is inherited.
 * Returns a referentially stable cached CSSProperties object via WeakMap identity
 * lookup with zero per-call string allocations.
 */
export function buildSegmentPersonalizationStyle(
  segment: SegmentPersonalization | undefined,
  group: GroupPersonalization | undefined,
): CSSProperties {
  if (!segment && !group) {
    return EMPTY_PERSONALIZATION_STYLE;
  }

  const segKey = segment ?? NO_PERSONALIZATION;
  const grpKey = group ?? NO_PERSONALIZATION;
  let byGroup = styleCache.get(segKey);

  if (byGroup !== undefined) {
    const cached = byGroup.get(grpKey);

    if (cached !== undefined) {
      return cached;
    }
  } else {
    byGroup = new WeakMap<object, CSSProperties>();
    styleCache.set(segKey, byGroup);
  }

  const backgroundColor = segment?.backgroundColor ?? group?.backgroundColor;
  const accentColor = segment?.accentColor ?? group?.accentColor;
  const pattern = group?.backgroundPattern;

  if (!backgroundColor && !accentColor && !pattern) {
    byGroup.set(grpKey, EMPTY_PERSONALIZATION_STYLE);

    return EMPTY_PERSONALIZATION_STYLE;
  }

  const patternStyle = pattern ? GROUP_PATTERN_STYLES[pattern] : undefined;

  const computed: CSSProperties = Object.freeze({
    backgroundColor: backgroundColor
      ? `color-mix(in srgb, ${backgroundColor} 24%, var(--card-bg))`
      : undefined,
    borderColor: accentColor || undefined,
    ...patternStyle,
  });

  byGroup.set(grpKey, computed);

  return computed;
}
