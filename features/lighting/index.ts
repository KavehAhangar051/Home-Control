/** Public feature API for lighting consumers and dashboard composition. */

export {
  isSegmentActiveInFlasher,
  type LightingEngineSnapshot,
  startFlasher,
  stopFlasher,
  syncSelectedLightingSegments,
  toggleSingleSegmentFlasher,
  updateFlasherConfig,
  useIsSegmentFlashing,
  useLightingEngineSnapshot,
} from "./lightingEngine";

export type * from "./types";

export {
  FLASHER_EFFECT_META,
  MAX_FLASHER_INTERVAL_MS,
  MIN_FLASHER_INTERVAL_MS,
  SPEED_PRESETS,
  STOP_BEHAVIOR_OPTIONS,
} from "./types";
