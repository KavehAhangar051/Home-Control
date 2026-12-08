import { useMemo } from "react";
import type { CSSProperties } from "react";
import { usePreferencesStore } from "@/features/iot/hooks/usePreferencesStore";

const EMPTY_PERSONALIZATION_STYLE: CSSProperties = {};

/**
 * Resolves browser-local appearance overrides for every segment-card renderer.
 * Keeping this at the presentation boundary prevents workspace modes from
 * drifting while leaving IoT state and device payloads untouched.
 */
export function useSegmentPersonalizationStyle(segmentId: string): CSSProperties {
  const backgroundColor = usePreferencesStore(
    (state) => state.segmentPersonalizations[segmentId]?.backgroundColor,
  );

  const accentColor = usePreferencesStore(
    (state) => state.segmentPersonalizations[segmentId]?.accentColor,
  );

  return useMemo(() => {
    if (!backgroundColor && !accentColor) return EMPTY_PERSONALIZATION_STYLE;

    return {
      backgroundColor: backgroundColor
        ? `color-mix(in srgb, ${backgroundColor} 24%, var(--card-bg))`
        : undefined,
      borderColor: accentColor || undefined,
    };
  }, [backgroundColor, accentColor]);
}
