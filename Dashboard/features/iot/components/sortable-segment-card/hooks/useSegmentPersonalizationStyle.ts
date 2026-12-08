import { useMemo } from "react";
import type { CSSProperties } from "react";
import { usePreferencesStore } from "@/features/iot/hooks/usePreferencesStore";
import { buildSegmentPersonalizationStyle } from "./segmentPersonalizationStyle";

const EMPTY_PERSONALIZATION_STYLE: CSSProperties = {};

/**
 * Resolves browser-local appearance overrides for every segment-card renderer.
 * Keeping this at the presentation boundary prevents workspace modes from
 * drifting while leaving IoT state and device payloads untouched.
 */
export function useSegmentPersonalizationStyle(
  segmentId: string,
  groupName: string,
): CSSProperties {
  const segmentPersonalization = usePreferencesStore(
    (state) => state.segmentPersonalizations[segmentId],
  );

  const groupPersonalization = usePreferencesStore(
    (state) => state.groupPersonalizations[groupName],
  );

  return useMemo(() => {
    if (!segmentPersonalization && !groupPersonalization) return EMPTY_PERSONALIZATION_STYLE;

    return buildSegmentPersonalizationStyle(segmentPersonalization, groupPersonalization);
  }, [segmentPersonalization, groupPersonalization]);
}
