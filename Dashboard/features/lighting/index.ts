/** Public feature API for lighting consumers and dashboard composition. */

export {
  useLightingEngineSnapshot,
  useIsSegmentFlashing,
  startFlasher,
  stopFlasher,
  updateFlasherConfig,
  toggleSingleSegmentFlasher,
  isSegmentActiveInFlasher,
  syncSelectedLightingSegments,
} from "./lightingEngine";

export type * from "./types";
