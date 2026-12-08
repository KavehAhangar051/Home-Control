/** Public feature API for lighting consumers and dashboard composition. */

export { default as LightingWorkspace } from "./components/LightingWorkspace";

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
